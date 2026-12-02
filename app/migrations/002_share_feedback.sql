-- Additive, safe to run on a live database (no DROP). Run:  npx wrangler d1 execute cuti2u --remote --file=migrations/002_share_feedback.sql
CREATE TABLE IF NOT EXISTS shares (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL,                 -- JSON: {title, messages:[{role, content}]}  (text only, no profile, no location)
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  expires_at TEXT NOT NULL            -- 30 days after creation
);
CREATE INDEX IF NOT EXISTS idx_shares_exp ON shares(expires_at);

CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id TEXT,
  rating TEXT,                        -- up | down (no message text)
  ts TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_feedback_req ON feedback(request_id);
