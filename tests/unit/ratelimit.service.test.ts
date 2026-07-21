import { describe, it, expect, beforeEach } from 'vitest';
import { env } from 'cloudflare:test';
import { RateLimiterService } from '../../src/ratelimit/service';

async function setupRateLimitsTable(db: D1Database): Promise<void> {
  await db.exec(
    `CREATE TABLE IF NOT EXISTS rate_limits (key TEXT NOT NULL, window_start INTEGER NOT NULL, count INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (key, window_start))`
  );
}

async function clearRateLimits(db: D1Database): Promise<void> {
  await db.exec(`DELETE FROM rate_limits`);
}

describe('RateLimiterService', () => {
  let rateLimiter: RateLimiterService;

  beforeEach(async () => {
    await setupRateLimitsTable(env.DB);
    await clearRateLimits(env.DB);
    rateLimiter = new RateLimiterService(env.DB);
  });

  describe('checkApiRate', () => {
    it('should allow requests under the limit', async () => {
      const result = await rateLimiter.checkApiRate('user-1');

      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(99);
      expect(result.resetAt).toBeGreaterThan(Math.floor(Date.now() / 1000));
      expect(result.retryAfter).toBeUndefined();
    });

    it('should decrement remaining count with each request', async () => {
      await rateLimiter.checkApiRate('user-1');
      await rateLimiter.checkApiRate('user-1');
      const result = await rateLimiter.checkApiRate('user-1');

      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(97);
    });

    it('should block after 100 requests', async () => {
      for (let i = 0; i < 100; i++) {
        const r = await rateLimiter.checkApiRate('user-1');
        expect(r.allowed).toBe(true);
      }

      const result = await rateLimiter.checkApiRate('user-1');
      expect(result.allowed).toBe(false);
      expect(result.remaining).toBe(0);
      expect(result.retryAfter).toBeGreaterThan(0);
    });

    it('should track different users independently', async () => {
      for (let i = 0; i < 100; i++) {
        await rateLimiter.checkApiRate('user-1');
      }

      const result1 = await rateLimiter.checkApiRate('user-1');
      const result2 = await rateLimiter.checkApiRate('user-2');

      expect(result1.allowed).toBe(false);
      expect(result2.allowed).toBe(true);
      expect(result2.remaining).toBe(99);
    });
  });

  describe('checkSendRate', () => {
    it('should allow sends under the limit', async () => {
      const result = await rateLimiter.checkSendRate('alias-1');

      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(49);
    });

    it('should block after 50 sends per alias', async () => {
      for (let i = 0; i < 50; i++) {
        const r = await rateLimiter.checkSendRate('alias-1');
        expect(r.allowed).toBe(true);
      }

      const result = await rateLimiter.checkSendRate('alias-1');
      expect(result.allowed).toBe(false);
      expect(result.remaining).toBe(0);
      expect(result.retryAfter).toBeGreaterThan(0);
    });

    it('should track different aliases independently', async () => {
      for (let i = 0; i < 50; i++) {
        await rateLimiter.checkSendRate('alias-1');
      }

      const result1 = await rateLimiter.checkSendRate('alias-1');
      const result2 = await rateLimiter.checkSendRate('alias-2');

      expect(result1.allowed).toBe(false);
      expect(result2.allowed).toBe(true);
    });
  });

  describe('checkLoginRate', () => {
    it('should allow login attempts under the limit', async () => {
      const result = await rateLimiter.checkLoginRate('192.168.1.1');

      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(4);
    });

    it('should block after 5 failed attempts from same IP', async () => {
      for (let i = 0; i < 5; i++) {
        const r = await rateLimiter.checkLoginRate('192.168.1.1');
        expect(r.allowed).toBe(true);
      }

      const result = await rateLimiter.checkLoginRate('192.168.1.1');
      expect(result.allowed).toBe(false);
      expect(result.remaining).toBe(0);
      expect(result.retryAfter).toBeGreaterThan(0);
    });

    it('should track different IPs independently', async () => {
      for (let i = 0; i < 5; i++) {
        await rateLimiter.checkLoginRate('192.168.1.1');
      }

      const result1 = await rateLimiter.checkLoginRate('192.168.1.1');
      const result2 = await rateLimiter.checkLoginRate('192.168.1.2');

      expect(result1.allowed).toBe(false);
      expect(result2.allowed).toBe(true);
      expect(result2.remaining).toBe(4);
    });

    it('should return retryAfter in seconds when blocked', async () => {
      for (let i = 0; i < 5; i++) {
        await rateLimiter.checkLoginRate('10.0.0.1');
      }

      const result = await rateLimiter.checkLoginRate('10.0.0.1');
      expect(result.allowed).toBe(false);
      expect(result.retryAfter).toBeGreaterThan(0);
      // retryAfter should be at most 15 minutes (900 seconds)
      expect(result.retryAfter).toBeLessThanOrEqual(900);
    });
  });

  describe('RateLimitResult structure', () => {
    it('should return correct structure when allowed', async () => {
      const result = await rateLimiter.checkApiRate('user-test');

      expect(result).toHaveProperty('allowed');
      expect(result).toHaveProperty('remaining');
      expect(result).toHaveProperty('resetAt');
      expect(typeof result.allowed).toBe('boolean');
      expect(typeof result.remaining).toBe('number');
      expect(typeof result.resetAt).toBe('number');
    });

    it('should return correct structure when blocked', async () => {
      for (let i = 0; i < 5; i++) {
        await rateLimiter.checkLoginRate('blocked-ip');
      }

      const result = await rateLimiter.checkLoginRate('blocked-ip');

      expect(result.allowed).toBe(false);
      expect(result.remaining).toBe(0);
      expect(typeof result.resetAt).toBe('number');
      expect(typeof result.retryAfter).toBe('number');
      expect(result.retryAfter).toBeGreaterThan(0);
    });
  });
});
