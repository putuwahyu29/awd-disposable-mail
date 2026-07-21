-- Migration 003: Per-alias statistics counters
-- Tracks handled, forwarded, replied, and blocked events

ALTER TABLE aliases ADD COLUMN handled_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE aliases ADD COLUMN forwarded_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE aliases ADD COLUMN replied_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE aliases ADD COLUMN blocked_count INTEGER NOT NULL DEFAULT 0;
