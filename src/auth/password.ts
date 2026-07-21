/**
 * Password hashing using PBKDF2-SHA256 via Web Crypto API.
 * Compatible with Cloudflare Workers (no WASM needed).
 *
 * Format: $pbkdf2-sha256$iterations$base64salt$base64hash
 */

const ITERATIONS = 100000; // Cloudflare Workers max supported
const SALT_LENGTH = 16;
const HASH_LENGTH = 32;

function generateSalt(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(SALT_LENGTH));
}

function toBase64(buf: Uint8Array): string {
  let binary = '';
  for (const byte of buf) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(str: string): Uint8Array {
  const binary = atob(str);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = generateSalt();
  const encoder = new TextEncoder();

  const keyMaterial = await crypto.subtle.importKey(
    'raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']
  );

  const hashBuffer = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
    keyMaterial,
    HASH_LENGTH * 8
  );

  const hash = new Uint8Array(hashBuffer);
  return `$pbkdf2-sha256$${ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`;
}

export async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  if (!password || !encoded) return false;

  try {
    const parts = encoded.split('$');
    // Format: $pbkdf2-sha256$iterations$salt$hash
    if (parts.length !== 5 || parts[1] !== 'pbkdf2-sha256') return false;

    const iterations = parseInt(parts[2], 10);
    const salt = fromBase64(parts[3]);
    const expectedHash = fromBase64(parts[4]);

    const encoder = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      'raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']
    );

    const hashBuffer = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
      keyMaterial,
      expectedHash.length * 8
    );

    const actualHash = new Uint8Array(hashBuffer);

    // Constant-time comparison
    if (actualHash.length !== expectedHash.length) return false;
    let diff = 0;
    for (let i = 0; i < actualHash.length; i++) {
      diff |= actualHash[i] ^ expectedHash[i];
    }
    return diff === 0;
  } catch {
    return false;
  }
}
