/**
 * Session service - tracks active login sessions per device.
 */
import { hashToken } from './token';

export interface Session {
  id: string;
  deviceName: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  lastActive: string;
  createdAt: string;
  current?: boolean;
}

export class SessionService {
  constructor(private db: D1Database) {}

  /** Create a session record when user logs in */
  async create(userId: string, tokenRaw: string, info: { deviceName?: string; ip?: string; userAgent?: string }): Promise<string> {
    const id = crypto.randomUUID().replace(/-/g, '');
    const tokenHash = await hashToken(tokenRaw);
    const now = new Date().toISOString();
    await this.db.prepare(
      `INSERT INTO sessions (id, user_id, token_hash, device_name, ip_address, user_agent, last_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(id, userId, tokenHash, info.deviceName || null, info.ip || null, info.userAgent || null, now, now).run();
    return id;
  }

  /** Update last_active for a session by token */
  async touch(tokenRaw: string): Promise<void> {
    const tokenHash = await hashToken(tokenRaw);
    await this.db.prepare(
      'UPDATE sessions SET last_active = ? WHERE token_hash = ? AND revoked_at IS NULL'
    ).bind(new Date().toISOString(), tokenHash).run();
  }

  /** List active sessions for a user */
  async list(userId: string, currentToken?: string): Promise<Session[]> {
    const rows = await this.db.prepare(
      'SELECT id, token_hash, device_name, ip_address, user_agent, last_active, created_at FROM sessions WHERE user_id = ? AND revoked_at IS NULL ORDER BY last_active DESC'
    ).bind(userId).all<any>();

    let currentHash: string | null = null;
    if (currentToken) currentHash = await hashToken(currentToken);

    return (rows.results || []).map((r: any) => ({
      id: r.id,
      deviceName: r.device_name,
      ipAddress: r.ip_address,
      userAgent: r.user_agent,
      lastActive: r.last_active,
      createdAt: r.created_at,
      current: currentHash ? r.token_hash === currentHash : false,
    }));
  }

  /** Revoke a single session */
  async revoke(userId: string, sessionId: string): Promise<void> {
    await this.db.prepare(
      'UPDATE sessions SET revoked_at = ? WHERE id = ? AND user_id = ?'
    ).bind(new Date().toISOString(), sessionId, userId).run();
  }

  /** Revoke all sessions for a user (optionally except current) */
  async revokeAll(userId: string, exceptToken?: string): Promise<void> {
    if (exceptToken) {
      const hash = await hashToken(exceptToken);
      await this.db.prepare(
        'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND token_hash != ?'
      ).bind(new Date().toISOString(), userId, hash).run();
    } else {
      await this.db.prepare(
        'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL'
      ).bind(new Date().toISOString(), userId).run();
    }
  }

  /** Check if a token's session is still valid (not revoked) */
  async isValid(tokenRaw: string): Promise<boolean> {
    const tokenHash = await hashToken(tokenRaw);
    const row = await this.db.prepare(
      'SELECT id FROM sessions WHERE token_hash = ? AND revoked_at IS NULL'
    ).bind(tokenHash).first();
    return row !== null;
  }
}
