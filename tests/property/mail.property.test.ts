import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { sanitizeHtml } from '@/mail/sanitizer';
import { detectSuspicious } from '@/mail/suspicious';

/**
 * Property 16: HTML Sanitization Safety
 * Output must not contain script, event handlers, iframe, object/embed, javascript: URLs.
 * Validates: Requirements 4.7
 */
describe('Feature: cloudflare-disposable-mail, Property 16: HTML Sanitization Safety', () => {
  const dangerousHtmlArb = fc.oneof(
    fc.constant('<script>alert("xss")</script>'),
    fc.constant('<img onerror="alert(1)" src="x">'),
    fc.constant('<iframe src="evil.com"></iframe>'),
    fc.constant('<object data="evil.swf"></object>'),
    fc.constant('<embed src="evil.swf">'),
    fc.constant('<a href="javascript:alert(1)">click</a>'),
    fc.constant('<div onmouseover="steal()">hover</div>'),
    fc.string({ minLength: 0, maxLength: 200 }).map((s) => `<script>${s}</script><p>safe</p>`),
    fc.string({ minLength: 0, maxLength: 100 }).map((s) => `<div onclick="${s}">text</div>`),
  );

  it('sanitized output never contains dangerous elements', () => {
    fc.assert(
      fc.property(dangerousHtmlArb, (html) => {
        const result = sanitizeHtml(html);
        expect(result).not.toMatch(/<script[\s>]/i);
        expect(result).not.toMatch(/<iframe[\s>]/i);
        expect(result).not.toMatch(/<object[\s>]/i);
        expect(result).not.toMatch(/<embed[\s>]/i);
        expect(result).not.toMatch(/\son\w+\s*=/i);
        expect(result).not.toMatch(/javascript:/i);
      }),
      { numRuns: 50 }
    );
  });
});

/**
 * Property 28: Suspicious Email Detection
 * Email with executable attachment or phishing URL must be flagged suspicious.
 * Validates: Requirements 8.7
 */
describe('Feature: cloudflare-disposable-mail, Property 28: Suspicious Email Detection', () => {
  const execExtArb = fc.constantFrom('.exe', '.bat', '.cmd', '.scr', '.js', '.vbs');
  const filenameArb = fc.stringOf(
    fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz'.split('')),
    { minLength: 1, maxLength: 10 }
  );

  it('executable attachments are always flagged', () => {
    fc.assert(
      fc.property(filenameArb, execExtArb, (name, ext) => {
        const result = detectSuspicious([name + ext], '');
        expect(result.isSuspicious).toBe(true);
        expect(result.reason).toContain('Executable attachment');
      }),
      { numRuns: 30 }
    );
  });

  it('phishing patterns in body are flagged', () => {
    const phishingArb = fc.constantFrom(
      'Click here: bit.ly/abc123',
      'Please verify account immediately',
      'Your account will be suspended',
      'Login immediately to prevent',
      'Update payment information at paypal.fake.com',
    );

    fc.assert(
      fc.property(phishingArb, (body) => {
        const result = detectSuspicious([], body);
        expect(result.isSuspicious).toBe(true);
      }),
      { numRuns: 10 }
    );
  });

  it('safe emails are not flagged', () => {
    const safeFilenameArb = fc.constantFrom('document.pdf', 'photo.jpg', 'report.xlsx', 'notes.txt');
    const safeBodyArb = fc.constantFrom('Hello, how are you?', 'Meeting at 3pm', 'Please review the attached document');

    fc.assert(
      fc.property(safeFilenameArb, safeBodyArb, (filename, body) => {
        const result = detectSuspicious([filename], body);
        expect(result.isSuspicious).toBe(false);
      }),
      { numRuns: 10 }
    );
  });
});
