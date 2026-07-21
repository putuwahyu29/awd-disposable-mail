/**
 * Database test helpers for setting up and seeding test D1 databases.
 */

/**
 * Run the initial migration SQL against a D1 database instance.
 * This creates all tables and indexes needed for tests.
 */
export async function runMigrations(db: D1Database): Promise<void> {
  await db.exec(`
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
      handled_count INTEGER NOT NULL DEFAULT 0,
      forwarded_count INTEGER NOT NULL DEFAULT 0,
      replied_count INTEGER NOT NULL DEFAULT 0,
      blocked_count INTEGER NOT NULL DEFAULT 0,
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

    CREATE TABLE IF NOT EXISTS migrations (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_aliases_user_id ON aliases(user_id);
    CREATE INDEX IF NOT EXISTS idx_aliases_status ON aliases(status);
    CREATE INDEX IF NOT EXISTS idx_aliases_prefix_domain ON aliases(prefix, domain);
    CREATE INDEX IF NOT EXISTS idx_emails_alias_id ON emails(alias_id);
    CREATE INDEX IF NOT EXISTS idx_emails_received_at ON emails(received_at);
    CREATE INDEX IF NOT EXISTS idx_emails_direction ON emails(direction);
    CREATE INDEX IF NOT EXISTS idx_attachments_email_id ON attachments(email_id);
    CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id ON refresh_tokens(user_id);
    CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expires ON refresh_tokens(expires_at);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at);
    CREATE INDEX IF NOT EXISTS idx_rate_limits_key ON rate_limits(key);
  `);
}

/**
 * Seed the database with a default test user.
 * Returns the user ID.
 */
export async function seedTestUser(
  db: D1Database,
  options?: { email?: string; passwordHash?: string }
): Promise<string> {
  const id = crypto.randomUUID().replace(/-/g, "");
  const email = options?.email ?? "admin@example.com";
  // Default hash is a placeholder; use real Argon2id hash in integration tests
  const passwordHash =
    options?.passwordHash ?? "$argon2id$v=19$m=65536,t=3,p=4$dGVzdHNhbHQ$testhash";

  await db
    .prepare(
      "INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)"
    )
    .bind(id, email, passwordHash)
    .run();

  return id;
}

/**
 * Clear all data from the database (useful between tests).
 */
export async function clearDatabase(db: D1Database): Promise<void> {
  await db.exec(`
    DELETE FROM rate_limits;
    DELETE FROM audit_logs;
    DELETE FROM webhooks;
    DELETE FROM refresh_tokens;
    DELETE FROM attachments;
    DELETE FROM emails;
    DELETE FROM aliases;
    DELETE FROM users;
  `);
}
