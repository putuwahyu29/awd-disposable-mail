import { RateLimitResult } from './types';

/**
 * Rate limit configuration for different operations.
 */
interface RateLimitConfig {
  maxRequests: number;
  windowMs: number; // window size in milliseconds
}

const API_RATE_CONFIG: RateLimitConfig = {
  maxRequests: 100,
  windowMs: 60 * 1000, // 1 minute
};

const SEND_RATE_CONFIG: RateLimitConfig = {
  maxRequests: 50,
  windowMs: 60 * 60 * 1000, // 1 hour
};

const LOGIN_RATE_CONFIG: RateLimitConfig = {
  maxRequests: 5,
  windowMs: 15 * 60 * 1000, // 15 minutes
};

/**
 * RateLimiterService implements sliding window rate limiting using D1.
 *
 * The sliding window algorithm works by:
 * 1. Determining the current window start based on the current time and window size
 * 2. Counting all requests within the active window
 * 3. Cleaning up old entries outside the window
 */
export class RateLimiterService {
  constructor(private db: D1Database) {}

  /**
   * Check API rate limit: 100 requests per minute per user.
   */
  async checkApiRate(userId: string): Promise<RateLimitResult> {
    const key = `api:${userId}`;
    return this.checkRate(key, API_RATE_CONFIG);
  }

  /**
   * Check send rate limit: 50 emails per hour per alias.
   */
  async checkSendRate(aliasId: string): Promise<RateLimitResult> {
    const key = `send:${aliasId}`;
    return this.checkRate(key, SEND_RATE_CONFIG);
  }

  /**
   * Check login rate limit: 5 attempts per 15 minutes per IP.
   * After 5 failed attempts, block for 15 minutes regardless of credentials.
   */
  async checkLoginRate(ip: string): Promise<RateLimitResult> {
    const key = `login:${ip}`;
    return this.checkRate(key, LOGIN_RATE_CONFIG);
  }

  /**
   * Core sliding window rate limit check.
   *
   * Algorithm:
   * - Calculate the window boundary (now - windowMs)
   * - Sum all counts for this key where window_start >= boundary
   * - If count < maxRequests: allowed, increment counter
   * - If count >= maxRequests: denied, return retry info
   */
  private async checkRate(key: string, config: RateLimitConfig): Promise<RateLimitResult> {
    const now = Date.now();
    const windowStart = now - config.windowMs;
    const currentWindowBucket = Math.floor(now / 1000); // 1-second granularity buckets

    // Clean up old entries outside the window
    await this.db
      .prepare('DELETE FROM rate_limits WHERE key = ? AND window_start < ?')
      .bind(key, Math.floor(windowStart / 1000))
      .run();

    // Count requests in the current window
    const result = await this.db
      .prepare('SELECT COALESCE(SUM(count), 0) as total FROM rate_limits WHERE key = ? AND window_start >= ?')
      .bind(key, Math.floor(windowStart / 1000))
      .first<{ total: number }>();

    const currentCount = result?.total ?? 0;
    const resetAt = Math.ceil((now + config.windowMs) / 1000);

    if (currentCount >= config.maxRequests) {
      // Rate limit exceeded
      // Find the oldest entry in the window to calculate when it will expire
      const oldestEntry = await this.db
        .prepare('SELECT MIN(window_start) as oldest FROM rate_limits WHERE key = ? AND window_start >= ?')
        .bind(key, Math.floor(windowStart / 1000))
        .first<{ oldest: number }>();

      const oldestTimestamp = oldestEntry?.oldest ?? Math.floor(now / 1000);
      const retryAfter = Math.max(1, Math.ceil((oldestTimestamp * 1000 + config.windowMs - now) / 1000));

      return {
        allowed: false,
        remaining: 0,
        resetAt: oldestTimestamp + Math.ceil(config.windowMs / 1000),
        retryAfter,
      };
    }

    // Increment counter - use INSERT OR REPLACE to handle the bucket
    await this.db
      .prepare(
        'INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1) ON CONFLICT(key, window_start) DO UPDATE SET count = count + 1'
      )
      .bind(key, currentWindowBucket)
      .run();

    return {
      allowed: true,
      remaining: config.maxRequests - currentCount - 1,
      resetAt,
    };
  }
}
