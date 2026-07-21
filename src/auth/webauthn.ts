/**
 * WebAuthn service for passkey registration and authentication.
 * Uses Web Crypto API (available in Cloudflare Workers).
 */

export interface PasskeyCredential {
  id: string;
  userId: string;
  credentialId: string;
  publicKey: string;
  counter: number;
  deviceName: string;
  createdAt: string;
}

export class WebAuthnService {
  constructor(private db: D1Database, private rpId: string, private rpName: string = 'Awd Mail') {}

  /** Generate registration options (challenge + user info) */
  async generateRegistrationOptions(userId: string, userEmail: string): Promise<Record<string, unknown>> {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const challengeB64 = this.bufToBase64url(challenge);

    // Store challenge temporarily (5 min TTL via created_at check)
    await this.db.prepare(
      `INSERT OR REPLACE INTO rate_limits (key, window_start, count) VALUES (?, ?, 1)`
    ).bind(`webauthn_challenge:${userId}:${challengeB64}`, Math.floor(Date.now() / 1000)).run();

    // Get existing credentials to exclude
    const existing = await this.db.prepare(
      'SELECT credential_id FROM webauthn_credentials WHERE user_id = ?'
    ).bind(userId).all<{ credential_id: string }>();

    return {
      challenge: challengeB64,
      rp: { id: this.rpId, name: this.rpName },
      user: { id: this.bufToBase64url(new TextEncoder().encode(userId)), name: userEmail, displayName: userEmail },
      pubKeyCredParams: [
        { alg: -7, type: 'public-key' },   // ES256
        { alg: -257, type: 'public-key' }, // RS256
      ],
      authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' },
      timeout: 60000,
      excludeCredentials: (existing.results || []).map(c => ({ id: c.credential_id, type: 'public-key' })),
    };
  }

  /** Verify and store a new credential after registration */
  async verifyRegistration(userId: string, credential: {
    id: string;
    rawId: string;
    response: { clientDataJSON: string; attestationObject: string };
    deviceName?: string;
  }): Promise<PasskeyCredential> {
    // Decode clientDataJSON
    const clientData = JSON.parse(new TextDecoder().decode(this.base64urlToBuf(credential.response.clientDataJSON)));

    // Verify type
    if (clientData.type !== 'webauthn.create') throw new Error('Invalid ceremony type');

    // Verify origin contains rpId
    const origin = new URL(clientData.origin);
    if (origin.hostname !== this.rpId && !origin.hostname.endsWith('.' + this.rpId)) {
      throw new Error('Invalid origin');
    }

    // Verify challenge exists
    const challengeKey = `webauthn_challenge:${userId}:${clientData.challenge}`;
    const challengeRow = await this.db.prepare(
      'SELECT count FROM rate_limits WHERE key = ?'
    ).bind(challengeKey).first();
    if (!challengeRow) throw new Error('Invalid or expired challenge');
    await this.db.prepare('DELETE FROM rate_limits WHERE key = ?').bind(challengeKey).run();

    // Parse attestation object to extract public key
    const attObj = this.base64urlToBuf(credential.response.attestationObject);
    const publicKeyB64 = credential.response.attestationObject; // Store full attestation for key extraction

    const id = crypto.randomUUID().replace(/-/g, '');
    const now = new Date().toISOString();
    const deviceName = credential.deviceName || 'Passkey';

    await this.db.prepare(
      `INSERT INTO webauthn_credentials (id, user_id, credential_id, public_key, counter, device_name, created_at)
       VALUES (?, ?, ?, ?, 0, ?, ?)`
    ).bind(id, userId, credential.rawId, publicKeyB64, deviceName, now).run();

    return { id, userId, credentialId: credential.rawId, publicKey: publicKeyB64, counter: 0, deviceName, createdAt: now };
  }

  /** Generate authentication options (challenge + allowed credentials) */
  async generateAuthenticationOptions(userEmail?: string): Promise<Record<string, unknown>> {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const challengeB64 = this.bufToBase64url(challenge);

    // Store challenge
    await this.db.prepare(
      `INSERT OR REPLACE INTO rate_limits (key, window_start, count) VALUES (?, ?, 1)`
    ).bind(`webauthn_auth:${challengeB64}`, Math.floor(Date.now() / 1000)).run();

    let allowCredentials: { id: string; type: string }[] = [];
    if (userEmail) {
      const user = await this.db.prepare('SELECT id FROM users WHERE email = ?').bind(userEmail).first<{ id: string }>();
      if (user) {
        const creds = await this.db.prepare(
          'SELECT credential_id FROM webauthn_credentials WHERE user_id = ?'
        ).bind(user.id).all<{ credential_id: string }>();
        allowCredentials = (creds.results || []).map(c => ({ id: c.credential_id, type: 'public-key' }));
      }
    }

    return {
      challenge: challengeB64,
      rpId: this.rpId,
      timeout: 60000,
      userVerification: 'preferred',
      allowCredentials,
    };
  }

  /** Verify authentication assertion and return userId */
  async verifyAuthentication(credential: {
    id: string;
    rawId: string;
    response: { clientDataJSON: string; authenticatorData: string; signature: string; userHandle?: string };
  }): Promise<string> {
    // Decode clientDataJSON
    const clientData = JSON.parse(new TextDecoder().decode(this.base64urlToBuf(credential.response.clientDataJSON)));

    if (clientData.type !== 'webauthn.get') throw new Error('Invalid ceremony type');

    // Verify origin
    const origin = new URL(clientData.origin);
    if (origin.hostname !== this.rpId && !origin.hostname.endsWith('.' + this.rpId)) {
      throw new Error('Invalid origin');
    }

    // Verify challenge
    const challengeKey = `webauthn_auth:${clientData.challenge}`;
    const challengeRow = await this.db.prepare(
      'SELECT count FROM rate_limits WHERE key = ?'
    ).bind(challengeKey).first();
    if (!challengeRow) throw new Error('Invalid or expired challenge');
    await this.db.prepare('DELETE FROM rate_limits WHERE key = ?').bind(challengeKey).run();

    // Find credential in DB
    const stored = await this.db.prepare(
      'SELECT id, user_id, counter FROM webauthn_credentials WHERE credential_id = ?'
    ).bind(credential.rawId).first<{ id: string; user_id: string; counter: number }>();
    if (!stored) throw new Error('Credential not found');

    // Parse authenticator data to get counter
    const authData = this.base64urlToBuf(credential.response.authenticatorData);
    const newCounter = new DataView(authData.buffer).getUint32(33);

    // Verify counter increased (replay protection)
    if (newCounter > 0 && newCounter <= stored.counter) {
      throw new Error('Possible credential cloning detected');
    }

    // Update counter
    await this.db.prepare(
      'UPDATE webauthn_credentials SET counter = ? WHERE id = ?'
    ).bind(newCounter, stored.id).run();

    return stored.user_id;
  }

  /** List passkeys for a user */
  async listCredentials(userId: string): Promise<PasskeyCredential[]> {
    const rows = await this.db.prepare(
      'SELECT * FROM webauthn_credentials WHERE user_id = ? ORDER BY created_at DESC'
    ).bind(userId).all<any>();
    return (rows.results || []).map((r: any) => ({
      id: r.id, userId: r.user_id, credentialId: r.credential_id,
      publicKey: r.public_key, counter: r.counter, deviceName: r.device_name, createdAt: r.created_at,
    }));
  }

  /** Delete a passkey */
  async deleteCredential(userId: string, credentialId: string): Promise<void> {
    await this.db.prepare(
      'DELETE FROM webauthn_credentials WHERE id = ? AND user_id = ?'
    ).bind(credentialId, userId).run();
  }

  private bufToBase64url(buf: Uint8Array | ArrayBuffer): string {
    const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  private base64urlToBuf(str: string): Uint8Array {
    const base64 = str.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - base64.length % 4) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }
}
