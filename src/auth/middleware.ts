import type { Context, Next } from 'hono';
import { verifyAccessToken } from './token';

/**
 * Paths that bypass authentication.
 */
const PUBLIC_PATHS = [
  '/api/v1/auth/login',
  '/api/v1/auth/refresh',
  '/api/v1/passkey/auth-options',
  '/api/v1/passkey/authenticate',
  '/health',
];

/**
 * Auth middleware for Hono.
 * Validates Bearer token from Authorization header.
 * Sets `userId` in context variables on success.
 * Returns 401 with WWW-Authenticate header on failure.
 */
export function authMiddleware(jwtSecret: string) {
  return async (c: Context, next: Next) => {
    const path = new URL(c.req.url).pathname;

    if (PUBLIC_PATHS.some((p) => path === p || path.startsWith(p + '/'))) {
      return next();
    }

    // Also bypass for static dashboard assets
    if (!path.startsWith('/api/')) {
      return next();
    }

    const authHeader = c.req.header('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return c.json(
        { status: 'error', error: { code: 'UNAUTHORIZED', message: 'Authentication required' } },
        401,
        { 'WWW-Authenticate': 'Bearer' }
      );
    }

    const token = authHeader.slice(7);
    try {
      const payload = await verifyAccessToken(token, jwtSecret);
      c.set('userId', payload.sub);
      return next();
    } catch {
      return c.json(
        { status: 'error', error: { code: 'UNAUTHORIZED', message: 'Invalid or expired token' } },
        401,
        { 'WWW-Authenticate': 'Bearer error="invalid_token"' }
      );
    }
  };
}
