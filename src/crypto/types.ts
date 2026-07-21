export interface EncryptedData {
  ciphertext: ArrayBuffer;
  iv: Uint8Array; // 12 bytes for AES-GCM
  salt: Uint8Array; // 16 bytes for key derivation
}
