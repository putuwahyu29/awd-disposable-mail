import { Hono } from 'hono';
import { authMiddleware } from './auth/middleware';
import { inputValidation } from './middleware/validation';
import { onApiError } from './api/middleware/response';
import { auth } from './api/routes/auth';
import { aliases } from './api/routes/aliases';
import { messages } from './api/routes/messages';
import { webhooks } from './api/routes/webhooks';
import { push } from './api/routes/push';
import { passkeys } from './api/routes/passkeys';
import { backups } from './api/routes/backups';
import { MailService } from './mail/service';
import { AliasService } from './alias/service';
import { WebhookService } from './webhook/service';
import { AuditService } from './audit/service';
import { PushService } from './push/service';
import type { Env } from './types/env';

const app = new Hono<{ Bindings: Env }>();

// Global error handler
app.onError(onApiError);

// Global middleware
app.use('/api/*', inputValidation());
app.use('/api/*', async (c, next) => {
  return authMiddleware(c.env.JWT_SECRET)(c, next);
});

// Health check
app.get('/health', (c) => c.json({ status: 'ok' }));

// API routes
app.route('/api/v1/auth', auth);
app.route('/api/v1/aliases', aliases);
app.route('/api/v1/aliases', messages);
app.route('/api/v1/webhooks', webhooks);
app.route('/api/v1/push', push);
app.route('/api/v1', passkeys);
app.route('/api/v1/backups', backups);

export default {
  fetch: app.fetch,

  async email(message: ForwardableEmailMessage, env: Env, ctx: ExecutionContext): Promise<void> {
    const recipient = message.to;
    const db = env.DB;

    // Find alias by recipient address
    const alias = await new AliasService(env, '').findByAddress(recipient);

    if (!alias) {
      message.setReject('Address not found or inactive');
      return;
    }
    if (alias.status !== 'active') {
      await AliasService.incrementBlocked(db, alias.id);
      message.setReject('Address not found or inactive');
      return;
    }

    // Check disposable email count limit (100 per disposable)
    if (alias.type === 'disposable') {
      const countResult = await db
        .prepare('SELECT COUNT(*) as count FROM emails WHERE alias_id = ?')
        .bind(alias.id).first<{ count: number }>();
      if (countResult && countResult.count >= 100) {
        await AliasService.incrementBlocked(db, alias.id);
        message.setReject('Disposable address email limit reached');
        return;
      }
    }

    // Parse email using postal-mime
    const rawEmail = await new Response(message.raw).arrayBuffer();
    const PostalMime = (await import('postal-mime')).default;
    const parsed = await new PostalMime().parse(rawEmail);

    const mailService = new MailService(db, env.STORAGE, env.ENCRYPTION_KEY);
    const attachments = (parsed.attachments || []).map((a) => ({
      filename: a.filename || 'unnamed',
      mimeType: a.mimeType || 'application/octet-stream',
      content: a.content instanceof ArrayBuffer ? a.content : new TextEncoder().encode(String(a.content)).buffer as ArrayBuffer,
    }));

    const metadata = await mailService.processIncoming(
      alias.id,
      parsed.from?.address || message.from,
      recipient,
      parsed.subject || '',
      parsed.text || null,
      parsed.html || null,
      attachments,
      rawEmail.byteLength,
      parsed.messageId
    );
    let relayedFromForwarding = false;

    // If a forwarded mailbox replies to the alias, relay that reply back to original sender.
    if (alias.forwardingAddress && parsed.inReplyTo && (parsed.from?.address || '').toLowerCase() === alias.forwardingAddress.toLowerCase()) {
      const candidates = [parsed.inReplyTo.trim(), parsed.inReplyTo.trim().replace(/^<|>$/g, '')]
        .map((id) => id.trim())
        .filter(Boolean);
      const placeholders = candidates.map(() => '?').join(', ');
      const original = candidates.length
        ? await db
            .prepare(
              `SELECT from_address, message_id FROM emails
               WHERE alias_id = ?
               AND message_id IN (${placeholders})
               ORDER BY received_at DESC
               LIMIT 1`
            )
            .bind(alias.id, ...candidates)
            .first<{ from_address: string; message_id: string | null }>()
        : null;

      if (original?.from_address) {
        // Use message.forward() to relay reply back - avoids "destination not verified" error
        const replyHeaders = new Headers();
        replyHeaders.set('X-Forwarded-By', 'Awd Mail <https://awdmail.app>');
        replyHeaders.set('X-AWD-Reply-Relay', 'true');
        try {
          await message.forward(original.from_address, replyHeaders);
        } catch {
          await message.forward(original.from_address);
        }
        await AliasService.incrementReplied(db, alias.id);
        relayedFromForwarding = true;
      }
    }

    // Notify webhooks
    const userId = await db.prepare('SELECT user_id FROM aliases WHERE id = ?').bind(alias.id).first<{ user_id: string }>();
    if (userId) {
      const webhookService = new WebhookService(db);
      ctx.waitUntil(
        webhookService.notify(userId.user_id, {
          event: 'email.received',
          data: {
            from: metadata.from,
            subject: metadata.subject.substring(0, 200),
            receivedAt: metadata.receivedAt,
            alias: recipient,
          },
        })
      );

      const pushService = new PushService(env);
      ctx.waitUntil(
        pushService.sendToUser(userId.user_id, {
          title: 'Email baru di Awd Mail',
          body: `${metadata.from}: ${metadata.subject || '(no subject)'}`.substring(0, 160),
          url: `/#/inbox/${alias.id}`,
        })
      );
    }

    // Forward if forwarding address is set and enabled
    if (alias.forwardingAddress && !relayedFromForwarding) {
      const headers = new Headers();
      headers.set('X-Forwarded-By', 'Awd Mail <https://awdmail.app>');
      headers.set('X-AWD-Alias', recipient);
      headers.set('X-Original-To', recipient);
      headers.set('Reply-To', recipient);
      try {
        await message.forward(alias.forwardingAddress, headers);
      } catch {
        // Fallback without custom headers if provider rejects non-standard overrides.
        await message.forward(alias.forwardingAddress);
      }
      await AliasService.incrementForwarded(db, alias.id);
    }
  },

  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    const db = env.DB;

    // Expire disposable addresses
    await AliasService.expireDisposables(db);

    // Cleanup emails for expired disposables (expired + 24h)
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const expiredAliases = await db
      .prepare("SELECT id FROM aliases WHERE type = 'disposable' AND status = 'expired' AND updated_at < ?")
      .bind(cutoff).all<{ id: string }>();

    const mailService = new MailService(db, env.STORAGE, env.ENCRYPTION_KEY);
    for (const alias of expiredAliases.results || []) {
      const emails = await db.prepare('SELECT id FROM emails WHERE alias_id = ?').bind(alias.id).all<{ id: string }>();
      for (const email of emails.results || []) {
        await mailService.deleteMessage(email.id);
      }
    }

    // Cleanup audit logs > 90 days
    const auditService = new AuditService(db);
    await auditService.cleanup();

    // Cleanup expired rate limit entries
    const windowCutoff = Math.floor((Date.now() - 60 * 60 * 1000) / 1000);
    await db.prepare('DELETE FROM rate_limits WHERE window_start < ?').bind(windowCutoff).run();

    // Cleanup sessions inactive > 24h
    const sessionCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    await db.prepare("DELETE FROM sessions WHERE last_active < ? OR revoked_at IS NOT NULL").bind(sessionCutoff).run();
  },
};
