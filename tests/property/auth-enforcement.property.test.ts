import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { Hono } from 'hono';
import { authMiddleware } from '@/auth/middleware';

const TEST_SECRET = 'test-secret-key-for-jwt-signing-minimum-length';

/**
 * Creates a minimal Hono app with auth middleware and a protected endpoint.
 */
function createTestApp() {
  const app = new Hono();
  app.use('/api/*', authMiddleware(TEST_SECRET));
  app.get('/api/v1/aliases', (c) => c.json({ status: 'success', data: [] }));
  app.get('/api/v1/messages', (c) => c.json({ status: 'success', data: [] }));
  app.post('/api/v1/aliases', (c) => c.json({ status: 'success', data: {} }));
  app.delete('/api/v1/aliases/:id', (c) => c.json({ status: 'success' }));
  return app;
}

const PROTECTED_ENDPOINTS = [
  { method: 'GET', path: '/api/v1/aliases' },
  { method: 'GET', path: '/api/v1/messages' },
  { method: 'POST', path: '/api/v1/aliases' },
  { method: 'DELETE', path: '/api/v1/aliases/some-id' },
];

/**
 * Property 21: API Authentication Enforcement
 * Request without valid Bearer token to protected endpoint must return HTTP 401.
 * Validates: Requirements 6.5
 */
describe('Feature: cloudflare-disposable-mail, Property 21: API Authentication Enforcement', () => {
  const app = createTestApp();

  const endpointArb = fc.constantFrom(...PROTECTED_ENDPOINTS);
  const invalidTokenArb = fc.oneof(
    fc.constant(''),                          // empty
    fc.constant('not-a-jwt'),                 // garbage
    fc.constant('Bearer '),                   // bearer with empty token
    fc.string({ minLength: 10, maxLength: 100 }), // random string (no Bearer prefix)
  );

  it('requests without Authorization header return 401', async () => {
    await fc.assert(
      fc.asyncProperty(endpointArb, async ({ method, path }) => {
        const req = new Request(`http://localhost${path}`, { method });
        const res = await app.request(req);
        expect(res.status).toBe(401);
        expect(res.headers.get('WWW-Authenticate')).toContain('Bearer');
      }),
      { numRuns: 20 }
    );
  });

  it('requests with invalid Authorization header return 401', async () => {
    await fc.assert(
      fc.asyncProperty(endpointArb, invalidTokenArb, async ({ method, path }, token) => {
        const headers: Record<string, string> = {};
        if (token) headers['Authorization'] = token;
        const req = new Request(`http://localhost${path}`, { method, headers });
        const res = await app.request(req);
        expect(res.status).toBe(401);
      }),
      { numRuns: 30 }
    );
  });

  it('requests with Bearer prefix but invalid JWT return 401', async () => {
    const junkJwtArb = fc.string({ minLength: 5, maxLength: 200 }).map((s) => `Bearer ${s}`);

    await fc.assert(
      fc.asyncProperty(endpointArb, junkJwtArb, async ({ method, path }, authHeader) => {
        const req = new Request(`http://localhost${path}`, {
          method,
          headers: { Authorization: authHeader },
        });
        const res = await app.request(req);
        expect(res.status).toBe(401);
      }),
      { numRuns: 30 }
    );
  });
});
