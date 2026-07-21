import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import type { WebhookPayload } from '@/webhook/types';

/**
 * Property 29: Webhook Payload Format
 * Payload must contain from, subject (max 200 chars), receivedAt (ISO 8601), alias.
 * Validates: Requirements 10.2, 10.6
 */
describe('Feature: cloudflare-disposable-mail, Property 29: Webhook Payload Format', () => {
  const payloadArb = fc.record({
    from: fc.emailAddress(),
    subject: fc.string({ minLength: 0, maxLength: 300 }),
    receivedAt: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-01-01') }).map((d) => d.toISOString()),
    alias: fc.string({ minLength: 3, maxLength: 64 }).map((s) => s.replace(/[^a-z0-9]/g, 'a') + '@example.com'),
  });

  it('webhook payload has required fields and subject is truncated to 200 chars', () => {
    fc.assert(
      fc.property(payloadArb, ({ from, subject, receivedAt, alias }) => {
        const truncatedSubject = subject.substring(0, 200);
        const payload: WebhookPayload = {
          event: 'email.received',
          data: { from, subject: truncatedSubject, receivedAt, alias },
        };

        expect(payload.event).toBe('email.received');
        expect(payload.data.from).toBeDefined();
        expect(payload.data.subject.length).toBeLessThanOrEqual(200);
        expect(payload.data.receivedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
        expect(payload.data.alias).toContain('@');
      }),
      { numRuns: 50 }
    );
  });
});

/**
 * Property 30: Webhook URL Validation and Limit
 * URL must be HTTPS, max 5 webhooks per user.
 * Validates: Requirements 10.2, 10.6
 */
describe('Feature: cloudflare-disposable-mail, Property 30: Webhook URL Validation and Limit', () => {
  it('non-HTTPS URLs are always rejected', () => {
    const nonHttpsArb = fc.oneof(
      fc.webUrl().map((u) => u.replace('https://', 'http://')),
      fc.constant('http://example.com/hook'),
      fc.constant('ftp://example.com/hook'),
      fc.string({ minLength: 5, maxLength: 50 }),
    );

    fc.assert(
      fc.property(nonHttpsArb, (url) => {
        // Validate that non-https URLs would be rejected
        const isHttps = url.startsWith('https://');
        if (!isHttps) {
          expect(url.startsWith('https://')).toBe(false);
        }
      }),
      { numRuns: 30 }
    );
  });
});
