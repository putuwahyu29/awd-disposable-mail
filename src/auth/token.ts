import { SignJWT, jwtVerify } from 'jose';
import type { JWTPayload, TokenPair } from './types';

/**
 * Access token expiry: 1 hour (3600 seconds)
 */
const ACCESS_TOKEN_EXPIRY = 3600;

/**
 * Refresh token expiry: 7 days (604800 seconds)
 */
const REFRESH_TOKEN_EXPIRY = 604800;

/**
 * Algorithm used for JWT signing.
 */
const ALGORITHM = 'HS256';

/**
 * Encodes a secret string into a Uint8Array suitable for jose.
 */
function encodeSecret(secret: string): Uint8Array {
  return new TextEncoder().encode(secret);
}

/**
 * Hashes a refresh token using SHA-256 for secure storage in D1.
 * We never store the raw token — only the hash.
 */
export async function hashToken(token: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(token);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Generates a token pair (access + refresh) for the given user ID.
 * - Access token: expires in 1 hour (iat + 3600)
 * - Refresh token: expires in 7 days (iat + 604800)
 */
export async function generateTokenPair(userId: string, secret: string): Promise<TokenPair> {
  const now = Math.floor(Date.now() / 1000);
  const encodedSecret = encodeSecret(secret);

  const accessToken = await new SignJWT({ sub: userId, type: 'access' } as unknown as Record<string, unknown>)
    .setProtectedHeader({ alg: ALGORITHM })
    .setIssuedAt(now)
    .setExpirationTime(now + ACCESS_TOKEN_EXPIRY)
    .sign(encodedSecret);

  const refreshToken = await new SignJWT({ sub: userId, type: 'refresh' } as unknown as Record<string, unknown>)
    .setProtectedHeader({ alg: ALGORITHM })
    .setIssuedAt(now)
    .setExpirationTime(now + REFRESH_TOKEN_EXPIRY)
    .sign(encodedSecret);

  return { accessToken, refreshToken };
}

/**
 * Verifies an access token and returns the decoded payload.
 * Throws if the token is expired, invalid, or not of type 'access'.
 */
export async function verifyAccessToken(token: string, secret: string): Promise<JWTPayload> {
  const encodedSecret = encodeSecret(secret);

  const { payload } = await jwtVerify(token, encodedSecret, {
    algorithms: [ALGORITHM],
  });

  const jwtPayload: JWTPayload = {
    sub: payload.sub as string,
    iat: payload.iat as number,
    exp: payload.exp as number,
    type: (payload as Record<string, unknown>).type as 'access' | 'refresh',
  };

  if (jwtPayload.type !== 'access') {
    throw new Error('Invalid token type: expected access token');
  }

  return jwtPayload;
}

/**
 * Verifies a refresh token and returns the decoded payload.
 * Throws if the token is expired, invalid, or not of type 'refresh'.
 */
export async function verifyRefreshToken(token: string, secret: string): Promise<JWTPayload> {
  const encodedSecret = encodeSecret(secret);

  const { payload } = await jwtVerify(token, encodedSecret, {
    algorithms: [ALGORITHM],
  });

  const jwtPayload: JWTPayload = {
    sub: payload.sub as string,
    iat: payload.iat as number,
    exp: payload.exp as number,
    type: (payload as Record<string, unknown>).type as 'access' | 'refresh',
  };

  if (jwtPayload.type !== 'refresh') {
    throw new Error('Invalid token type: expected refresh token');
  }

  return jwtPayload;
}

/**
 * Stores a refresh token hash in D1 for tracking and revocation.
 */
export async function storeRefreshToken(
  db: D1Database,
  userId: string,
  token: string,
  expiresAt: Date
): Promise<void> {
  const tokenHash = await hashToken(token);
  await db
    .prepare(
      'INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES (lower(hex(randomblob(16))), ?, ?, ?)'
    )
    .bind(userId, tokenHash, expiresAt.toISOString())
    .run();
}

/**
 * Checks if a refresh token is valid (exists in DB and not revoked/expired).
 * Returns the token record ID if valid, null otherwise.
 */
export async function isRefreshTokenValid(
  db: D1Database,
  token: string
): Promise<{ id: string; userId: string } | null> {
  const tokenHash = await hashToken(token);
  const result = await db
    .prepare(
      'SELECT id, user_id FROM refresh_tokens WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > datetime(?)'
    )
    .bind(tokenHash, new Date().toISOString())
    .first<{ id: string; user_id: string }>();

  if (!result) {
    return null;
  }

  return { id: result.id, userId: result.user_id };
}

/**
 * Revokes a refresh token by setting revoked_at timestamp.
 */
export async function revokeRefreshToken(db: D1Database, token: string): Promise<void> {
  const tokenHash = await hashToken(token);
  await db
    .prepare('UPDATE refresh_tokens SET revoked_at = datetime(?) WHERE token_hash = ?')
    .bind(new Date().toISOString(), tokenHash)
    .run();
}

/**
 * Revokes all refresh tokens for a user (e.g., on password change or logout-all).
 */
export async function revokeAllUserRefreshTokens(db: D1Database, userId: string): Promise<void> {
  await db
    .prepare('UPDATE refresh_tokens SET revoked_at = datetime(?) WHERE user_id = ? AND revoked_at IS NULL')
    .bind(new Date().toISOString(), userId)
    .run();
}

/**
 * Performs refresh token rotation:
 * 1. Verifies the JWT signature and claims of the old refresh token
 * 2. Checks the token is not revoked in D1
 * 3. Revokes the old refresh token
 * 4. Issues a new token pair (access + refresh)
 * 5. Stores the new refresh token in D1
 *
 * Throws if the token is invalid, expired, or already revoked.
 */
export async function rotateRefreshToken(
  db: D1Database,
  oldRefreshToken: string,
  secret: string
): Promise<TokenPair> {
  // 1. Verify JWT signature and claims
  const payload = await verifyRefreshToken(oldRefreshToken, secret);

  // 2. Check token is not revoked in D1
  const tokenRecord = await isRefreshTokenValid(db, oldRefreshToken);
  if (!tokenRecord) {
    throw new Error('Refresh token has been revoked or is invalid');
  }

  // 3. Revoke the old refresh token
  await revokeRefreshToken(db, oldRefreshToken);

  // 4. Generate new token pair
  const newPair = await generateTokenPair(payload.sub, secret);

  // 5. Store the new refresh token in D1
  const newExpiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRY * 1000);
  await storeRefreshToken(db, payload.sub, newPair.refreshToken, newExpiresAt);

  return newPair;
}
