import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { hashPassword, verifyPassword } from '../../src/auth/password';
import { validatePassword } from '../../src/auth/validation';

/**
 * Feature: cloudflare-disposable-mail, Property 4: Password Hash Round-Trip
 * Validates: Requirements 1.7, 1.8
 *
 * For any password string that passes validation, hashing with Argon2id and then
 * verifying the original password against the hash SHALL return true, and the hash
 * SHALL never equal the plaintext password.
 */
describe('Feature: cloudflare-disposable-mail, Property 4: Password Hash Round-Trip', () => {
  /**
   * Generator for valid passwords that satisfy all validation criteria:
   * - length >= 8
   * - at least one uppercase letter [A-Z]
   * - at least one lowercase letter [a-z]
   * - at least one digit [0-9]
   * - at least one special character (non-alphanumeric)
   */
  const validPasswordArb = fc
    .tuple(
      fc.stringOf(fc.constantFrom(...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')), { minLength: 1, maxLength: 3 }),
      fc.stringOf(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz'.split('')), { minLength: 1, maxLength: 3 }),
      fc.stringOf(fc.constantFrom(...'0123456789'.split('')), { minLength: 1, maxLength: 3 }),
      fc.stringOf(fc.constantFrom(...'!@#$%^&*()-_=+[]{}|;:,.<>?/~`'.split('')), { minLength: 1, maxLength: 3 }),
      fc.stringOf(
        fc.constantFrom(
          ...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*'.split('')
        ),
        { minLength: 0, maxLength: 8 }
      )
    )
    .map(([upper, lower, digit, special, extra]) => {
      // Combine all parts and shuffle
      const chars = (upper + lower + digit + special + extra).split('');
      // Fisher-Yates shuffle using a simple deterministic approach based on char codes
      for (let i = chars.length - 1; i > 0; i--) {
        const j = (chars[i].charCodeAt(0) + i) % (i + 1);
        [chars[i], chars[j]] = [chars[j], chars[i]];
      }
      return chars.join('');
    })
    .filter((pw) => {
      // Ensure the generated password actually passes validation
      return (
        pw.length >= 8 &&
        /[A-Z]/.test(pw) &&
        /[a-z]/.test(pw) &&
        /[0-9]/.test(pw) &&
        /[^A-Za-z0-9]/.test(pw)
      );
    });

  it('hashing then verifying a valid password returns true', async () => {
    await fc.assert(
      fc.asyncProperty(validPasswordArb, async (password) => {
        const hash = await hashPassword(password);
        const isValid = await verifyPassword(password, hash);
        expect(isValid).toBe(true);
      }),
      { numRuns: 100 }
    );
  });

  it('hash is never equal to the plaintext password', async () => {
    await fc.assert(
      fc.asyncProperty(validPasswordArb, async (password) => {
        const hash = await hashPassword(password);
        expect(hash).not.toBe(password);
      }),
      { numRuns: 100 }
    );
  });
});

/**
 * Feature: cloudflare-disposable-mail, Property 5: Password Validation Rules
 * Validates: Requirements 1.7, 1.8
 *
 * For any string, the password validation function SHALL return valid=true if and only if
 * the string has length >= 8 AND contains at least one uppercase letter AND at least one
 * lowercase letter AND at least one digit AND at least one special character.
 */
describe('Feature: cloudflare-disposable-mail, Property 5: Password Validation Rules', () => {
  it('validatePassword returns valid=true if and only if all criteria are met', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 0, maxLength: 50 }), (input) => {
        const result = validatePassword(input);

        const hasMinLength = input.length >= 8;
        const hasUppercase = /[A-Z]/.test(input);
        const hasLowercase = /[a-z]/.test(input);
        const hasDigit = /[0-9]/.test(input);
        const hasSpecial = /[^A-Za-z0-9]/.test(input);

        const shouldBeValid = hasMinLength && hasUppercase && hasLowercase && hasDigit && hasSpecial;

        expect(result.valid).toBe(shouldBeValid);
      }),
      { numRuns: 100 }
    );
  });

  it('validatePassword returns errors only for criteria that are not met', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 0, maxLength: 50 }), (input) => {
        const result = validatePassword(input);

        const hasMinLength = input.length >= 8;
        const hasUppercase = /[A-Z]/.test(input);
        const hasLowercase = /[a-z]/.test(input);
        const hasDigit = /[0-9]/.test(input);
        const hasSpecial = /[^A-Za-z0-9]/.test(input);

        // Count how many criteria fail
        let expectedErrorCount = 0;
        if (!hasMinLength) expectedErrorCount++;
        if (!hasUppercase) expectedErrorCount++;
        if (!hasLowercase) expectedErrorCount++;
        if (!hasDigit) expectedErrorCount++;
        if (!hasSpecial) expectedErrorCount++;

        expect(result.errors.length).toBe(expectedErrorCount);
      }),
      { numRuns: 100 }
    );
  });
});
