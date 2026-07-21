import { describe, it, expect } from 'vitest';
import { hashPassword, verifyPassword } from '../../../src/auth/password';

describe('password hashing', () => {
  it('should hash a password and return encoded Argon2id format', async () => {
    const password = 'MyStr0ng!Pass';
    const hash = await hashPassword(password);

    // Should start with the argon2id identifier
    expect(hash).toMatch(/^\$argon2id\$/);
    // Should contain the correct parameters
    expect(hash).toContain('m=65536,t=3,p=4');
    // Should not equal the plaintext password
    expect(hash).not.toBe(password);
  });

  it('should produce different hashes for the same password (random salt)', async () => {
    const password = 'MyStr0ng!Pass';
    const hash1 = await hashPassword(password);
    const hash2 = await hashPassword(password);

    expect(hash1).not.toBe(hash2);
  });

  it('should verify a correct password against its hash', async () => {
    const password = 'MyStr0ng!Pass';
    const hash = await hashPassword(password);

    const result = await verifyPassword(password, hash);
    expect(result).toBe(true);
  });

  it('should reject an incorrect password', async () => {
    const password = 'MyStr0ng!Pass';
    const hash = await hashPassword(password);

    const result = await verifyPassword('WrongPassword1!', hash);
    expect(result).toBe(false);
  });

  it('should reject an empty password against a valid hash', async () => {
    const password = 'MyStr0ng!Pass';
    const hash = await hashPassword(password);

    const result = await verifyPassword('', hash);
    expect(result).toBe(false);
  });
});
