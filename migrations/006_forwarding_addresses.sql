-- Migration 006: Forwarding addresses list
CREATE TABLE IF NOT EXISTS forwarding_addresses (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_forwarding_user_id ON forwarding_addresses(user_id);
