import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { EncryptionService } from '../../src/crypto/service';

// PBKDF2 with 100k iterations is computationally expensive, so we use a longer timeout
const TEST_TIMEOUT = 60_000;

/**
 * Feature: cloudflare-disposable-mail, Property 25: Encryption Round-Trip
 * Validates: Requirements 8.1
 *
 * For any byte array (representing email body or attachment), encrypting with
 * AES-256-GCM and then decrypting with the same key SHALL produce the original byte array.
 */
describe('Feature: cloudflare-disposable-mail, Property 25: Encryption Round-Trip', () => {
  /**
   * Generator for master keys - non-empty strings used for key derivation.
   */
  const masterKeyArb = fc.string({ minLength: 1, maxLength: 64 });

  /**
   * Generator for arbitrary byte arrays representing email body or attachment data.
   * Covers empty arrays, small payloads, and larger payloads up to 4KB.
   */
  const byteArrayArb = fc.uint8Array({ minLength: 0, maxLength: 4096 });

  it('encrypt then decrypt produces the original byte array', async () => {
    await fc.assert(
      fc.asyncProperty(byteArrayArb, masterKeyArb, async (data, masterKey) => {
        const inputBuffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);

        const encrypted = await EncryptionService.encrypt(inputBuffer, masterKey);
        const decrypted = await EncryptionService.decrypt(encrypted, masterKey);

        const decryptedBytes = new Uint8Array(decrypted);
        expect(decryptedBytes).toEqual(data);
      }),
      { numRuns: 100 }
    );
  });

  it('encrypt produces ciphertext different from plaintext for non-empty data', async () => {
    const nonEmptyByteArrayArb = fc.uint8Array({ minLength: 1, maxLength: 4096 });

    await fc.assert(
      fc.asyncProperty(nonEmptyByteArrayArb, masterKeyArb, async (data, masterKey) => {
        const inputBuffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);

        const encrypted = await EncryptionService.encrypt(inputBuffer, masterKey);

        const ciphertextBytes = new Uint8Array(encrypted.ciphertext);
        // Ciphertext should differ from plaintext (AES-GCM also appends auth tag)
        expect(ciphertextBytes).not.toEqual(data);
      }),
      { numRuns: 100 }
    );
  });

  it('encrypt generates unique IV and salt per operation', async () => {
    await fc.assert(
      fc.asyncProperty(byteArrayArb, masterKeyArb, async (data, masterKey) => {
        const inputBuffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);

        const encrypted1 = await EncryptionService.encrypt(inputBuffer, masterKey);
        const encrypted2 = await EncryptionService.encrypt(inputBuffer, masterKey);

        // IV (12 bytes) and salt (16 bytes) should be different across encryptions
        const ivMatch =
          encrypted1.iv.length === encrypted2.iv.length &&
          encrypted1.iv.every((byte, i) => byte === encrypted2.iv[i]);
        const saltMatch =
          encrypted1.salt.length === encrypted2.salt.length &&
          encrypted1.salt.every((byte, i) => byte === encrypted2.salt[i]);

        // It's astronomically unlikely both IV and salt match for random generation
        expect(ivMatch && saltMatch).toBe(false);
      }),
      { numRuns: 100 }
    );
  });

  it('decrypt with wrong key fails', async () => {
    const differentKeysArb = fc
      .tuple(masterKeyArb, masterKeyArb)
      .filter(([k1, k2]) => k1 !== k2);

    await fc.assert(
      fc.asyncProperty(
        fc.uint8Array({ minLength: 1, maxLength: 512 }),
        differentKeysArb,
        async (data, [encryptKey, decryptKey]) => {
          const inputBuffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);

          const encrypted = await EncryptionService.encrypt(inputBuffer, encryptKey);

          await expect(
            EncryptionService.decrypt(encrypted, decryptKey)
          ).rejects.toThrow();
        }
      ),
      { numRuns: 100 }
    );
  });
});
