import { describe, it, expect } from 'vitest';
import { validatePrefix, validateForwardingAddress } from '../../src/alias/validation';

describe('validatePrefix', () => {
  describe('valid prefixes', () => {
    it('accepts a simple alphanumeric prefix', () => {
      const result = validatePrefix('abc');
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('accepts prefix with dots and hyphens in the middle', () => {
      const result = validatePrefix('my.email-alias');
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('accepts prefix at minimum length (3 chars)', () => {
      const result = validatePrefix('abc');
      expect(result.valid).toBe(true);
    });

    it('accepts prefix at maximum length (64 chars)', () => {
      const result = validatePrefix('a'.repeat(64));
      expect(result.valid).toBe(true);
    });

    it('accepts prefix with uppercase letters', () => {
      const result = validatePrefix('MyAlias');
      expect(result.valid).toBe(true);
    });

    it('accepts prefix with numbers', () => {
      const result = validatePrefix('user123');
      expect(result.valid).toBe(true);
    });
  });

  describe('invalid prefixes - length', () => {
    it('rejects prefix shorter than 3 characters', () => {
      const result = validatePrefix('ab');
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Prefix must be between 3 and 64 characters');
    });

    it('rejects empty prefix', () => {
      const result = validatePrefix('');
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Prefix must be between 3 and 64 characters');
    });

    it('rejects prefix longer than 64 characters', () => {
      const result = validatePrefix('a'.repeat(65));
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Prefix must be between 3 and 64 characters');
    });
  });

  describe('invalid prefixes - characters', () => {
    it('rejects prefix with spaces', () => {
      const result = validatePrefix('my alias');
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Prefix can only contain alphanumeric characters, dots, and hyphens');
    });

    it('rejects prefix with underscores', () => {
      const result = validatePrefix('my_alias');
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Prefix can only contain alphanumeric characters, dots, and hyphens');
    });

    it('rejects prefix with special characters', () => {
      const result = validatePrefix('my@alias');
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Prefix can only contain alphanumeric characters, dots, and hyphens');
    });
  });

  describe('invalid prefixes - start/end', () => {
    it('rejects prefix starting with a dot', () => {
      const result = validatePrefix('.abc');
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Prefix must not start with a dot or hyphen');
    });

    it('rejects prefix starting with a hyphen', () => {
      const result = validatePrefix('-abc');
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Prefix must not start with a dot or hyphen');
    });

    it('rejects prefix ending with a dot', () => {
      const result = validatePrefix('abc.');
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Prefix must not end with a dot or hyphen');
    });

    it('rejects prefix ending with a hyphen', () => {
      const result = validatePrefix('abc-');
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Prefix must not end with a dot or hyphen');
    });
  });

  describe('invalid prefixes - consecutive characters', () => {
    it('rejects prefix with consecutive dots', () => {
      const result = validatePrefix('my..alias');
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Prefix must not contain consecutive dots');
    });

    it('rejects prefix with consecutive hyphens', () => {
      const result = validatePrefix('my--alias');
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Prefix must not contain consecutive hyphens');
    });
  });
});

describe('validateForwardingAddress', () => {
  describe('valid email addresses', () => {
    it('accepts a standard email address', () => {
      const result = validateForwardingAddress('user@example.com');
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('accepts email with dots in local part', () => {
      const result = validateForwardingAddress('first.last@example.com');
      expect(result.valid).toBe(true);
    });

    it('accepts email with plus sign in local part', () => {
      const result = validateForwardingAddress('user+tag@example.com');
      expect(result.valid).toBe(true);
    });

    it('accepts email with hyphens in local part', () => {
      const result = validateForwardingAddress('user-name@example.com');
      expect(result.valid).toBe(true);
    });

    it('accepts email with underscores in local part', () => {
      const result = validateForwardingAddress('user_name@example.com');
      expect(result.valid).toBe(true);
    });

    it('accepts email with subdomain', () => {
      const result = validateForwardingAddress('user@mail.example.com');
      expect(result.valid).toBe(true);
    });

    it('accepts email with hyphen in domain', () => {
      const result = validateForwardingAddress('user@my-domain.com');
      expect(result.valid).toBe(true);
    });
  });

  describe('invalid email addresses', () => {
    it('rejects empty string', () => {
      const result = validateForwardingAddress('');
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Email address is required');
    });

    it('rejects email without @ symbol', () => {
      const result = validateForwardingAddress('userexample.com');
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Email address must contain an @ symbol');
    });

    it('rejects email with empty local part', () => {
      const result = validateForwardingAddress('@example.com');
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Email local part must not be empty');
    });

    it('rejects email with empty domain', () => {
      const result = validateForwardingAddress('user@');
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Email domain must not be empty');
    });

    it('rejects email with domain without dot', () => {
      const result = validateForwardingAddress('user@localhost');
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Email domain must contain at least one dot');
    });

    it('rejects email with invalid characters in local part', () => {
      const result = validateForwardingAddress('user name@example.com');
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Email local part contains invalid characters');
    });

    it('rejects email with invalid characters in domain', () => {
      const result = validateForwardingAddress('user@exam ple.com');
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Email domain contains invalid characters');
    });

    it('rejects email with domain starting with dot', () => {
      const result = validateForwardingAddress('user@.example.com');
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Email domain must not start or end with a dot or hyphen');
    });

    it('rejects email with domain ending with dot', () => {
      const result = validateForwardingAddress('user@example.com.');
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Email domain must not start or end with a dot or hyphen');
    });

    it('rejects email with domain starting with hyphen', () => {
      const result = validateForwardingAddress('user@-example.com');
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Email domain must not start or end with a dot or hyphen');
    });
  });
});
