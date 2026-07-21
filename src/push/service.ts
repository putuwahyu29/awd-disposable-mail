import { buildPushHTTPRequest } from '@pushforge/builder';
import type { Env } from '../types/env';

export interface BrowserPushSubscription {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
}

export class PushService {
  constructor(private env: Env) {}

  async saveSubscription(userId: string, subscription: BrowserPushSubscription, userAgent?: string | null): Promise<void> {
    const now = new Date().toISOString();
    await this.env.DB
      .prepare(
        `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, user_agent, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(endpoint) DO UPDATE SET
           user_id = excluded.user_id,
           p256dh = excluded.p256dh,
           auth = excluded.auth,
           user_agent = excluded.user_agent,
           updated_at = excluded.updated_at`
      )
      .bind(
        crypto.randomUUID().replace(/-/g, ''),
        userId,
        subscription.endpoint,
        subscription.keys.p256dh,
        subscription.keys.auth,
        userAgent ?? null,
        now,
        now
      )
      .run();
  }

  async deleteSubscription(userId: string, endpoint: string): Promise<void> {
    await this.env.DB
      .prepare('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?')
      .bind(userId, endpoint)
      .run();
  }

  async sendToUser(userId: string, payload: PushPayload): Promise<void> {
    if (!this.env.VAPID_PRIVATE_JWK || !this.env.VAPID_PUBLIC_KEY || !this.env.VAPID_SUBJECT) {
      return;
    }

    const rows = await this.env.DB
      .prepare('SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?')
      .bind(userId)
      .all<{ endpoint: string; p256dh: string; auth: string }>();

    await Promise.all((rows.results || []).map((row) => this.send(row, payload)));
  }

  private async send(row: { endpoint: string; p256dh: string; auth: string }, payload: PushPayload): Promise<void> {
    const subscription = {
      endpoint: row.endpoint,
      keys: {
        p256dh: row.p256dh,
        auth: row.auth,
      },
    };

    try {
      const request = await buildPushHTTPRequest({
        privateJWK: this.env.VAPID_PRIVATE_JWK,
        subscription,
        message: {
          payload: {
            title: payload.title,
            body: payload.body,
            icon: '/icon-192.png',
            badge: '/icon-192.png',
            url: payload.url || '/',
          },
          adminContact: this.env.VAPID_SUBJECT,
          options: {
            ttl: 3600,
            urgency: 'normal',
            topic: 'awd-mail',
          },
        },
      });

      const response = await fetch(request.endpoint, {
        method: 'POST',
        headers: request.headers,
        body: request.body,
      });

      if (response.status === 404 || response.status === 410) {
        await this.env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(row.endpoint).run();
      }
    } catch {
      // Push delivery is best-effort; failed push must not block email ingestion.
    }
  }
}
