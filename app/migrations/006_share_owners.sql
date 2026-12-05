-- P1 (5 Dec 2026 assessment): who made each chat share link, so it can be listed and deleted, and removed with the account.
-- A separate table (not ALTER TABLE shares) keeps this file additive and safe to run twice. Links made before this have no row:
-- they keep working and still expire after 30 days.
-- Run:  npx wrangler d1 execute cuti2u --local  --file=migrations/006_share_owners.sql
--       npx wrangler d1 execute cuti2u --remote --file=migrations/006_share_owners.sql
CREATE TABLE IF NOT EXISTS share_owners (
  share_id TEXT PRIMARY KEY,          -- shares.id
  user_id TEXT,                       -- the signed-in creator, NULL for a guest
  key_hash TEXT NOT NULL,             -- SHA-256 of the delete key the creator's browser keeps (guests delete with it)
  title TEXT,                         -- shown in the creator's "Shared links" list
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_so_user ON share_owners(user_id);
