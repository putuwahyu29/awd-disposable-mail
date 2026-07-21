import { describe, it, expect, beforeEach } from 'vitest';
import { env } from 'cloudflare:test';
import { MailService } from '../../src/mail/service';
import { AliasService } from '../../src/alias/service';
import { WebhookService } from '../../src/webhook/service';
import { AuditService } from '../../src/audit/service';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')), last_login_at TEXT, last_login_ip TEXT);
CREATE TABLE IF NOT EXISTS aliases (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, prefix TEXT NOT NULL, domain TEXT NOT NULL, type TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', forwarding_address TEXT, handled_count INTEGER NOT NULL DEFAULT 0, forwarded_count INTEGER NOT NULL DEFAULT 0, replied_count INTEGER NOT NULL DEFAULT 0, blocked_count INTEGER NOT NULL DEFAULT 0, expires_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(prefix, domain));
CREATE TABLE IF NOT EXISTS emails (id TEXT PRIMARY KEY, alias_id TEXT NOT NULL, message_id TEXT, from_address TEXT NOT NULL, to_address TEXT NOT NULL, subject TEXT, received_at TEXT NOT NULL DEFAULT (datetime('now')), size INTEGER NOT NULL DEFAULT 0, has_attachments INTEGER NOT NULL DEFAULT 0, attachment_count INTEGER NOT NULL DEFAULT 0, is_suspicious INTEGER NOT NULL DEFAULT 0, suspicious_reason TEXT, is_read INTEGER NOT NULL DEFAULT 0, r2_key TEXT NOT NULL, direction TEXT NOT NULL DEFAULT 'inbound');
CREATE TABLE IF NOT EXISTS attachments (id TEXT PRIMARY KEY, email_id TEXT NOT NULL, filename TEXT NOT NULL, mime_type TEXT NOT NULL, size INTEGER NOT NULL, r2_key TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS webhooks (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, url TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')), last_triggered_at TEXT, failure_count INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS audit_logs (id TEXT PRIMARY KEY, user_id TEXT, operation TEXT NOT NULL, ip_address TEXT, result TEXT NOT NULL, details TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS rate_limits (key TEXT NOT NULL, window_start INTEGER NOT NULL, count INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (key, window_start));
`;

async function setupDb(db: D1Database) {
  await db.exec(SCHEMA);
}

describe('Integration: Email Flow', () => {
  beforeEach(async () => {
    await setupDb(env.DB);
    await env.DB.exec("DELETE FROM emails; DELETE FROM aliases; DELETE FROM webhooks; DELETE FROM audit_logs;");
  });

  it('processes incoming email: store metadata and body', async () => {
    // Create an alias first
    await env.DB.exec("INSERT INTO aliases (id, user_id, prefix, domain, type, status) VALUES ('alias-1', 'user-1', 'test', 'example.com', 'permanent', 'active')");

    const mailService = new MailService(env.DB, env.STORAGE, 'test-encryption-key-32chars!!');
    const metadata = await mailService.processIncoming(
      'alias-1', 'sender@external.com', 'test@example.com',
      'Hello World', 'Plain text body', '<p>HTML body</p>',
      [], 1024, 'msg-id-123'
    );

    expect(metadata.id).toBeDefined();
    expect(metadata.from).toBe('sender@external.com');
    expect(metadata.subject).toBe('Hello World');
    expect(metadata.size).toBe(1024);

    // Verify stored in D1
    const stored = await env.DB.prepare('SELECT * FROM emails WHERE id = ?').bind(metadata.id).first();
    expect(stored).not.toBeNull();
  });

  it('retrieves and decrypts stored email', async () => {
    await env.DB.exec("INSERT INTO aliases (id, user_id, prefix, domain, type, status) VALUES ('alias-2', 'user-1', 'inbox', 'example.com', 'permanent', 'active')");

    const mailService = new MailService(env.DB, env.STORAGE, 'test-encryption-key-32chars!!');
    const metadata = await mailService.processIncoming(
      'alias-2', 'bob@test.com', 'inbox@example.com',
      'Test Subject', 'Hello from Bob', null,
      [], 512
    );

    const result = await mailService.getMessage(metadata.id);
    expect(result).not.toBeNull();
    expect(result!.body.text).toBe('Hello from Bob');
    expect(result!.metadata.isRead).toBe(true);
  });

  it('deletes email from D1 and R2', async () => {
    await env.DB.exec("INSERT INTO aliases (id, user_id, prefix, domain, type, status) VALUES ('alias-3', 'user-1', 'del', 'example.com', 'permanent', 'active')");

    const mailService = new MailService(env.DB, env.STORAGE, 'test-encryption-key-32chars!!');
    const metadata = await mailService.processIncoming(
      'alias-3', 'x@y.com', 'del@example.com', 'Delete me', 'body', null, [], 100
    );

    await mailService.deleteMessage(metadata.id);

    const row = await env.DB.prepare('SELECT * FROM emails WHERE id = ?').bind(metadata.id).first();
    expect(row).toBeNull();
  });
});

describe('Integration: Webhook Delivery', () => {
  beforeEach(async () => {
    await setupDb(env.DB);
    await env.DB.exec("DELETE FROM webhooks;");
  });

  it('registers webhook with HTTPS URL', async () => {
    const service = new WebhookService(env.DB);
    const webhook = await service.register('user-1', 'https://hooks.example.com/notify');

    expect(webhook.id).toBeDefined();
    expect(webhook.url).toBe('https://hooks.example.com/notify');

    const list = await service.list('user-1');
    expect(list).toHaveLength(1);
  });

  it('rejects non-HTTPS webhook URL', async () => {
    const service = new WebhookService(env.DB);
    await expect(service.register('user-1', 'http://insecure.com/hook')).rejects.toThrow('HTTPS');
  });

  it('enforces max 5 webhooks per user', async () => {
    const service = new WebhookService(env.DB);
    for (let i = 0; i < 5; i++) {
      await service.register('user-1', `https://hook${i}.example.com/`);
    }
    await expect(service.register('user-1', 'https://hook6.example.com/')).rejects.toThrow('Maximum');
  });
});

describe('Integration: Audit Logging', () => {
  beforeEach(async () => {
    await setupDb(env.DB);
    await env.DB.exec("DELETE FROM audit_logs;");
  });

  it('logs audit entry with all fields', async () => {
    const service = new AuditService(env.DB);
    await service.log({ userId: 'user-1', operation: 'login', ipAddress: '1.2.3.4', result: 'success', details: 'test' });

    const row = await env.DB.prepare('SELECT * FROM audit_logs LIMIT 1').first<{ user_id: string; operation: string; result: string }>();
    expect(row).not.toBeNull();
    expect(row!.user_id).toBe('user-1');
    expect(row!.operation).toBe('login');
    expect(row!.result).toBe('success');
  });
});
