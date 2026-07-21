import { Hono } from 'hono';
import { createAuthService } from '../../auth/service';
import { RateLimiterService } from '../../ratelimit/service';
import { AuditService } from '../../audit/service';
import { SessionService } from '../../auth/session';
import type { Env } from '../../types/env';

const auth = new Hono<{ Bindings: Env; Variables: { userId: string; validatedBody: unknown } }>();

auth.post('/login', async (c) => {
  const body = c.get('validatedBody') as { email?: string; password?: string; turnstileToken?: string } | undefined;
  if (!body?.email || !body?.password) {
    return c.json({ status: 'error', error: { code: 'VALIDATION_ERROR', message: 'Email and password required' } }, 400);
  }

  // Verify Turnstile captcha
  if (c.env.TURNSTILE_SECRET_KEY && body.turnstileToken) {
    const formData = new FormData();
    formData.append('secret', c.env.TURNSTILE_SECRET_KEY);
    formData.append('response', body.turnstileToken);
    formData.append('remoteip', c.req.header('cf-connecting-ip') ?? '');
    const turnstileRes = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: formData });
    const turnstileData = await turnstileRes.json<{ success: boolean }>();
    if (!turnstileData.success) {
      return c.json({ status: 'error', error: { code: 'CAPTCHA_FAILED', message: 'Captcha verification failed' } }, 403);
    }
  }

  const ip = c.req.header('cf-connecting-ip') ?? c.req.header('x-forwarded-for') ?? 'unknown';
  const ua = c.req.header('user-agent') ?? '';
  const rateLimiter = new RateLimiterService(c.env.DB);
  const rateCheck = await rateLimiter.checkLoginRate(ip);
  if (!rateCheck.allowed) {
    return c.json({ status: 'error', error: { code: 'RATE_LIMITED', message: 'Too many login attempts' } }, 429, { 'Retry-After': String(rateCheck.retryAfter ?? 900) });
  }

  const audit = new AuditService(c.env.DB);
  try {
    const authService = createAuthService(c.env.DB, c.env.JWT_SECRET);
    const email = body.email.trim().toLowerCase();
    const tokens = await authService.login(email, body.password, ip);
    await audit.log({ userId: null, operation: 'login', ipAddress: ip, result: 'success' });

    // Create session
    const sessions = new SessionService(c.env.DB);
    const deviceName = parseUA(ua);
    const uid = await getUserId(c.env.DB, email);
    if (uid) await sessions.create(uid, tokens.accessToken, { deviceName, ip, userAgent: ua });

    return c.json({ status: 'success', data: tokens });
  } catch {
    await audit.log({ userId: null, operation: 'login', ipAddress: ip, result: 'failure', details: `email: ${body.email.trim().toLowerCase()}` });
    return c.json({ status: 'error', error: { code: 'UNAUTHORIZED', message: 'Invalid credentials' } }, 401);
  }
});

auth.post('/refresh', async (c) => {
  const body = c.get('validatedBody') as { refreshToken?: string } | undefined;
  if (!body?.refreshToken) {
    return c.json({ status: 'error', error: { code: 'VALIDATION_ERROR', message: 'Refresh token required' } }, 400);
  }

  try {
    const authService = createAuthService(c.env.DB, c.env.JWT_SECRET);
    const tokens = await authService.refresh(body.refreshToken);
    return c.json({ status: 'success', data: tokens });
  } catch {
    return c.json({ status: 'error', error: { code: 'UNAUTHORIZED', message: 'Invalid or expired refresh token' } }, 401);
  }
});

auth.get('/me', async (c) => {
  const userId = c.get('userId');
  const user = await c.env.DB.prepare('SELECT email FROM users WHERE id = ?').bind(userId).first<{ email: string }>();
  if (!user) return c.json({ status: 'error', error: { message: 'Not found' } }, 404);
  return c.json({ status: 'success', data: { email: user.email } });
});

function parseUA(ua: string): string {
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/Android/i.test(ua)) return 'Android';
  if (/Mac/i.test(ua)) return 'Mac';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Linux/i.test(ua)) return 'Linux';
  return 'Unknown Device';
}

async function getUserId(db: D1Database, email: string): Promise<string | null> {
  const row = await db.prepare('SELECT id FROM users WHERE email = ?').bind(email).first<{ id: string }>();
  return row?.id ?? null;
}

export { auth };
