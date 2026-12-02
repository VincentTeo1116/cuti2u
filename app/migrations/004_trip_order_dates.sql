-- Saved trips: a start date per trip and a position per place (drag to reorder). Two new tables instead of ALTER TABLE, so this file is safe to run twice
-- and touches no existing table. A place without a row in trip_order simply sorts after the ordered ones, in the order it was added.
CREATE TABLE IF NOT EXISTS trip_meta (
  trip_id TEXT PRIMARY KEY,
  start_date TEXT                 -- YYYY-MM-DD, optional
);
CREATE TABLE IF NOT EXISTS trip_order (
  entry_id TEXT PRIMARY KEY,      -- trip_places.id
  trip_id TEXT NOT NULL,
  pos INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_to_trip ON trip_order(trip_id);
