/**
 * Backup/Restore service for D1 database.
 * Exports all tables as SQL INSERT statements and stores in R2.
 * Restore imports SQL dump back into D1.
 */

const BACKUP_PREFIX = 'backups/';
const TABLES = ['users', 'aliases', 'emails', 'attachments', 'refresh_tokens', 'webhooks', 'audit_logs', 'webauthn_credentials', 'sessions', 'migrations'];

export interface BackupMeta {
  key: string;
  name: string;
  size: number;
  createdAt: string;
}

export class BackupService {
  constructor(private db: D1Database, private storage: R2Bucket) {}

  /** Create a full database backup as SQL dump stored in R2 */
  async create(label?: string): Promise<BackupMeta> {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const name = label ? `${label}_${timestamp}` : `backup_${timestamp}`;
    const key = `${BACKUP_PREFIX}${name}.sql`;

    const lines: string[] = [
      `-- Awd Mail Database Backup`,
      `-- Created: ${new Date().toISOString()}`,
      `-- Tables: ${TABLES.join(', ')}`,
      '',
      'PRAGMA foreign_keys = OFF;',
      '',
    ];

    for (const table of TABLES) {
      try {
        const rows = await this.db.prepare(`SELECT * FROM ${table}`).all();
        if (!rows.results?.length) continue;

        lines.push(`-- Table: ${table}`);
        lines.push(`DELETE FROM ${table};`);

        for (const row of rows.results) {
          const cols = Object.keys(row);
          const vals = cols.map(c => this.escapeValue((row as any)[c]));
          lines.push(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${vals.join(', ')});`);
        }
        lines.push('');
      } catch {
        // Table might not exist yet, skip
      }
    }

    lines.push('PRAGMA foreign_keys = ON;');

    const sql = lines.join('\n');
    await this.storage.put(key, sql, { customMetadata: { createdAt: new Date().toISOString(), label: label || '' } });

    return { key, name, size: sql.length, createdAt: new Date().toISOString() };
  }

  /** List all backups from R2 */
  async list(): Promise<BackupMeta[]> {
    const listed = await this.storage.list({ prefix: BACKUP_PREFIX });
    return listed.objects.map(obj => ({
      key: obj.key,
      name: obj.key.replace(BACKUP_PREFIX, '').replace('.sql', ''),
      size: obj.size,
      createdAt: obj.uploaded.toISOString(),
    }));
  }

  /** Get backup content for download */
  async get(key: string): Promise<string | null> {
    const obj = await this.storage.get(key);
    if (!obj) return null;
    return obj.text();
  }

  /** Restore database from a backup key in R2 */
  async restore(key: string): Promise<{ tablesRestored: number; statementsRun: number }> {
    const sql = await this.get(key);
    if (!sql) throw new Error('Backup not found');
    return this.restoreFromSql(sql);
  }

  /** Restore database from raw SQL content */
  async restoreFromSql(sql: string): Promise<{ tablesRestored: number; statementsRun: number }> {
    const statements = sql
      .split('\n')
      .map(l => l.trim())
      .filter(l => l && !l.startsWith('--'));

    let statementsRun = 0;
    const tablesRestored = new Set<string>();

    for (const stmt of statements) {
      if (stmt.startsWith('PRAGMA')) continue;
      try {
        await this.db.prepare(stmt).run();
        statementsRun++;
        const match = stmt.match(/^(?:INSERT INTO|DELETE FROM)\s+(\w+)/i);
        if (match) tablesRestored.add(match[1]);
      } catch {
        // Skip statements that fail
      }
    }

    return { tablesRestored: tablesRestored.size, statementsRun };
  }

  /** Delete a backup from R2 */
  async delete(key: string): Promise<void> {
    await this.storage.delete(key);
  }

  private escapeValue(val: unknown): string {
    if (val === null || val === undefined) return 'NULL';
    if (typeof val === 'number') return String(val);
    return `'${String(val).replace(/'/g, "''")}'`;
  }
}
