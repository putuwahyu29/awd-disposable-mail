export interface AuditEntry {
  userId: string | null;
  operation: string;
  ipAddress: string | null;
  result: 'success' | 'failure';
  details?: string;
}

export class AuditService {
  constructor(private db: D1Database) {}

  async log(entry: AuditEntry): Promise<void> {
    const id = crypto.randomUUID().replace(/-/g, '');
    await this.db
      .prepare('INSERT INTO audit_logs (id, user_id, operation, ip_address, result, details) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(id, entry.userId, entry.operation, entry.ipAddress, entry.result, entry.details ?? null)
      .run();
  }

  /**
   * Clean up audit logs older than 90 days.
   */
  async cleanup(): Promise<number> {
    const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
    const result = await this.db
      .prepare('DELETE FROM audit_logs WHERE created_at < ?')
      .bind(cutoff).run();
    return result.meta?.changes ?? 0;
  }
}
