-- Keep the optional Google avatar URL for the signed-in account. Run:
--   npx wrangler d1 execute cuti2u --local  --file=migrations/005_google_profile_picture.sql
--   npx wrangler d1 execute cuti2u --remote --file=migrations/005_google_profile_picture.sql
-- Store only the validated image URL and remove it when the account is deleted.
CREATE TABLE IF NOT EXISTS user_profile_pictures (
  user_id TEXT PRIMARY KEY,
  picture_url TEXT NOT NULL
);
