import { describe, it, expect } from 'vitest';
import { validatePassword } from '../../../src/auth/validation';

describe('validatePassword', () => {
  it('should accept a valid password meeting all criteria', () => {
    const result = validatePassword('MyStr0ng!');
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('should reject a password shorter than 8 characters', () => {
    const result = validatePassword('Ab1!xyz');
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Password must be at least 8 characters long');
  });

  it('should reject a password without uppercase letters', () => {
    const result = validatePassword('mystr0ng!');
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Password must contain at least one uppercase letter');
  });

  it('should reject a password without lowercase letters', () => {
    const result = validatePassword('MYSTR0NG!');
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Password must contain at least one lowercase letter');
  });

  it('should reject a password without digits', () => {
    const result = validatePassword('MyStrong!');
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Password must contain at least one digit');
  });

  it('should reject a password without special characters', () => {
    const result = validatePassword('MyStr0ng1');
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Password must contain at least one special character');
  });

  it('should return multiple errors for a password failing multiple criteria', () => {
    const result = validatePassword('short');
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(1);
    expect(result.errors).toContain('Password must be at least 8 characters long');
    expect(result.errors).toContain('Password must contain at least one uppercase letter');
    expect(result.errors).toContain('Password must contain at least one digit');
    expect(result.errors).toContain('Password must contain at least one special character');
  });

  it('should accept a password with exactly 8 characters meeting all criteria', () => {
    const result = validatePassword('Ab1!cdef');
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('should reject an empty string with all error messages', () => {
    const result = validatePassword('');
    expect(result.valid).toBe(false);
    expect(result.errors).toHaveLength(5);
  });
});
