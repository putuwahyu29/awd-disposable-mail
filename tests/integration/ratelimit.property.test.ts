import { describe, it, expect, beforeEach } from 'vitest';
import { env } from 'cloudflare:test';
import fc from 'fast-check';
import { RateLimiterService } from '../../src/ratelimit/service';

/**
 * Property-based tests for rate limiting.
 * Feature: cloudflare-disposable-mail
 *
 * These tests validate that rate limiting correctly enforces limits
 * across randomly generated identifiers.
 *
 * Validates: Requirements 5.6, 5.7, 6.6, 6.7, 8.5
 */

async function setupRateLimitsTable(db: D1Database): Promise<void> {
  await db.exec(
    `CREATE TABLE IF NOT EXISTS rate_limits (key TEXT NOT NULL, window_start INTEGER NOT NULL, count INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (key, window_start))`
  );
}

async function clearRateLimits(db: D1Database): Promise<void> {
  await db.exec(`DELETE FROM rate_limits`);
}

describe('Rate Limiting Property Tests', () => {
  let rateLimiter: RateLimiterService;

  beforeEach(async () => {
    await setupRateLimitsTable(env.DB);
    await clearRateLimits(env.DB);
    rateLimiter = new RateLimiterService(env.DB);
  });

  /**
   * Property 20: Send Rate Limiting
   * Feature: cloudflare-disposable-mail, Property 20: Send Rate Limiting
   *
   * For any alias, after 50 emails have been sent within a 1-hour sliding window,
   * subsequent send attempts SHALL be rejected with a rate limit error that includes
   * the time remaining until the next send is allowed.
   *
   * Validates: Requirements 5.6, 5.7
   */
  it('Property 20: Send Rate Limiting - After 50 emails per alias per hour, reject with rate limit error', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uuid(),
        async (aliasId) => {
          // Clear rate limits for a fresh state per iteration
          await clearRateLimits(env.DB);

          // First 50 calls should all be allowed
          for (let i = 0; i < 50; i++) {
            const result = await rateLimiter.checkSendRate(aliasId);
            expect(result.allowed).toBe(true);
            expect(result.remaining).toBe(49 - i);
          }

          // The 51st call should be rejected
          const rejected = await rateLimiter.checkSendRate(aliasId);
          expect(rejected.allowed).toBe(false);
          expect(rejected.remaining).toBe(0);
          expect(rejected.retryAfter).toBeDefined();
          expect(rejected.retryAfter).toBeGreaterThan(0);
        }
      ),
      { numRuns: 15 }
    );
  });

  /**
   * Property 22: API Rate Limiting
   * Feature: cloudflare-disposable-mail, Property 22: API Rate Limiting
   *
   * For any authenticated user, after 100 API requests within a 1-minute window,
   * subsequent requests SHALL receive HTTP 429 with a Retry-After header containing
   * the number of seconds until the rate limit window resets.
   *
   * Validates: Requirements 6.6, 6.7
   */
  it('Property 22: API Rate Limiting - After 100 requests per minute, return rate limit with Retry-After', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uuid(),
        async (userId) => {
          // Clear rate limits for a fresh state per iteration
          await clearRateLimits(env.DB);

          // First 100 calls should all be allowed
          for (let i = 0; i < 100; i++) {
            const result = await rateLimiter.checkApiRate(userId);
            expect(result.allowed).toBe(true);
            expect(result.remaining).toBe(99 - i);
          }

          // The 101st call should be rejected
          const rejected = await rateLimiter.checkApiRate(userId);
          expect(rejected.allowed).toBe(false);
          expect(rejected.remaining).toBe(0);
          expect(rejected.retryAfter).toBeDefined();
          expect(rejected.retryAfter).toBeGreaterThan(0);
        }
      ),
      { numRuns: 10 }
    );
  });

  /**
   * Property 27: IP Brute Force Protection
   * Feature: cloudflare-disposable-mail, Property 27: IP Brute Force Protection
   *
   * For any IP address that has accumulated 5 consecutive failed login attempts,
   * subsequent login attempts from that IP SHALL be blocked for 15 minutes,
   * regardless of whether the credentials are valid.
   *
   * Validates: Requirements 8.5
   */
  it('Property 27: IP Brute Force Protection - After 5 failed login attempts, block IP for 15 minutes', async () => {
    // Generator for random IPv4 addresses
    const ipArbitrary = fc.tuple(
      fc.integer({ min: 1, max: 255 }),
      fc.integer({ min: 0, max: 255 }),
      fc.integer({ min: 0, max: 255 }),
      fc.integer({ min: 1, max: 254 })
    ).map(([a, b, c, d]) => `${a}.${b}.${c}.${d}`);

    await fc.assert(
      fc.asyncProperty(
        ipArbitrary,
        async (ip) => {
          // Clear rate limits for a fresh state per iteration
          await clearRateLimits(env.DB);

          // First 5 calls should all be allowed
          for (let i = 0; i < 5; i++) {
            const result = await rateLimiter.checkLoginRate(ip);
            expect(result.allowed).toBe(true);
            expect(result.remaining).toBe(4 - i);
          }

          // The 6th call should be rejected
          const rejected = await rateLimiter.checkLoginRate(ip);
          expect(rejected.allowed).toBe(false);
          expect(rejected.remaining).toBe(0);
          expect(rejected.retryAfter).toBeDefined();
          expect(rejected.retryAfter).toBeGreaterThan(0);
          // retryAfter should be at most 15 minutes (900 seconds)
          expect(rejected.retryAfter).toBeLessThanOrEqual(900);
        }
      ),
      { numRuns: 20 }
    );
  });
});
