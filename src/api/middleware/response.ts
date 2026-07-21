import type { Context } from 'hono';

/**
 * Hono onError handler that ensures consistent API response format.
 */
export function onApiError(err: Error, c: Context) {
  return c.json({
    status: 'error',
    error: { code: 'INTERNAL_ERROR', message: err.message || 'Internal server error' },
  }, 500);
}
