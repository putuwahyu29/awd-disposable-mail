-- Migration 004: Add forwarding_enabled toggle
ALTER TABLE aliases ADD COLUMN forwarding_enabled INTEGER NOT NULL DEFAULT 1;
