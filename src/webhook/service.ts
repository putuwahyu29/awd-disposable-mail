import type { WebhookConfig, WebhookPayload } from './types';

const MAX_WEBHOOKS = 5;
const MAX_RETRIES = 3;
const BACKOFF_BASE = 10; // seconds

export class WebhookService {
  constructor(private db: D1Database) {}

  async register(userId: string, url: string): Promise<WebhookConfig> {
    if (!url.startsWith('https://')) {
      throw new Error('Webhook URL must use HTTPS');
    }

    const count = await this.db
      .prepare('SELECT COUNT(*) as count FROM webhooks WHERE user_id = ?')
      .bind(userId).first<{ count: number }>();

    if (count && count.count >= MAX_WEBHOOKS) {
      throw new Error(`Maximum of ${MAX_WEBHOOKS} webhooks allowed`);
    }

    const id = crypto.randomUUID().replace(/-/g, '');
    const now = new Date().toISOString();

    await this.db
      .prepare('INSERT INTO webhooks (id, user_id, url, created_at) VALUES (?, ?, ?, ?)')
      .bind(id, userId, url, now).run();

    return { id, url, createdAt: now, lastTriggeredAt: null, failureCount: 0 };
  }

  async list(userId: string): Promise<WebhookConfig[]> {
    const results = await this.db
      .prepare('SELECT * FROM webhooks WHERE user_id = ? ORDER BY created_at DESC')
      .bind(userId).all<WebhookRow>();

    return (results.results || []).map((r) => ({
      id: r.id, url: r.url, createdAt: r.created_at,
      lastTriggeredAt: r.last_triggered_at, failureCount: r.failure_count,
    }));
  }

  async delete(userId: string, webhookId: string): Promise<void> {
    await this.db
      .prepare('DELETE FROM webhooks WHERE id = ? AND user_id = ?')
      .bind(webhookId, userId).run();
  }

  /**
   * Notify all webhooks for a user about a new email.
   * Retries with exponential backoff: 10s, 20s, 40s.
   */
  async notify(userId: string, payload: WebhookPayload): Promise<void> {
    const webhooks = await this.list(userId);
    const body = JSON.stringify(payload);

    for (const webhook of webhooks) {
      let success = false;
      for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
        try {
          const res = await fetch(webhook.url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body,
          });
          if (res.ok) {
            success = true;
            await this.db
              .prepare('UPDATE webhooks SET last_triggered_at = ?, failure_count = 0 WHERE id = ?')
              .bind(new Date().toISOString(), webhook.id).run();
            break;
          }
        } catch { /* retry */ }

        if (attempt < MAX_RETRIES - 1) {
          await new Promise((r) => setTimeout(r, BACKOFF_BASE * Math.pow(2, attempt) * 1000));
        }
      }

      if (!success) {
        await this.db
          .prepare('UPDATE webhooks SET failure_count = failure_count + 1 WHERE id = ?')
          .bind(webhook.id).run();
      }
    }
  }
}

interface WebhookRow {
  id: string; user_id: string; url: string;
  created_at: string; last_triggered_at: string | null; failure_count: number;
}
