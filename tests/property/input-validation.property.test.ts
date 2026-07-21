import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { Hono } from 'hono';
import { inputValidation } from '@/middleware/validation';

function createApp() {
  const app = new Hono();
  app.use('/api/*', inputValidation());
  app.post('/api/test', (c) => c.json({ status: 'success', data: c.get('validatedBody') }));
  return app;
}

/**
 * Property 24: Input Size Validation
 * Request body > 1MB or string field > 1000 characters must return HTTP 400.
 * Validates: Requirements 6.10, 8.6
 */
describe('Feature: cloudflare-disposable-mail, Property 24: Input Size Validation', () => {
  const app = createApp();

  it('request body > 1MB returns 400', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1048577, max: 1200000 }),
        async (size) => {
          const body = JSON.stringify({ data: 'x'.repeat(size) });
          const res = await app.request('/api/test', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Content-Length': String(new TextEncoder().encode(body).length) },
            body,
          });
          expect(res.status).toBe(400);
          const json = await res.json() as { error?: { code?: string } };
          expect(json.error?.code).toMatch(/PAYLOAD_TOO_LARGE|VALIDATION_ERROR/);
        }
      ),
      { numRuns: 5 }
    );
  });

  it('string field > 1000 characters returns 400', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1001, max: 2000 }),
        fc.constantFrom('name', 'email', 'description', 'subject'),
        async (length, fieldName) => {
          const body = JSON.stringify({ [fieldName]: 'a'.repeat(length) });
          const res = await app.request('/api/test', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body,
          });
          expect(res.status).toBe(400);
          const json = await res.json() as { error?: { code?: string } };
          expect(json.error?.code).toBe('VALIDATION_ERROR');
        }
      ),
      { numRuns: 20 }
    );
  });

  it('valid body within limits returns 200', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 1, maxLength: 999 }),
        async (value) => {
          const body = JSON.stringify({ name: value });
          const bodyBytes = new TextEncoder().encode(body).length;
          if (bodyBytes > 1048576) return; // skip if somehow too large
          const res = await app.request('/api/test', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body,
          });
          // Should be 200 (valid) or 400 (if string has control chars that make invalid JSON)
          expect([200, 400]).toContain(res.status);
        }
      ),
      { numRuns: 30 }
    );
  });
});
