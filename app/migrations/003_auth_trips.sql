-- Additive, safe on a live database (no DROP). Run:
--   npx wrangler d1 execute cuti2u --local  --file=migrations/003_auth_trips.sql
--   npx wrangler d1 execute cuti2u --remote --file=migrations/003_auth_trips.sql
-- Privacy: users keep only the Google subject id, display name and email. Deleting an account removes every row below that belongs to it.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  google_sub TEXT NOT NULL UNIQUE,
  email TEXT,
  name TEXT,
  profile TEXT,                          -- JSON {halal, vegetarian, allergens[]}
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  last_login TEXT
);

-- Only the SHA-256 of the session token is stored, so a database leak cannot be replayed as a login.
CREATE TABLE IF NOT EXISTS sessions (
  id_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_exp ON sessions(expires_at);

-- One row per sign-in attempt (state + PKCE verifier + nonce). Single use, 10 minutes.
CREATE TABLE IF NOT EXISTS oauth_tx (
  state_hash TEXT PRIMARY KEY,
  verifier TEXT NOT NULL,
  nonce TEXT NOT NULL,
  return_to TEXT,
  expires_at TEXT NOT NULL
);

-- Synced chat history (messages only; pipeline traces and prompts are not stored).
CREATE TABLE IF NOT EXISTS user_chats (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  title TEXT,
  n INTEGER DEFAULT 0,
  updated INTEGER NOT NULL,              -- client timestamp (ms), last write wins
  data TEXT NOT NULL,                    -- JSON array of messages
  PRIMARY KEY (user_id, id)
);

CREATE TABLE IF NOT EXISTS trips (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  region TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_trips_user ON trips(user_id, updated_at);

-- A trip place stores only a reference. Name, coordinates, halal status, allergens and price are always re-read
-- from attractions/restaurants, so the server never trusts client-supplied place data.
CREATE TABLE IF NOT EXISTS trip_places (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL,
  place_type TEXT NOT NULL CHECK (place_type IN ('attraction','restaurant')),
  place_id TEXT NOT NULL,
  tier TEXT NOT NULL DEFAULT 'must' CHECK (tier IN ('must','maybe')),
  visited INTEGER NOT NULL DEFAULT 0,
  day INTEGER,
  note TEXT,
  added_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (trip_id, place_type, place_id)
);
CREATE INDEX IF NOT EXISTS idx_tp_trip ON trip_places(trip_id);

CREATE TABLE IF NOT EXISTS trip_shares (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ts_user ON trip_shares(user_id);
CREATE INDEX IF NOT EXISTS idx_ts_exp ON trip_shares(expires_at);
