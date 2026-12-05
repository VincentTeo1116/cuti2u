DROP TABLE IF EXISTS restaurant_allergen;
DROP TABLE IF EXISTS restaurant_menu;
DROP TABLE IF EXISTS restaurants;
DROP TABLE IF EXISTS attractions;
DROP TABLE IF EXISTS dishes;
DROP TABLE IF EXISTS usage_log;
DROP TABLE IF EXISTS shares;
DROP TABLE IF EXISTS feedback;
DROP TABLE IF EXISTS share_owners;

CREATE TABLE attractions (
  id TEXT PRIMARY KEY,
  region TEXT NOT NULL,
  city TEXT,
  name_en TEXT, name_ms TEXT, name_zh TEXT,
  desc_en TEXT, desc_ms TEXT, desc_zh TEXT,
  history_note TEXT,
  categories TEXT,          -- pipe separated, e.g. |heritage|museum_art|
  tags TEXT,                -- pipe separated
  lat REAL, lng REAL,
  fee_min REAL, fee_max REAL, price_tier INTEGER,
  opening_hours TEXT, best_time TEXT, duration_min INTEGER,
  setting TEXT, rain_friendly INTEGER, family_friendly INTEGER, accessible INTEGER,
  etiquette TEXT,
  transit_name TEXT, transit_type TEXT, transit_m INTEGER,
  confidence TEXT,
  emb TEXT                  -- base64 float32 (bge-m3, 1024-d)
);
CREATE INDEX idx_att_region ON attractions(region);

CREATE TABLE restaurants (
  id TEXT PRIMARY KEY,
  region TEXT NOT NULL,
  city TEXT,
  name TEXT,
  cuisine TEXT,             -- pipe separated
  venue_type TEXT,
  halal_status TEXT, halal_note TEXT,
  price_tier INTEGER, price_min REAL, price_max REAL,
  reservation TEXT, opening_hours TEXT,
  desc_en TEXT, desc_ms TEXT, desc_zh TEXT,
  vegetarian_options INTEGER,
  tags TEXT,
  lat REAL, lng REAL,
  transit_name TEXT, transit_type TEXT, transit_m INTEGER,
  confidence TEXT,
  emb TEXT
);
CREATE INDEX idx_res_region ON restaurants(region);

CREATE TABLE restaurant_allergen (
  restaurant_id TEXT NOT NULL,
  allergen TEXT NOT NULL
);
CREATE INDEX idx_ra ON restaurant_allergen(allergen, restaurant_id);

CREATE TABLE dishes (
  slug TEXT PRIMARY KEY,
  name_en TEXT, name_ms TEXT, name_zh TEXT,
  type TEXT,
  desc_en TEXT, desc_ms TEXT, desc_zh TEXT,
  ingredients TEXT,
  allergens TEXT,
  contains_pork INTEGER, halal_default INTEGER, vegetarian INTEGER,
  spice_level INTEGER, price_min REAL, price_max REAL
);

CREATE TABLE restaurant_menu (
  restaurant_id TEXT NOT NULL,
  dish_slug TEXT NOT NULL,
  local_name TEXT,
  price_myr REAL
);
CREATE INDEX idx_menu_r ON restaurant_menu(restaurant_id);

-- For the "real users" criterion: one row per chat request (no message text stored).
CREATE TABLE usage_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT DEFAULT CURRENT_TIMESTAMP,
  session TEXT,
  intent TEXT,
  region TEXT,
  lang TEXT,
  n_results INTEGER,
  ms INTEGER,
  degraded TEXT,      -- which fallbacks were used, comma separated
  status TEXT,        -- ok | fallback | smalltalk | clarify | no_results | interrupted
  request_id TEXT
);
CREATE INDEX idx_usage_ts ON usage_log(ts);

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

CREATE TABLE IF NOT EXISTS share_owners (
  share_id TEXT PRIMARY KEY,          -- shares.id
  user_id TEXT,                       -- the signed-in creator, NULL for a guest
  key_hash TEXT NOT NULL,             -- SHA-256 of the delete key the creator's browser keeps (guests delete with it)
  title TEXT,                         -- shown in the creator's "Shared links" list
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_so_user ON share_owners(user_id);
