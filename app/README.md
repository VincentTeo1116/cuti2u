# app: the cuti2u product

The Cloudflare Worker (API + page serving), the static front end, the D1 database schema, tests and design docs. If you want to run, change, test or deploy cuti2u, you are in the right place. For the project overview see the [root README](../README.md).

## Folder map

| Folder / file | Purpose | Details |
|---|---|---|
| `src/` | Worker code: routing, chat pipeline, sign-in, trips | [src/README.md](src/README.md) |
| `public/` | Front end served as static assets (HTML, CSS, ES modules) | [public/README.md](public/README.md) |
| `migrations/` | Additive SQL changes for a live database | [migrations/README.md](migrations/README.md) |
| `scripts/` | Python tools that build the seed data and embeddings | [scripts/README.md](scripts/README.md) |
| `seed/` | Generated SQL that loads the places into D1 (not committed) | [seed/README.md](seed/README.md) |
| `tests/` | Unit, API and browser tests | [tests/README.md](tests/README.md) |
| `docs/` | Requirements, design, fallbacks, traceability, verification report | [docs/README.md](docs/README.md) |
| `schema.sql` | Full schema for a **fresh** database. It DROPS and recreates the place tables, `usage_log`, `shares` and `feedback`. Never run it on the live database. | |
| `wrangler.toml` | Worker configuration: bindings, non-secret variables, assets rules | |
| `playwright.config.mjs` | Browser test configuration | |

## 1. Prerequisites

- Node.js 20 or newer, and npm.
- Python 3.10 or newer (only to rebuild the seed data).
- A Cloudflare account (free tier is enough) and `npx wrangler login`.
- An ILMU API key, a Google OAuth client and a Turnstile widget (the last two only for sign-in and the human check).
- Once: `npx playwright install chromium` (browser tests).

```bash
cd app
npm install
```

## 2. Local secrets: `app/.dev.vars`

Create this file (it is git-ignored; **never commit it**). One `KEY=value` per line, no quotes:

```
ILMU_API_KEY=...
ADMIN_TOKEN=any-long-random-string
APP_ENV=test
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
TURNSTILE_SECRET=...
```

| Variable | Needed for | Notes |
|---|---|---|
| `ILMU_API_KEY` | chat, embeddings, rerank | Without it the app falls back to rules and templates. |
| `ADMIN_TOKEN` | `GET /api/stats` | If absent the stats route returns 404. |
| `APP_ENV=test` | local test runs only | Turns on test hooks (`x-test-ip`, `x-fault`, `/api/auth/test-login`) and relaxes Turnstile. **Never set this in production.** |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google sign-in | Add `http://localhost:8787/api/auth/google/callback` to the client's redirect URIs. Open the app via `localhost`, not `127.0.0.1`. |
| `TURNSTILE_SECRET` | guest human check | The public site key is in `wrangler.toml` (`TURNSTILE_SITEKEY`). Without the secret the gate is off. |
| `REQUIRE_LOGIN=1` | optional | Makes sign-in mandatory to chat. Off by default. |

Non-secret settings (model names, `DAILY_CAP`, `TURNSTILE_SITEKEY`) live in `wrangler.toml` under `[vars]`.

## 3. Local database

```bash
# 3a. create the tables (DROPS and recreates places, usage_log, shares, feedback: fresh local DB only)
npx wrangler d1 execute cuti2u --local --file=schema.sql
# 3b. accounts and trips tables
npx wrangler d1 execute cuti2u --local --file=migrations/003_auth_trips.sql
# 3c. saved trip dates and ordering
npx wrangler d1 execute cuti2u --local --file=migrations/004_trip_order_dates.sql
# 3d. Google profile image storage
npx wrangler d1 execute cuti2u --local --file=migrations/005_google_profile_picture.sql
# 3e. the places: rebuild the seed files first, see seed/README.md, then load them in order
for f in seed/*.sql; do npx wrangler d1 execute cuti2u --local --file="$f"; done
```

Check: `npx wrangler d1 execute cuti2u --local --command "SELECT COUNT(*) FROM attractions"` should return a few hundred rows (268 at the time of writing).

## 4. Run

```bash
npx wrangler dev --port 8787      # then open http://localhost:8787
```

Run **one** dev server only. If port 8787 is busy with a stale `workerd` process, stop it first (Windows: Task Manager, or `Get-Process workerd | Stop-Process`).

## 5. Tests

Start the dev server (with `APP_ENV=test`) in one terminal, then in another:

| Command | What it checks | Needs server |
|---|---|---|
| `npm test` | unit tests: validators, markdown, NLU, breaker | no |
| `node --test tests/unit_v3.test.mjs tests/unit_v4.test.mjs` | trip rules, Turnstile and cookie logic | no |
| `npm run test:integration` | chat API, safety filters, fault injection | yes |
| `npm run test:integration:v2` | trace events, share links, feedback, location lookup | yes |
| `npm run test:integration:v3` | sessions, trips, trip share, chat sync, account deletion | yes |
| `npm run test:integration:v4` | Turnstile gate (makes one real call to Cloudflare siteverify) | yes |
| `npm run test:e2e` | Playwright browser tests, accessibility and responsive checks | yes |

Known: one prompt-injection check in `test:integration` depends on free model text and can fail once in a while (it passed 3 of 3 on re-run). Details in `docs/VERIFICATION.md`.

## 6. Deploy

Do these in order. Nothing here is automatic.

1. **Secrets** (once): `npx wrangler secret put ILMU_API_KEY`, then `ADMIN_TOKEN`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `TURNSTILE_SECRET`. List them with `npx wrangler secret list`.
2. **Database** (once per migration, additive and safe on live data): apply each un-applied migration in order. The account-avatar feature requires `migrations/005_google_profile_picture.sql` before deployment.
3. **Deploy**: `npx wrangler deploy`
4. **Smoke test**: open the live site in a private window; send a first message (the human check should appear briefly), then a second (no check); sign in with Google; save a place.
5. Never set `APP_ENV` in production. Keep `REQUIRE_LOGIN` off until a Sign-in button is in the page and tested.

**Rollback / kill switches**
- Turnstile misbehaving and guests are blocked: `npx wrangler secret delete TURNSTILE_SECRET` (the gate switches off at once, no deploy).
- Bad release: redeploy the previous commit with `npx wrangler deploy`.

## 7. Main API routes

| Route | Who | Purpose |
|---|---|---|
| `POST /api/chat` | guest (Turnstile pass) or signed-in | Streams the answer (SSE). Accepts `trip_id`. |
| `POST /api/human` | guest | Verifies a Turnstile token server-side, sets the 30-minute pass cookie. |
| `GET /api/auth/google/start`, `/callback`, `POST /api/auth/logout` | all | Google sign-in (PKCE). |
| `GET /api/me`, `DELETE /api/me`, `GET/PUT /api/me/profile` | signed-in | Account and profile. |
| `GET/PUT/DELETE /api/chats/:id`, `GET /api/chats` | signed-in | Chat sync. |
| `/api/trips...` | signed-in | Trips, places, route plan, share. See `src/trips.js`. |
| `POST /api/share`, `GET /api/share/:id`, `GET /api/trip-share/:id` | all | Read-only links (30 days). |
| `POST /api/feedback`, `POST /api/whereami`, `GET /api/health`, `GET /api/stats` | various | Thumbs, location lookup, health, admin stats. |
| `/s/<id>`, `/t/<id>` | all | Pages that show a shared chat or trip. |

All errors share one JSON shape: `{detail, code, request_id}`.

## 8. Conventions

- No framework and no build step on the front end. ES modules only.
- **No inline styles or scripts** (the Content-Security-Policy forbids them). Style with classes in `public/app.css`; draw icons as inline SVG (see `public/ui.js`). No emoji.
- All server-side checks fail **closed** (a failed check is more cautious, never more permissive).
- Hard constraints (halal, allergens, region) belong in SQL, not in prompts.
- Every user-facing feature maps to a requirement ID in `docs/REQUIREMENTS.md`; add tests with the feature.
- Never commit secrets. `.dev.vars` is ignored; production secrets go through `wrangler secret put`.

## 9. Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| Google sign-in returns `redirect_uri_mismatch` | You opened `127.0.0.1`. Use `http://localhost:8787`, and make sure that exact callback URL is in the Google client. |
| `/api/auth/google/start` returns 503 "not configured" | `GOOGLE_CLIENT_ID` or `GOOGLE_CLIENT_SECRET` missing in `.dev.vars`; restart `wrangler dev`. |
| Changes in `.dev.vars` seem ignored | Another stale `workerd` is holding port 8787. Stop all of them and start one. |
| Guests get "human check failed" in production | See the Turnstile kill switch above, then check the widget's hostnames in the Cloudflare dashboard. |
| `npm run test:e2e` cannot connect | The dev server is not running on 8787. |
| Search results are empty or odd | The seed was loaded without embeddings. Rebuild with `scripts/embed.py`, then `make_seed.py`. |

## 10. Known limitations

- Halal and allergen data is mostly unverified (labelled in the UI).
- Chats pulled from another device show text only (no result cards).
- The Cloudflare rate-limit binding is approximate; an in-memory limit backs it up and the daily cap is the real cost guard.
- A real Turnstile challenge cannot be automated; verify it by hand after each deploy.
