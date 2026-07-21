import { Hono } from 'hono';
import { WebAuthnService } from '../../auth/webauthn';
import { SessionService } from '../../auth/session';
import { generateTokenPair, storeRefreshToken } from '../../auth/token';
import type { Env } from '../../types/env';

const passkeys = new Hono<{ Bindings: Env; Variables: { userId: string; validatedBody: unknown } }>();

// --- Passkey Registration (requires auth) ---

passkeys.post('/passkey/register-options', async (c) => {
  const userId = c.get('userId');
  const user = await c.env.DB.prepare('SELECT email FROM users WHERE id = ?').bind(userId).first<{ email: string }>();
  if (!user) return c.json({ status: 'error', error: { message: 'User not found' } }, 404);

  const webauthn = new WebAuthnService(c.env.DB, c.env.DOMAIN);
  const options = await webauthn.generateRegistrationOptions(userId, user.email);
  return c.json({ status: 'success', data: options });
});

passkeys.post('/passkey/register', async (c) => {
  const userId = c.get('userId');
  const body = c.get('validatedBody') as any;
  if (!body?.id || !body?.rawId || !body?.response) {
    return c.json({ status: 'error', error: { message: 'Invalid credential data' } }, 400);
  }

  const webauthn = new WebAuthnService(c.env.DB, c.env.DOMAIN);
  try {
    const cred = await webauthn.verifyRegistration(userId, body);
    return c.json({ status: 'success', data: { id: cred.id, deviceName: cred.deviceName } });
  } catch (e: any) {
    return c.json({ status: 'error', error: { message: e.message || 'Registration failed' } }, 400);
  }
});

passkeys.get('/passkey/credentials', async (c) => {
  const userId = c.get('userId');
  const webauthn = new WebAuthnService(c.env.DB, c.env.DOMAIN);
  const creds = await webauthn.listCredentials(userId);
  return c.json({ status: 'success', data: creds.map(cr => ({ id: cr.id, deviceName: cr.deviceName, createdAt: cr.createdAt })) });
});

passkeys.delete('/passkey/credentials/:id', async (c) => {
  const userId = c.get('userId');
  const webauthn = new WebAuthnService(c.env.DB, c.env.DOMAIN);
  await webauthn.deleteCredential(userId, c.req.param('id'));
  return c.json({ status: 'success' });
});

// --- Passkey Authentication (public) ---

passkeys.post('/passkey/auth-options', async (c) => {
  const body = c.get('validatedBody') as { email?: string } | undefined;
  const webauthn = new WebAuthnService(c.env.DB, c.env.DOMAIN);
  const options = await webauthn.generateAuthenticationOptions(body?.email);
  return c.json({ status: 'success', data: options });
});

passkeys.post('/passkey/authenticate', async (c) => {
  const body = c.get('validatedBody') as any;
  if (!body?.id || !body?.rawId || !body?.response) {
    return c.json({ status: 'error', error: { message: 'Invalid credential data' } }, 400);
  }

  const webauthn = new WebAuthnService(c.env.DB, c.env.DOMAIN);
  try {
    const userId = await webauthn.verifyAuthentication(body);

    // Generate tokens
    const pair = await generateTokenPair(userId, c.env.JWT_SECRET);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await storeRefreshToken(c.env.DB, userId, pair.refreshToken, expiresAt);

    // Create session
    const ip = c.req.header('cf-connecting-ip') ?? c.req.header('x-forwarded-for') ?? 'unknown';
    const ua = c.req.header('user-agent') ?? '';
    const sessions = new SessionService(c.env.DB);
    await sessions.create(userId, pair.accessToken, { deviceName: parseDeviceName(ua), ip, userAgent: ua });

    return c.json({ status: 'success', data: pair });
  } catch (e: any) {
    return c.json({ status: 'error', error: { message: e.message || 'Authentication failed' } }, 401);
  }
});

// --- Session Management (requires auth) ---

passkeys.get('/sessions', async (c) => {
  const userId = c.get('userId');
  const token = (c.req.header('Authorization') || '').slice(7);
  const sessions = new SessionService(c.env.DB);
  const list = await sessions.list(userId, token);
  return c.json({ status: 'success', data: list });
});

passkeys.delete('/sessions/:id', async (c) => {
  const userId = c.get('userId');
  const sessions = new SessionService(c.env.DB);
  await sessions.revoke(userId, c.req.param('id'));
  return c.json({ status: 'success' });
});

passkeys.delete('/sessions', async (c) => {
  const userId = c.get('userId');
  const token = (c.req.header('Authorization') || '').slice(7);
  const sessions = new SessionService(c.env.DB);
  await sessions.revokeAll(userId, token); // Keep current session
  return c.json({ status: 'success' });
});

function parseDeviceName(ua: string): string {
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/Android/i.test(ua)) return 'Android';
  if (/Mac/i.test(ua)) return 'Mac';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Linux/i.test(ua)) return 'Linux';
  return 'Unknown Device';
}

// --- Forwarding Addresses CRUD ---

passkeys.get('/forwarding-addresses', async (c) => {
  const userId = c.get('userId');
  const rows = await c.env.DB.prepare('SELECT id, email, created_at FROM forwarding_addresses WHERE user_id = ? ORDER BY created_at').bind(userId).all<any>();
  return c.json({ status: 'success', data: rows.results || [] });
});

passkeys.post('/forwarding-addresses', async (c) => {
  const userId = c.get('userId');
  const body = c.get('validatedBody') as { email?: string } | undefined;
  if (!body?.email) return c.json({ status: 'error', error: { message: 'Email required' } }, 400);
  const email = body.email.trim().toLowerCase();
  const id = crypto.randomUUID().replace(/-/g, '');
  await c.env.DB.prepare('INSERT INTO forwarding_addresses (id, user_id, email) VALUES (?, ?, ?)').bind(id, userId, email).run();
  return c.json({ status: 'success', data: { id, email } });
});

passkeys.delete('/forwarding-addresses/:id', async (c) => {
  const userId = c.get('userId');
  await c.env.DB.prepare('DELETE FROM forwarding_addresses WHERE id = ? AND user_id = ?').bind(c.req.param('id'), userId).run();
  return c.json({ status: 'success' });
});

export { passkeys };
