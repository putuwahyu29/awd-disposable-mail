/**
 * Database Migration Runner
 *
 * Reads the migrations table to determine which migrations have been applied,
 * executes only unapplied migrations in order, and records each successful
 * migration in the migrations table.
 */

export interface Migration {
  id: number;
  name: string;
  sql: string;
}

export interface MigrationResult {
  applied: number;
  migrations: string[];
}

/**
 * All registered migrations. Each migration's SQL should be idempotent
 * (using CREATE TABLE IF NOT EXISTS, CREATE INDEX IF NOT EXISTS, etc.)
 */
const MIGRATIONS: Migration[] = [
  {
    id: 1,
    name: '001_initial_schema',
    sql: `
-- Migration 001: Initial schema

CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_login_at TEXT,
    last_login_ip TEXT
);

CREATE TABLE IF NOT EXISTS aliases (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    prefix TEXT NOT NULL,
    domain TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('permanent', 'disposable')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'expired')),
    forwarding_address TEXT,
    expires_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(prefix, domain)
);

CREATE TABLE IF NOT EXISTS emails (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    alias_id TEXT NOT NULL REFERENCES aliases(id) ON DELETE CASCADE,
    message_id TEXT,
    from_address TEXT NOT NULL,
    to_address TEXT NOT NULL,
    subject TEXT,
    received_at TEXT NOT NULL DEFAULT (datetime('now')),
    size INTEGER NOT NULL DEFAULT 0,
    has_attachments INTEGER NOT NULL DEFAULT 0,
    attachment_count INTEGER NOT NULL DEFAULT 0,
    is_suspicious INTEGER NOT NULL DEFAULT 0,
    suspicious_reason TEXT,
    is_read INTEGER NOT NULL DEFAULT 0,
    r2_key TEXT NOT NULL,
    direction TEXT NOT NULL DEFAULT 'inbound' CHECK (direction IN ('inbound', 'outbound'))
);

CREATE TABLE IF NOT EXISTS attachments (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    email_id TEXT NOT NULL REFERENCES emails(id) ON DELETE CASCADE,
    filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size INTEGER NOT NULL,
    r2_key TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    revoked_at TEXT
);

CREATE TABLE IF NOT EXISTS webhooks (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    url TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_triggered_at TEXT,
    failure_count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    user_id TEXT,
    operation TEXT NOT NULL,
    ip_address TEXT,
    result TEXT NOT NULL CHECK (result IN ('success', 'failure')),
    details TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS rate_limits (
    key TEXT NOT NULL,
    window_start INTEGER NOT NULL,
    count INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (key, window_start)
);

CREATE INDEX IF NOT EXISTS idx_aliases_user_id ON aliases(user_id);
CREATE INDEX IF NOT EXISTS idx_aliases_status ON aliases(status);
CREATE INDEX IF NOT EXISTS idx_aliases_prefix_domain ON aliases(prefix, domain);
CREATE INDEX IF NOT EXISTS idx_aliases_expires_at ON aliases(expires_at) WHERE expires_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_emails_alias_id ON emails(alias_id);
CREATE INDEX IF NOT EXISTS idx_emails_received_at ON emails(received_at);
CREATE INDEX IF NOT EXISTS idx_emails_direction ON emails(direction);
CREATE INDEX IF NOT EXISTS idx_attachments_email_id ON attachments(email_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id ON refresh_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expires ON refresh_tokens(expires_at);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_rate_limits_key ON rate_limits(key);
`,
  },
  {
    id: 2,
    name: '002_push_subscriptions',
    sql: `
-- Migration 002: Web Push subscriptions

CREATE TABLE IF NOT EXISTS push_subscriptions (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    user_agent TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_id ON push_subscriptions(user_id);
`,
  },
  {
    id: 3,
    name: '003_alias_stats',
    sql: `
-- Migration 003: Per-alias delivery/reply stats

ALTER TABLE aliases ADD COLUMN handled_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE aliases ADD COLUMN forwarded_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE aliases ADD COLUMN replied_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE aliases ADD COLUMN blocked_count INTEGER NOT NULL DEFAULT 0;
`,
  },
];

/**
 * Ensures the migrations table exists. This is the bootstrap step
 * that must run before checking applied migrations.
 */
async function ensureMigrationsTable(db: D1Database): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS migrations (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

/**
 * Returns the set of migration IDs that have already been applied.
 */
async function getAppliedMigrations(db: D1Database): Promise<Set<number>> {
  const result = await db.prepare('SELECT id FROM migrations ORDER BY id').all<{ id: number }>();
  return new Set(result.results.map((row) => row.id));
}

/**
 * Splits a SQL string into individual statements for execution.
 * Filters out empty statements and comments-only lines.
 */
function splitStatements(sql: string): string[] {
  return sql
    .split(';')
    .map((stmt) => stmt.trim())
    .filter((stmt) => {
      if (!stmt) return false;
      // Filter out comment-only statements
      const lines = stmt.split('\n').filter((line) => !line.trim().startsWith('--') && line.trim() !== '');
      return lines.length > 0;
    });
}

/**
 * Runs all pending database migrations.
 *
 * @param db - The D1Database binding
 * @returns The count of migrations applied and their names
 */
export async function runMigrations(db: D1Database): Promise<MigrationResult> {
  await ensureMigrationsTable(db);

  const applied = await getAppliedMigrations(db);
  const pending = MIGRATIONS.filter((m) => !applied.has(m.id)).sort((a, b) => a.id - b.id);

  const result: MigrationResult = {
    applied: 0,
    migrations: [],
  };

  for (const migration of pending) {
    const statements = splitStatements(migration.sql);

    for (const statement of statements) {
      await db.exec(statement);
    }

    // Record the migration as applied
    await db.prepare('INSERT INTO migrations (id, name) VALUES (?, ?)').bind(migration.id, migration.name).run();

    result.applied++;
    result.migrations.push(migration.name);
  }

  return result;
}

/**
 * Returns the list of all registered migrations and their applied status.
 */
export async function getMigrationStatus(db: D1Database): Promise<Array<{ id: number; name: string; applied: boolean }>> {
  await ensureMigrationsTable(db);
  const applied = await getAppliedMigrations(db);

  return MIGRATIONS.map((m) => ({
    id: m.id,
    name: m.name,
    applied: applied.has(m.id),
  }));
}
