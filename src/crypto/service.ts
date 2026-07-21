import type { EncryptedData } from '../crypto/types';

const PBKDF2_ITERATIONS = 100000;
const IV_LENGTH = 12; // 12 bytes for AES-GCM
const SALT_LENGTH = 16; // 16 bytes for key derivation
const KEY_LENGTH = 256; // AES-256

/**
 * Derives a CryptoKey from a master key string and salt using PBKDF2 with SHA-256.
 */
async function deriveKey(masterKey: string, salt: Uint8Array): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(masterKey),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    {
      name: 'AES-GCM',
      length: KEY_LENGTH,
    },
    true,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypts data using AES-256-GCM with a key derived from the master key.
 * Generates a random 12-byte IV and 16-byte salt per operation.
 */
async function encrypt(data: ArrayBuffer, masterKey: string): Promise<EncryptedData> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH));

  const key = await deriveKey(masterKey, salt);

  const ciphertext = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
    },
    key,
    data
  );

  return { ciphertext, iv, salt };
}

/**
 * Decrypts data using AES-256-GCM with a key derived from the master key.
 * Uses the IV and salt stored alongside the ciphertext.
 */
async function decrypt(encrypted: EncryptedData, masterKey: string): Promise<ArrayBuffer> {
  const key = await deriveKey(masterKey, encrypted.salt);

  return crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: encrypted.iv,
    },
    key,
    encrypted.ciphertext
  );
}

export const EncryptionService = {
  encrypt,
  decrypt,
  deriveKey,
};
