# migrations: changes to a live database

SQL files that change an **existing** D1 database without deleting data. Every file here must be **additive and safe to run twice** (`CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`). Never use `DROP` or destructive `ALTER` in this folder.

| File | Adds |
|---|---|
| `002_share_feedback.sql` | `shares` (30-day read-only chat links) and `feedback` (thumbs up/down). Already included in `../schema.sql`, kept for databases created earlier. |
| `003_auth_trips.sql` | `users`, `sessions` (stores only a hash of the token), `oauth_tx` (sign-in state, single use), `user_chats`, `trips`, `trip_places`, `trip_shares`. |
| `004_trip_order_dates.sql` | `trip_meta` and `trip_order` for saved trip dates and place order. |
| `005_google_profile_picture.sql` | `user_profile_pictures` (one validated Google avatar URL per account; removed when the account is deleted). |
| `006_share_owners.sql` | `share_owners` (who made each chat link and a hash of its delete key, so links can be listed and deleted, and removed with the account). Needed before deploying the Shared links feature. |

## Apply a migration

```bash
# local database
npx wrangler d1 execute cuti2u --local  --file=migrations/003_auth_trips.sql
# saved trip dates and ordering
npx wrangler d1 execute cuti2u --local  --file=migrations/004_trip_order_dates.sql
# Google avatar storage (required before deploying the profile-image feature)
npx wrangler d1 execute cuti2u --local  --file=migrations/005_google_profile_picture.sql
# live database (apply each migration not yet applied, in order, before deploying code that needs it)
npx wrangler d1 execute cuti2u --remote --file=migrations/005_google_profile_picture.sql
```

Verify: `npx wrangler d1 execute cuti2u --remote --command "SELECT name FROM sqlite_master WHERE type='table'"`.

## Adding a new migration

1. Name it `NNN_short_description.sql` (next number, lower-case, underscores).
2. Start with a comment that says what it is for and how to run it. Keep it additive.
3. Put personal-data rules in the comment: store the minimum, and make sure account deletion (`DELETE /api/me` in `../src/auth.js`) removes the new rows.
4. Apply it locally, run all test suites, then apply it remotely, then deploy the code.
5. A brand-new database is built from `../schema.sql` plus the migrations after it. If you change a table that `schema.sql` creates, update `schema.sql` as well.
