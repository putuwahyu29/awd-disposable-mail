import { describe, it, expect } from 'vitest';
import { EncryptionService } from '../../src/crypto/service';

describe('EncryptionService', () => {
  const masterKey = 'test-master-key-for-encryption';

  describe('encrypt', () => {
    it('should return EncryptedData with ciphertext, iv, and salt', async () => {
      const data = new TextEncoder().encode('Hello, World!').buffer;
      const result = await EncryptionService.encrypt(data, masterKey);

      expect(result.ciphertext).toBeInstanceOf(ArrayBuffer);
      expect(result.ciphertext.byteLength).toBeGreaterThan(0);
      expect(result.iv).toBeInstanceOf(Uint8Array);
      expect(result.iv.length).toBe(12);
      expect(result.salt).toBeInstanceOf(Uint8Array);
      expect(result.salt.length).toBe(16);
    });

    it('should produce different ciphertext for the same input (random IV/salt)', async () => {
      const data = new TextEncoder().encode('Same data').buffer;
      const result1 = await EncryptionService.encrypt(data, masterKey);
      const result2 = await EncryptionService.encrypt(data, masterKey);

      // IV and salt should differ
      expect(result1.iv).not.toEqual(result2.iv);
      expect(result1.salt).not.toEqual(result2.salt);

      // Ciphertext should differ due to different IV/salt
      const ct1 = new Uint8Array(result1.ciphertext);
      const ct2 = new Uint8Array(result2.ciphertext);
      expect(ct1).not.toEqual(ct2);
    });

    it('should produce ciphertext different from plaintext', async () => {
      const plaintext = new TextEncoder().encode('Secret message');
      const data = plaintext.buffer;
      const result = await EncryptionService.encrypt(data, masterKey);

      const ciphertextBytes = new Uint8Array(result.ciphertext);
      expect(ciphertextBytes).not.toEqual(plaintext);
    });
  });

  describe('decrypt', () => {
    it('should decrypt ciphertext back to original data', async () => {
      const originalText = 'Hello, World! This is a test message.';
      const data = new TextEncoder().encode(originalText).buffer;

      const encrypted = await EncryptionService.encrypt(data, masterKey);
      const decrypted = await EncryptionService.decrypt(encrypted, masterKey);

      const decryptedText = new TextDecoder().decode(decrypted);
      expect(decryptedText).toBe(originalText);
    });

    it('should handle empty data', async () => {
      const data = new ArrayBuffer(0);

      const encrypted = await EncryptionService.encrypt(data, masterKey);
      const decrypted = await EncryptionService.decrypt(encrypted, masterKey);

      expect(decrypted.byteLength).toBe(0);
    });

    it('should handle binary data', async () => {
      const binaryData = new Uint8Array([0, 1, 2, 255, 128, 64, 32, 16]);
      const data = binaryData.buffer;

      const encrypted = await EncryptionService.encrypt(data, masterKey);
      const decrypted = await EncryptionService.decrypt(encrypted, masterKey);

      expect(new Uint8Array(decrypted)).toEqual(binaryData);
    });

    it('should fail to decrypt with wrong master key', async () => {
      const data = new TextEncoder().encode('Secret').buffer;
      const encrypted = await EncryptionService.encrypt(data, masterKey);

      await expect(
        EncryptionService.decrypt(encrypted, 'wrong-key')
      ).rejects.toThrow();
    });

    it('should fail to decrypt with tampered ciphertext', async () => {
      const data = new TextEncoder().encode('Secret').buffer;
      const encrypted = await EncryptionService.encrypt(data, masterKey);

      // Tamper with ciphertext
      const tampered = new Uint8Array(encrypted.ciphertext);
      tampered[0] ^= 0xff;

      await expect(
        EncryptionService.decrypt(
          { ciphertext: tampered.buffer, iv: encrypted.iv, salt: encrypted.salt },
          masterKey
        )
      ).rejects.toThrow();
    });

    it('should fail to decrypt with tampered IV', async () => {
      const data = new TextEncoder().encode('Secret').buffer;
      const encrypted = await EncryptionService.encrypt(data, masterKey);

      // Tamper with IV
      const tamperedIv = new Uint8Array(encrypted.iv);
      tamperedIv[0] ^= 0xff;

      await expect(
        EncryptionService.decrypt(
          { ciphertext: encrypted.ciphertext, iv: tamperedIv, salt: encrypted.salt },
          masterKey
        )
      ).rejects.toThrow();
    });
  });

  describe('deriveKey', () => {
    it('should derive a CryptoKey from master key and salt', async () => {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const key = await EncryptionService.deriveKey(masterKey, salt);

      expect(key).toBeDefined();
      expect(key.type).toBe('secret');
      expect(key.algorithm).toMatchObject({ name: 'AES-GCM', length: 256 });
      expect(key.usages).toContain('encrypt');
      expect(key.usages).toContain('decrypt');
    });

    it('should derive the same key for same master key and salt', async () => {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const key1 = await EncryptionService.deriveKey(masterKey, salt);
      const key2 = await EncryptionService.deriveKey(masterKey, salt);

      // Export both keys to compare
      const raw1 = await crypto.subtle.exportKey('raw', key1);
      const raw2 = await crypto.subtle.exportKey('raw', key2);

      expect(new Uint8Array(raw1)).toEqual(new Uint8Array(raw2));
    });

    it('should derive different keys for different salts', async () => {
      const salt1 = crypto.getRandomValues(new Uint8Array(16));
      const salt2 = crypto.getRandomValues(new Uint8Array(16));
      const key1 = await EncryptionService.deriveKey(masterKey, salt1);
      const key2 = await EncryptionService.deriveKey(masterKey, salt2);

      const raw1 = await crypto.subtle.exportKey('raw', key1);
      const raw2 = await crypto.subtle.exportKey('raw', key2);

      expect(new Uint8Array(raw1)).not.toEqual(new Uint8Array(raw2));
    });
  });
});
