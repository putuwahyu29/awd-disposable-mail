import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  generateTokenPair,
  verifyAccessToken,
  verifyRefreshToken,
  rotateRefreshToken,
  storeRefreshToken,
} from '@/auth/token';

const TEST_SECRET = 'test-secret-key-for-jwt-signing-minimum-length';

/**
 * Creates a mock D1Database for refresh token storage/rotation tests.
 */
function createTokenMockD1() {
  const tokens: Array<{
    id: string;
    user_id: string;
    token_hash: string;
    expires_at: string;
    revoked_at: string | null;
  }> = [];
  let idCounter = 0;

  const db = {
    prepare(query: string) {
      return {
        bind(...values: unknown[]) {
          return {
            async run() {
              if (query.includes('INSERT INTO refresh_tokens')) {
                const [userId, tokenHash, expiresAt] = values as [string, string, string];
                tokens.push({ id: `token-${++idCounter}`, user_id: userId, token_hash: tokenHash, expires_at: expiresAt, revoked_at: null });
              }
              if (query.includes('UPDATE refresh_tokens SET revoked_at')) {
                if (query.includes('WHERE token_hash')) {
                  const [revokedAt, tokenHash] = values as [string, string];
                  const t = tokens.find((t) => t.token_hash === tokenHash);
                  if (t) t.revoked_at = revokedAt;
                } else if (query.includes('WHERE user_id')) {
                  const [revokedAt, userId] = values as [string, string];
                  tokens.forEach((t) => { if (t.user_id === userId && !t.revoked_at) t.revoked_at = revokedAt; });
                }
              }
              return { success: true, meta: {} };
            },
            async first<T>(): Promise<T | null> {
              if (query.includes('SELECT id, user_id FROM refresh_tokens')) {
                const [tokenHash, nowIso] = values as [string, string];
                const t = tokens.find((t) => t.token_hash === tokenHash && !t.revoked_at && new Date(t.expires_at) > new Date(nowIso));
                return t ? ({ id: t.id, user_id: t.user_id } as T) : null;
              }
              return null;
            },
          };
        },
      };
    },
  } as unknown as D1Database;

  return { db, tokens };
}

/**
 * Property 1: Token Expiry Correctness
 * Access token exp = iat + 3600, refresh token exp = iat + 604800
 * Validates: Requirements 1.2, 1.5
 */
describe('Feature: cloudflare-disposable-mail, Property 1: Token Expiry Correctness', () => {
  const ALPHANUM = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('');
  const userIdArb = fc.stringOf(fc.constantFrom(...ALPHANUM), { minLength: 1, maxLength: 32 });

  it('access token exp = iat + 3600 for any user ID', async () => {
    await fc.assert(
      fc.asyncProperty(userIdArb, async (userId) => {
        const pair = await generateTokenPair(userId, TEST_SECRET);
        const payload = await verifyAccessToken(pair.accessToken, TEST_SECRET);
        expect(payload.exp - payload.iat).toBe(3600);
        expect(payload.sub).toBe(userId);
      }),
      { numRuns: 50 }
    );
  });

  it('refresh token exp = iat + 604800 for any user ID', async () => {
    await fc.assert(
      fc.asyncProperty(userIdArb, async (userId) => {
        const pair = await generateTokenPair(userId, TEST_SECRET);
        const payload = await verifyRefreshToken(pair.refreshToken, TEST_SECRET);
        expect(payload.exp - payload.iat).toBe(604800);
        expect(payload.sub).toBe(userId);
      }),
      { numRuns: 50 }
    );
  });
});

/**
 * Property 2: Invalid Credentials Return Generic Error
 * Verifying a token with wrong secret always throws (never leaks info).
 * Validates: Requirements 1.3
 */
describe('Feature: cloudflare-disposable-mail, Property 2: Invalid Credentials Return Generic Error', () => {
  const ALPHANUM = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('');
  const userIdArb = fc.stringOf(fc.constantFrom(...ALPHANUM), { minLength: 1, maxLength: 32 });
  const wrongSecretArb = fc.string({ minLength: 10, maxLength: 50 }).filter((s) => s !== TEST_SECRET);

  it('verifying access token with wrong secret always throws', async () => {
    await fc.assert(
      fc.asyncProperty(userIdArb, wrongSecretArb, async (userId, wrongSecret) => {
        const pair = await generateTokenPair(userId, TEST_SECRET);
        await expect(verifyAccessToken(pair.accessToken, wrongSecret)).rejects.toThrow();
      }),
      { numRuns: 50 }
    );
  });

  it('verifying refresh token with wrong secret always throws', async () => {
    await fc.assert(
      fc.asyncProperty(userIdArb, wrongSecretArb, async (userId, wrongSecret) => {
        const pair = await generateTokenPair(userId, TEST_SECRET);
        await expect(verifyRefreshToken(pair.refreshToken, wrongSecret)).rejects.toThrow();
      }),
      { numRuns: 50 }
    );
  });
});

/**
 * Property 3: Refresh Token Rotation
 * Old token revoked after refresh, new pair valid.
 * Validates: Requirements 1.5
 */
describe('Feature: cloudflare-disposable-mail, Property 3: Refresh Token Rotation', () => {
  const ALPHANUM = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('');
  const userIdArb = fc.stringOf(fc.constantFrom(...ALPHANUM), { minLength: 1, maxLength: 32 });

  it('after rotation, new token pair is valid and has correct claims', async () => {
    await fc.assert(
      fc.asyncProperty(userIdArb, async (userId) => {
        const { db, tokens } = createTokenMockD1();
        const pair = await generateTokenPair(userId, TEST_SECRET);
        const expiresAt = new Date(Date.now() + 604800 * 1000);

        await storeRefreshToken(db, userId, pair.refreshToken, expiresAt);

        const newPair = await rotateRefreshToken(db, pair.refreshToken, TEST_SECRET);

        // New tokens should be verifiable with correct claims
        const newAccess = await verifyAccessToken(newPair.accessToken, TEST_SECRET);
        const newRefresh = await verifyRefreshToken(newPair.refreshToken, TEST_SECRET);
        expect(newAccess.sub).toBe(userId);
        expect(newRefresh.sub).toBe(userId);
        expect(newAccess.exp - newAccess.iat).toBe(3600);
        expect(newRefresh.exp - newRefresh.iat).toBe(604800);

        // Old token record should be marked as revoked in DB
        const revokedToken = tokens[0];
        expect(revokedToken.revoked_at).not.toBeNull();
      }),
      { numRuns: 30 }
    );
  });
});
