import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { validatePrefix, validateForwardingAddress } from '../../src/alias/validation';

/**
 * Feature: cloudflare-disposable-mail, Property 6: Alias Prefix Validation
 * Validates: Requirements 2.2, 2.4, 3.2
 *
 * For any string, validatePrefix should return valid=true if and only if ALL of:
 * - Length between 3 and 64 characters inclusive
 * - Contains only alphanumeric characters (a-z, A-Z, 0-9), dots (.), and hyphens (-)
 * - Does NOT start or end with a dot or hyphen
 * - Does NOT contain consecutive dots (..) or consecutive hyphens (--)
 */
describe('Feature: cloudflare-disposable-mail, Property 6: Alias Prefix Validation', () => {
  const ALLOWED_CHARS_REGEX = /^[a-zA-Z0-9.\-]+$/;
  const STARTS_WITH_DOT_OR_HYPHEN = /^[.\-]/;
  const ENDS_WITH_DOT_OR_HYPHEN = /[.\-]$/;
  const CONSECUTIVE_DOTS = /\.\./;
  const CONSECUTIVE_HYPHENS = /--/;

  function isValidPrefix(s: string): boolean {
    if (s.length < 3 || s.length > 64) return false;
    if (!ALLOWED_CHARS_REGEX.test(s)) return false;
    if (STARTS_WITH_DOT_OR_HYPHEN.test(s)) return false;
    if (ENDS_WITH_DOT_OR_HYPHEN.test(s)) return false;
    if (CONSECUTIVE_DOTS.test(s)) return false;
    if (CONSECUTIVE_HYPHENS.test(s)) return false;
    return true;
  }

  it('arbitrary strings: validatePrefix returns valid=true iff all format rules are satisfied', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 0, maxLength: 100 }), (s) => {
        const result = validatePrefix(s);
        const expected = isValidPrefix(s);
        expect(result.valid).toBe(expected);
      }),
      { numRuns: 100 }
    );
  });

  it('known-valid prefixes always pass validation', () => {
    // Generator for valid prefixes:
    // - starts with alphanumeric
    // - middle can have alphanumeric, single dots, single hyphens (no consecutive)
    // - ends with alphanumeric
    // - total length 3-64
    const alphanumChar = fc.constantFrom(
      ...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('')
    );

    const middleSegment = fc.array(
      fc.oneof(
        { weight: 5, arbitrary: alphanumChar },
        { weight: 1, arbitrary: fc.constantFrom('.', '-') }
      ),
      { minLength: 1, maxLength: 62 }
    ).map((chars) => {
      // Remove consecutive dots and consecutive hyphens
      const filtered: string[] = [];
      for (const ch of chars) {
        if (filtered.length > 0) {
          const last = filtered[filtered.length - 1];
          if ((ch === '.' && last === '.') || (ch === '-' && last === '-')) {
            // Replace with an alphanumeric char to avoid consecutive
            filtered.push('a');
            continue;
          }
        }
        filtered.push(ch);
      }
      // Ensure last char is not dot or hyphen (will be followed by end char)
      if (filtered.length > 0) {
        const last = filtered[filtered.length - 1];
        if (last === '.' || last === '-') {
          filtered[filtered.length - 1] = 'x';
        }
      }
      return filtered.join('');
    });

    const validPrefix = fc.tuple(alphanumChar, middleSegment, alphanumChar)
      .map(([start, middle, end]) => start + middle + end)
      .filter((s) => s.length >= 3 && s.length <= 64);

    fc.assert(
      fc.property(validPrefix, (prefix) => {
        const result = validatePrefix(prefix);
        expect(result.valid).toBe(true);
        expect(result.errors).toHaveLength(0);
      }),
      { numRuns: 100 }
    );
  });

  it('strings violating length constraints are rejected', () => {
    const tooShort = fc.string({ minLength: 0, maxLength: 2 });
    const tooLong = fc.string({ minLength: 65, maxLength: 200 });

    fc.assert(
      fc.property(tooShort, (s) => {
        const result = validatePrefix(s);
        expect(result.valid).toBe(false);
      }),
      { numRuns: 100 }
    );

    fc.assert(
      fc.property(tooLong, (s) => {
        const result = validatePrefix(s);
        expect(result.valid).toBe(false);
      }),
      { numRuns: 100 }
    );
  });

  it('strings starting or ending with dot/hyphen are rejected', () => {
    const validMiddle = fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')),
      { minLength: 1, maxLength: 60 }
    );
    const dotOrHyphen = fc.constantFrom('.', '-');

    // Starts with dot or hyphen
    fc.assert(
      fc.property(dotOrHyphen, validMiddle, (prefix, middle) => {
        const s = prefix + middle;
        if (s.length >= 3 && s.length <= 64) {
          const result = validatePrefix(s);
          expect(result.valid).toBe(false);
        }
      }),
      { numRuns: 100 }
    );

    // Ends with dot or hyphen
    fc.assert(
      fc.property(validMiddle, dotOrHyphen, (middle, suffix) => {
        const s = middle + suffix;
        if (s.length >= 3 && s.length <= 64) {
          const result = validatePrefix(s);
          expect(result.valid).toBe(false);
        }
      }),
      { numRuns: 100 }
    );
  });
});

/**
 * Feature: cloudflare-disposable-mail, Property 8: Email Address Validation (RFC 5322)
 * Validates: Requirements 2.7, 2.8
 *
 * For any string, validateForwardingAddress should return valid=true if and only if:
 * - Has local-part@domain format
 * - Local part: non-empty, only [a-zA-Z0-9._%+-]
 * - Domain: non-empty, has at least one dot, only [a-zA-Z0-9.-], doesn't start/end with dot or hyphen
 */
describe('Feature: cloudflare-disposable-mail, Property 8: Email Address Validation (RFC 5322)', () => {
  const LOCAL_PART_REGEX = /^[a-zA-Z0-9._%+\-]+$/;
  const DOMAIN_CHARS_REGEX = /^[a-zA-Z0-9.\-]+$/;
  const DOMAIN_START_END_REGEX = /^[.\-]|[.\-]$/;

  function isValidEmail(s: string): boolean {
    if (!s || s.trim().length === 0) return false;

    const atIndex = s.lastIndexOf('@');
    if (atIndex === -1) return false;

    const localPart = s.substring(0, atIndex);
    const domain = s.substring(atIndex + 1);

    // Local part validation
    if (localPart.length === 0) return false;
    if (!LOCAL_PART_REGEX.test(localPart)) return false;

    // Domain validation
    if (domain.length === 0) return false;
    if (!domain.includes('.')) return false;
    if (!DOMAIN_CHARS_REGEX.test(domain)) return false;
    if (DOMAIN_START_END_REGEX.test(domain)) return false;

    return true;
  }

  it('arbitrary strings: validateForwardingAddress returns valid=true iff RFC 5322 basic format is satisfied', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 0, maxLength: 100 }), (s) => {
        const result = validateForwardingAddress(s);
        const expected = isValidEmail(s);
        expect(result.valid).toBe(expected);
      }),
      { numRuns: 100 }
    );
  });

  it('known-valid emails always pass validation', () => {
    const localPartChar = fc.constantFrom(
      ...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._%+-'.split('')
    );
    const domainChar = fc.constantFrom(
      ...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')
    );

    const localPart = fc.stringOf(localPartChar, { minLength: 1, maxLength: 30 });

    // Domain label: starts and ends with alphanumeric, can have hyphens in middle
    const domainLabel = fc.tuple(
      domainChar,
      fc.stringOf(
        fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789-'.split('')),
        { minLength: 0, maxLength: 10 }
      ),
      domainChar
    ).map(([start, middle, end]) => start + middle + end);

    // TLD: 2-6 alpha chars
    const tld = fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz'.split('')),
      { minLength: 2, maxLength: 6 }
    );

    const validEmail = fc.tuple(localPart, domainLabel, tld)
      .map(([local, domain, tld]) => `${local}@${domain}.${tld}`)
      .filter((email) => {
        // Ensure domain part doesn't start/end with dot or hyphen
        const domain = email.substring(email.lastIndexOf('@') + 1);
        return !DOMAIN_START_END_REGEX.test(domain) && domain.includes('.');
      });

    fc.assert(
      fc.property(validEmail, (email) => {
        const result = validateForwardingAddress(email);
        expect(result.valid).toBe(true);
        expect(result.errors).toHaveLength(0);
      }),
      { numRuns: 100 }
    );
  });

  it('strings without @ symbol are always rejected', () => {
    const noAtString = fc.string({ minLength: 1, maxLength: 50 })
      .filter((s) => !s.includes('@'));

    fc.assert(
      fc.property(noAtString, (s) => {
        const result = validateForwardingAddress(s);
        expect(result.valid).toBe(false);
      }),
      { numRuns: 100 }
    );
  });

  it('emails with empty local part are rejected', () => {
    const domainWithDot = fc.tuple(
      fc.stringOf(
        fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')),
        { minLength: 1, maxLength: 10 }
      ),
      fc.stringOf(
        fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz'.split('')),
        { minLength: 2, maxLength: 5 }
      )
    ).map(([label, tld]) => `${label}.${tld}`);

    fc.assert(
      fc.property(domainWithDot, (domain) => {
        const result = validateForwardingAddress(`@${domain}`);
        expect(result.valid).toBe(false);
      }),
      { numRuns: 100 }
    );
  });

  it('emails with domain missing a dot are rejected', () => {
    const localPart = fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')),
      { minLength: 1, maxLength: 20 }
    );
    const domainNoDot = fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')),
      { minLength: 1, maxLength: 20 }
    );

    fc.assert(
      fc.property(localPart, domainNoDot, (local, domain) => {
        const result = validateForwardingAddress(`${local}@${domain}`);
        expect(result.valid).toBe(false);
      }),
      { numRuns: 100 }
    );
  });
});
