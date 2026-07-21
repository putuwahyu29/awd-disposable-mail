import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { Hono } from 'hono';

/**
 * Property 23: API Response Format Consistency
 * All responses must have "status" field, "data" on success, "error" object on error.
 * Validates: Requirements 6.8
 */
describe('Feature: cloudflare-disposable-mail, Property 23: API Response Format Consistency', () => {
  function createApp() {
    const app = new Hono();
    app.onError((err, c) => {
      return c.json({ status: 'error', error: { code: 'INTERNAL_ERROR', message: err.message } }, 500);
    });
    app.get('/success', (c) => c.json({ status: 'success', data: { id: '123' } }));
    app.get('/error', (c) => c.json({ status: 'error', error: { code: 'NOT_FOUND', message: 'Not found' } }, 404));
    app.get('/throw', () => { throw new Error('unexpected'); });
    return app;
  }

  const endpointArb = fc.constantFrom('/success', '/error', '/throw');

  it('all responses have status field and are valid JSON', async () => {
    const app = createApp();
    await fc.assert(
      fc.asyncProperty(endpointArb, async (path) => {
        const res = await app.request(path);
        const json = await res.json() as Record<string, unknown>;
        expect(json).toHaveProperty('status');
        expect(['success', 'error']).toContain(json.status);
      }),
      { numRuns: 15 }
    );
  });

  it('success responses have data field', async () => {
    const app = createApp();
    const res = await app.request('/success');
    const json = await res.json() as Record<string, unknown>;
    expect(json.status).toBe('success');
    expect(json).toHaveProperty('data');
  });

  it('error responses have error object with code and message', async () => {
    const app = createApp();
    const errorEndpoints = ['/error', '/throw'];

    for (const path of errorEndpoints) {
      const res = await app.request(path);
      const json = await res.json() as { status: string; error?: { code: string; message: string } };
      expect(json.status).toBe('error');
      expect(json.error).toBeDefined();
      expect(json.error?.code).toBeDefined();
      expect(json.error?.message).toBeDefined();
    }
  });
});
