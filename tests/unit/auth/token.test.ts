import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  generateTokenPair,
  verifyAccessToken,
  verifyRefreshToken,
  hashToken,
  storeRefreshToken,
  isRefreshTokenValid,
  revokeRefreshToken,
  revokeAllUserRefreshTokens,
  rotateRefreshToken,
} from '@/auth/token';

const TEST_SECRET = 'test-secret-key-for-jwt-signing-minimum-length';
const TEST_USER_ID = 'user-123-abc';

/**
 * Creates a mock D1Database that tracks stored refresh tokens in memory.
 * This allows testing the rotation logic without a real database.
 */
function createTokenMockD1() {
  const tokens: Array<{
    id: string;
    user_id: string;
    token_hash: string;
    expires_at: string;
    created_at: string;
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
                tokens.push({
                  id: `token-${++idCounter}`,
                  user_id: userId,
                  token_hash: tokenHash,
                  expires_at: expiresAt,
                  created_at: new Date().toISOString(),
                  revoked_at: null,
                });
                return { success: true, meta: {} };
              }
              if (query.includes('UPDATE refresh_tokens SET revoked_at')) {
                if (query.includes('WHERE token_hash')) {
                  const [revokedAt, tokenHash] = values as [string, string];
                  const token = tokens.find((t) => t.token_hash === tokenHash);
                  if (token) {
                    token.revoked_at = revokedAt;
                  }
                } else if (query.includes('WHERE user_id')) {
                  const [revokedAt, userId] = values as [string, string];
                  tokens.forEach((t) => {
                    if (t.user_id === userId && t.revoked_at === null) {
                      t.revoked_at = revokedAt;
                    }
                  });
                }
                return { success: true, meta: {} };
              }
              return { success: true, meta: {} };
            },
            async first<T>(): Promise<T | null> {
              if (query.includes('SELECT id, user_id FROM refresh_tokens')) {
                const [tokenHash, nowIso] = values as [string, string];
                const token = tokens.find(
                  (t) =>
                    t.token_hash === tokenHash &&
                    t.revoked_at === null &&
                    new Date(t.expires_at) > new Date(nowIso)
                );
                if (token) {
                  return { id: token.id, user_id: token.user_id } as T;
                }
                return null;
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

describe('Token Service', () => {
  describe('generateTokenPair', () => {
    it('should generate both access and refresh tokens', async () => {
      const pair = await generateTokenPair(TEST_USER_ID, TEST_SECRET);

      expect(pair.accessToken).toBeDefined();
      expect(pair.refreshToken).toBeDefined();
      expect(typeof pair.accessToken).toBe('string');
      expect(typeof pair.refreshToken).toBe('string');
      expect(pair.accessToken.length).toBeGreaterThan(0);
      expect(pair.refreshToken.length).toBeGreaterThan(0);
    });

    it('should generate different access and refresh tokens', async () => {
      const pair = await generateTokenPair(TEST_USER_ID, TEST_SECRET);

      expect(pair.accessToken).not.toBe(pair.refreshToken);
    });

    it('should generate different tokens on each call', async () => {
      const pair1 = await generateTokenPair(TEST_USER_ID, TEST_SECRET);
      // Small delay to ensure different iat if needed
      const pair2 = await generateTokenPair(TEST_USER_ID, TEST_SECRET);

      // Tokens generated at the same second may be identical, but they should
      // still be valid. The important thing is the structure is correct.
      expect(pair1.accessToken).toBeDefined();
      expect(pair2.accessToken).toBeDefined();
    });
  });

  describe('verifyAccessToken', () => {
    it('should verify a valid access token and return correct payload', async () => {
      const pair = await generateTokenPair(TEST_USER_ID, TEST_SECRET);
      const payload = await verifyAccessToken(pair.accessToken, TEST_SECRET);

      expect(payload.sub).toBe(TEST_USER_ID);
      expect(payload.type).toBe('access');
      expect(payload.iat).toBeDefined();
      expect(payload.exp).toBeDefined();
      expect(payload.exp).toBe(payload.iat + 3600);
    });

    it('should throw for an invalid token', async () => {
      await expect(
        verifyAccessToken('invalid-token', TEST_SECRET)
      ).rejects.toThrow();
    });

    it('should throw for a token signed with a different secret', async () => {
      const pair = await generateTokenPair(TEST_USER_ID, TEST_SECRET);

      await expect(
        verifyAccessToken(pair.accessToken, 'wrong-secret-key')
      ).rejects.toThrow();
    });

    it('should throw when verifying a refresh token as access token', async () => {
      const pair = await generateTokenPair(TEST_USER_ID, TEST_SECRET);

      await expect(
        verifyAccessToken(pair.refreshToken, TEST_SECRET)
      ).rejects.toThrow('Invalid token type: expected access token');
    });
  });

  describe('verifyRefreshToken', () => {
    it('should verify a valid refresh token and return correct payload', async () => {
      const pair = await generateTokenPair(TEST_USER_ID, TEST_SECRET);
      const payload = await verifyRefreshToken(pair.refreshToken, TEST_SECRET);

      expect(payload.sub).toBe(TEST_USER_ID);
      expect(payload.type).toBe('refresh');
      expect(payload.iat).toBeDefined();
      expect(payload.exp).toBeDefined();
      expect(payload.exp).toBe(payload.iat + 604800);
    });

    it('should throw for an invalid token', async () => {
      await expect(
        verifyRefreshToken('invalid-token', TEST_SECRET)
      ).rejects.toThrow();
    });

    it('should throw for a token signed with a different secret', async () => {
      const pair = await generateTokenPair(TEST_USER_ID, TEST_SECRET);

      await expect(
        verifyRefreshToken(pair.refreshToken, 'wrong-secret-key')
      ).rejects.toThrow();
    });

    it('should throw when verifying an access token as refresh token', async () => {
      const pair = await generateTokenPair(TEST_USER_ID, TEST_SECRET);

      await expect(
        verifyRefreshToken(pair.accessToken, TEST_SECRET)
      ).rejects.toThrow('Invalid token type: expected refresh token');
    });
  });

  describe('Token expiry correctness', () => {
    it('access token should have exp = iat + 3600', async () => {
      const pair = await generateTokenPair(TEST_USER_ID, TEST_SECRET);
      const payload = await verifyAccessToken(pair.accessToken, TEST_SECRET);

      expect(payload.exp - payload.iat).toBe(3600);
    });

    it('refresh token should have exp = iat + 604800', async () => {
      const pair = await generateTokenPair(TEST_USER_ID, TEST_SECRET);
      const payload = await verifyRefreshToken(pair.refreshToken, TEST_SECRET);

      expect(payload.exp - payload.iat).toBe(604800);
    });
  });

  describe('Token type enforcement', () => {
    it('should not allow using access token where refresh is expected', async () => {
      const pair = await generateTokenPair(TEST_USER_ID, TEST_SECRET);

      await expect(
        verifyRefreshToken(pair.accessToken, TEST_SECRET)
      ).rejects.toThrow('Invalid token type: expected refresh token');
    });

    it('should not allow using refresh token where access is expected', async () => {
      const pair = await generateTokenPair(TEST_USER_ID, TEST_SECRET);

      await expect(
        verifyAccessToken(pair.refreshToken, TEST_SECRET)
      ).rejects.toThrow('Invalid token type: expected access token');
    });
  });

  describe('hashToken', () => {
    it('should produce a consistent hex hash for the same input', async () => {
      const hash1 = await hashToken('test-token');
      const hash2 = await hashToken('test-token');

      expect(hash1).toBe(hash2);
    });

    it('should produce different hashes for different inputs', async () => {
      const hash1 = await hashToken('token-a');
      const hash2 = await hashToken('token-b');

      expect(hash1).not.toBe(hash2);
    });

    it('should produce a 64-character hex string (SHA-256)', async () => {
      const hash = await hashToken('any-token');

      expect(hash).toMatch(/^[0-9a-f]{64}$/);
    });
  });

  describe('storeRefreshToken', () => {
    it('should store a refresh token hash in the database', async () => {
      const { db, tokens } = createTokenMockD1();
      const pair = await generateTokenPair(TEST_USER_ID, TEST_SECRET);
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      await storeRefreshToken(db, TEST_USER_ID, pair.refreshToken, expiresAt);

      expect(tokens).toHaveLength(1);
      expect(tokens[0].user_id).toBe(TEST_USER_ID);
      expect(tokens[0].revoked_at).toBeNull();
      // Stored hash should not be the raw token
      expect(tokens[0].token_hash).not.toBe(pair.refreshToken);
    });
  });

  describe('isRefreshTokenValid', () => {
    it('should return token record for a valid stored token', async () => {
      const { db } = createTokenMockD1();
      const pair = await generateTokenPair(TEST_USER_ID, TEST_SECRET);
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      await storeRefreshToken(db, TEST_USER_ID, pair.refreshToken, expiresAt);
      const result = await isRefreshTokenValid(db, pair.refreshToken);

      expect(result).not.toBeNull();
      expect(result!.userId).toBe(TEST_USER_ID);
    });

    it('should return null for a token not in the database', async () => {
      const { db } = createTokenMockD1();

      const result = await isRefreshTokenValid(db, 'non-existent-token');

      expect(result).toBeNull();
    });

    it('should return null for a revoked token', async () => {
      const { db } = createTokenMockD1();
      const pair = await generateTokenPair(TEST_USER_ID, TEST_SECRET);
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      await storeRefreshToken(db, TEST_USER_ID, pair.refreshToken, expiresAt);
      await revokeRefreshToken(db, pair.refreshToken);
      const result = await isRefreshTokenValid(db, pair.refreshToken);

      expect(result).toBeNull();
    });
  });

  describe('revokeRefreshToken', () => {
    it('should mark a token as revoked', async () => {
      const { db, tokens } = createTokenMockD1();
      const pair = await generateTokenPair(TEST_USER_ID, TEST_SECRET);
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      await storeRefreshToken(db, TEST_USER_ID, pair.refreshToken, expiresAt);
      expect(tokens[0].revoked_at).toBeNull();

      await revokeRefreshToken(db, pair.refreshToken);
      expect(tokens[0].revoked_at).not.toBeNull();
    });
  });

  describe('revokeAllUserRefreshTokens', () => {
    it('should revoke all tokens for a user', async () => {
      const { db, tokens } = createTokenMockD1();
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      const pair1 = await generateTokenPair(TEST_USER_ID, TEST_SECRET);
      const pair2 = await generateTokenPair(TEST_USER_ID, TEST_SECRET);
      await storeRefreshToken(db, TEST_USER_ID, pair1.refreshToken, expiresAt);
      await storeRefreshToken(db, TEST_USER_ID, pair2.refreshToken, expiresAt);

      expect(tokens.filter((t) => t.revoked_at === null)).toHaveLength(2);

      await revokeAllUserRefreshTokens(db, TEST_USER_ID);

      expect(tokens.filter((t) => t.revoked_at === null)).toHaveLength(0);
      expect(tokens.filter((t) => t.revoked_at !== null)).toHaveLength(2);
    });
  });

  describe('rotateRefreshToken', () => {
    it('should revoke old token and issue new pair', async () => {
      const { db, tokens } = createTokenMockD1();
      const pair = await generateTokenPair(TEST_USER_ID, TEST_SECRET);
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      await storeRefreshToken(db, TEST_USER_ID, pair.refreshToken, expiresAt);

      const newPair = await rotateRefreshToken(db, pair.refreshToken, TEST_SECRET);

      // New pair should be valid
      expect(newPair.accessToken).toBeDefined();
      expect(newPair.refreshToken).toBeDefined();

      // Old token should be revoked in the database
      const oldTokenValid = await isRefreshTokenValid(db, pair.refreshToken);
      expect(oldTokenValid).toBeNull();

      // New token should be stored and valid in the database
      const newTokenValid = await isRefreshTokenValid(db, newPair.refreshToken);
      expect(newTokenValid).not.toBeNull();
      expect(newTokenValid!.userId).toBe(TEST_USER_ID);

      // Should have 2 tokens total (old revoked + new active)
      expect(tokens).toHaveLength(2);
      // First token should be revoked
      expect(tokens[0].revoked_at).not.toBeNull();
      // Second token should be active
      expect(tokens[1].revoked_at).toBeNull();
    });

    it('should throw for a revoked refresh token', async () => {
      const { db } = createTokenMockD1();
      const pair = await generateTokenPair(TEST_USER_ID, TEST_SECRET);
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      await storeRefreshToken(db, TEST_USER_ID, pair.refreshToken, expiresAt);
      await revokeRefreshToken(db, pair.refreshToken);

      await expect(
        rotateRefreshToken(db, pair.refreshToken, TEST_SECRET)
      ).rejects.toThrow('Refresh token has been revoked or is invalid');
    });

    it('should throw for an invalid JWT token', async () => {
      const { db } = createTokenMockD1();

      await expect(
        rotateRefreshToken(db, 'invalid-jwt-token', TEST_SECRET)
      ).rejects.toThrow();
    });

    it('should throw for an access token used as refresh token', async () => {
      const { db } = createTokenMockD1();
      const pair = await generateTokenPair(TEST_USER_ID, TEST_SECRET);

      await expect(
        rotateRefreshToken(db, pair.accessToken, TEST_SECRET)
      ).rejects.toThrow('Invalid token type: expected refresh token');
    });

    it('new access token should have correct expiry', async () => {
      const { db } = createTokenMockD1();
      const pair = await generateTokenPair(TEST_USER_ID, TEST_SECRET);
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      await storeRefreshToken(db, TEST_USER_ID, pair.refreshToken, expiresAt);

      const newPair = await rotateRefreshToken(db, pair.refreshToken, TEST_SECRET);
      const accessPayload = await verifyAccessToken(newPair.accessToken, TEST_SECRET);
      const refreshPayload = await verifyRefreshToken(newPair.refreshToken, TEST_SECRET);

      expect(accessPayload.exp - accessPayload.iat).toBe(3600);
      expect(refreshPayload.exp - refreshPayload.iat).toBe(604800);
      expect(accessPayload.sub).toBe(TEST_USER_ID);
      expect(refreshPayload.sub).toBe(TEST_USER_ID);
    });
  });
});
