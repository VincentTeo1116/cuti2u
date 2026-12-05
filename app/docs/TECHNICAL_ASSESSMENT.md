# Technical Assessment: cuti2u (tests, performance, security, privacy)

| | |
|---|---|
| **Repository** | `cuti2u` (Cloudflare Worker + D1 + static front end, ILMU models) |
| **Reviewed** | 5 December 2026, branch `main` (commit `7f5c929`, live version `2f9554ff`) |
| **Format** | Same structure as the Companies Act chatbot assessment (`TECHNICAL_ASSESSMENT_BACKEND.md`) |
| **Method** | Full test run, timing on the live site and on a local server with the real ILMU models, live header checks, production secret names, a read of every route, and a dependency and secret scan |
| **Test result** | 254 unit tests, 515 API checks, 246 browser tests (1 skipped), translation scan: **all pass** |
| **Not done** | No load test beyond single users, no penetration test, no live chat test (the live site requires the human check) |

How to read this document:
- **Verified** means checked by running something or reading the current code and config in this review.
- **Per review** means found by a code-reading pass of this review and not re-run.
- Items under **Open** are not fixed.

---

## 1. Summary

The app is in good shape for the demo.
- **Tests:** every suite passes.
- **Answers:** real AI answers start in about 1.3 s.
- **Errors:** every error has one shape with a reference id.
- **Access:** every saved chat and trip is checked against its owner.
- **Privacy:** no question text, email or location is written to the logs.

What is still open, in order of importance:

1. **Long chats never sync to the account (E1).** Sync allows 200 KB, but every request body is cut off at 24 KB first. Reproduced: about 10 exchanges with long trip answers gets HTTP 413. The chat stays only in that browser, and signing out wipes it.
2. **The first visit downloads 2.7 MB, 2.3 MB of it mascot pictures (PF1).** Six PNGs of 1024–2048 px are shown at 136 px or smaller. On a slow phone the page takes about 15 s to finish loading.
3. **Anyone can publish a fake "cuti2u answer" share page (S1).** Creating a share link needs no human check and no sign-in, and the client writes the "assistant" text itself.
4. **Shared links cannot be taken back (P1),** not even by deleting the account.
5. **Small hardening items:** no HSTS, no CSP on worker-built pages, a few routes without a rate limit, and logs and feedback kept forever.

| Area | Score | Comment |
|---|---|---|
| Working product (tests) | 4.5 / 5 | All suites pass. E1 is a real gap for signed-in users with long chats. |
| Performance | 4 / 5 | Server and AI are fast. The mascot images make the first visit heavy on phones. |
| Endpoint protection | 4 / 5 | Owner checks, CSRF, Turnstile and rate limits are in place. Share creation is the weak spot. |
| Resilience and errors | 4.5 / 5 | Timeouts, retries, a circuit breaker and a template answer are all in place. One error shape everywhere. |
| Privacy | 4 / 5 | Minimal logs, no GPS stored, nickname never sent to the AI. Retention and share removal are missing. |

Scores are engineering judgement, not measurements.

---

## 2. Tests

**Verified**, run on 5 Dec 2026 against a local server (`wrangler dev`, APP_ENV=test).

| Suite | Result | Time |
|---|---|---|
| Unit (`node --test tests/*.test.mjs`) | 254 pass, 0 fail | 6 s |
| Translation scan (`tests/i18n_scan.mjs`) | pass | <1 s |
| API (`tests/integration*.mjs`, 15 files) | 515 / 515 | about 2.5 min |
| Browser (Playwright, 30 files) | 246 pass, 1 skipped, 0 fail | about 8 min |

The browser suite includes accessibility scans (axe, WCAG 2.2 AA), phone widths of 320 and 375 px, light and dark mode, and English, Malay and Chinese.

---

## 3. Performance

### 3.1 Live site (Verified, 10 requests each, from Malaysia)

| Request | Time to first byte, median | p90 |
|---|---|---|
| `/` (page) | 72 ms | 95 ms |
| `/app.js` | 62 ms | 84 ms |
| `/api/health` | 54 ms | 75 ms |
| `/api/coverage` (database) | 77 ms | 120 ms |
| `/api/weather` | 62 ms | 75 ms |

### 3.2 Page load (Verified, headless Chrome on the live site, median of 3)

| Device | First paint | Ready | Fully loaded | Downloaded | Layout shift |
|---|---|---|---|---|---|
| Desktop | 260 ms | 493 ms | 493 ms | 2.7 MB, 64 requests | 0.003 |
| Phone 375 px, slow 4G, 4x slower CPU | 1.45 s | 5.3 s | 14.8 s | 2.7 MB | 0.001 |

Where the 2.7 MB goes:
- Mascot PNGs: 2.37 MB.
- JavaScript: 266 KB (gzip).
- CSS: 20 KB.
- Fonts: 36 KB.

The six `chatbox*.png` files are 1024×1024 px, or 2048×2048 px for `chatbox.png`, but are shown at 68–136 px.

### 3.3 Answer time (Verified, local server with the real ILMU models)

| Question | First words | Finished | Steps |
|---|---|---|---|
| "halal nasi lemak in Melaka" | 1.27 s | 3.5 s | understand 651 ms, search 88 ms, rerank 64 ms, generate 2.5 s |
| "2 days in Penang, no car" | 1.42 s | 5.0 s | understand 635 ms, search 83 ms, rerank 62 ms, generate 3.8 s |
| "hello" | 0.24 s | 0.24 s | fixed reply, no AI call |

The whole request has a 50 s budget. After that, or when the AI is down, a template answer is built from the places found (`docs/FALLBACKS.md`).

---

## 4. How the app protects its endpoints

```
Internet -> Cloudflare -> Worker
   1. Origin check on browser writes                      -> 403
   2. Rate limit per real client IP (CF-Connecting-IP)    -> 429 + Retry-After
   3. Human check (Turnstile) for guests on chat, voice, photo  -> 403 human_check_required
   4. JSON only, body at most 24 KB                       -> 415 / 413
   5. Input validation (validate.js)                      -> 422
   6. Signed-in routes: session cookie + x-requested-with -> 401 / 403
   7. Owner check on every chat and trip query            -> 404
   8. Security headers, no-store on API answers
```

### 4.1 Who may call what (Per review, every route read from `src/index.js`, `auth.js`, `trips.js`, `voice.js`, `tour.js`)

| Group | Routes | Protection |
|---|---|---|
| Public | `/api/health`, `/api/coverage`, `/api/weather`, `/api/whereami`, `/api/feedback`, `/api/human`, `GET /api/share/:id`, `GET /api/trip-share/:id`, `/s/:id`, `/t/:id`, Google sign-in start and callback | Rate limits, except health and the two share lookups. Input checks. Share ids are random (about 59 bits) and expire after 30 days. |
| Guest with human check, or signed in | `POST /api/chat`, `/api/voice/*`, `/api/tour/*` | Turnstile pass (30-minute signed cookie), 15/min per IP, a daily quota, size limits, file type sniffing for photos and audio |
| Public, **no** human check | `POST /api/share` | Origin check, rate limit, at most 20 messages. See S1. |
| Creator of the link | `DELETE /api/share/:id` (signed-in creator, or the delete key the creator's browser keeps), `DELETE /api/trip-share/:id` (signed-in owner) | CSRF header, origin check, rate limit. "Not yours" and "no such link" both give 404. Added after this review (P1). |
| Signed in, own data only | `/api/me`, `/api/me/profile`, `/api/me/shares`, `/api/chats/*`, `/api/trips/*` | Session cookie, CSRF header, owner filter in every query (a foreign id gives 404), at most 50 synced chats |
| Admin | `/api/stats` | Bearer token compared in constant time. 404 when the token is not set. No rate limit (S3). |
| Test only | `/api/auth/test-login` and the `x-fault`, `x-test-ip` and other test headers | Work only when APP_ENV=test. **Verified:** APP_ENV is not a production secret and not in `wrangler.toml`. |

### 4.2 The controls in detail

| Control | What it does | Status |
|---|---|---|
| Google sign-in | Authorization code with PKCE S256. State is hashed, single use and lives 10 minutes. Nonce, issuer, audience and expiry are checked. An unverified email is refused. Redirects stay on the site. | Per review |
| Session | 32 random bytes; only the hash is stored. HttpOnly, SameSite=Lax, Secure. 30 days. Logout deletes the server row. | Per review |
| Account deletion | Deletes the profile, synced chats, trips, trip shares, sessions and profile picture. Since the P1 fix, conversation shares made while signed in go too. | Verified (`integration_v17`) |
| CSRF | Writes need the Origin check plus `x-requested-with: cuti2u`. JSON only. SameSite=Lax. | Per review |
| Rate limit | Keyed on `CF-Connecting-IP`. A forged `x-test-ip` is ignored outside test mode. A per-isolate limit is a second layer. | Verified (config), per review (code) |
| Human check | Turnstile is verified on the server and fails closed. Action and hostname are checked. | Per review, and tested in `e2e/turnstile.spec.mjs` |
| Output safety (XSS) | Only two `innerHTML` uses; both escape everything first (`md.js`). The nickname is stripped of markup. | Per review |
| Prompt injection | User and database text are tagged as data. `leak.js` holds back answers that leak the prompt. Prompts are hidden from the trace outside test mode. | Per review |
| Halal and allergy safety | Never loosened by the widening fallback; filtered in the database, not by the AI. | Verified (`integration_v15`, `unit_v23`) |
| Security headers | nosniff, X-Frame-Options DENY, Referrer-Policy no-referrer, Permissions-Policy on all responses. Strict CSP on static files. | Verified live. No HSTS; no CSP on `/s/` and `/t/` (S2). |
| Secrets | Five Worker secrets (`ADMIN_TOKEN`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ILMU_API_KEY`, `TURNSTILE_SECRET`). `.dev.vars` is git-ignored. No key-like string in any tracked file or in git history. | Verified |
| Dependencies | The live app has no npm runtime packages. `npm audit` reported 3 high issues, all in the local dev tool (`wrangler` → `miniflare` → `ws`). Fixed (D1): 0 issues. | Verified |

---

## 5. Privacy

| Question | Answer | Status |
|---|---|---|
| What is stored for a guest? | Nothing on the server. Chats and settings stay in the browser (`localStorage`). | Verified (`app.js`, earlier session) |
| What is stored for a signed-in user? | Google id, email, name, picture, settings (halal, vegetarian, allergies, language, nickname, travel style, home state), synced chat text, trips and share snapshots | Per review |
| Is GPS stored? | No. It is used to find the nearest places and is not saved or logged. | Per review |
| What is logged? | Request id, intent, state, language, counts, timings, status. Not the question, the location or the email. | Per review |
| What goes to the AI (ILMU)? | The question, up to 8 earlier turns, halal/allergy/vegetarian/style settings, trip context, the places found, and photos or audio when used. **Not** the nickname, email or GPS. | Per review |
| Other third parties | Google (sign-in), Cloudflare (human check, sees the IP), Open-Meteo (place coordinates only, rounded), CARTO and OpenStreetMap map tiles (see the IP and the area viewed) | Per review |
| Deletion | Signing out wipes the account's data from the browser. Deleting the account removes the server data, including the shared links it made. Any link can be deleted by its creator under Settings > Shared links. | Verified (`integration_v17`, `e2e/shared-links`) |
| How long is it kept? | Usage logs and thumbs up/down: 90 days, then a daily job deletes them. Shared links: 30 days. Sessions: 30 days. | Verified (`integration_v17`) |

---

## 6. Error handling and fallbacks

- **One error shape** everywhere: `{detail, code, request_id}`. Unknown errors give a generic 500 with the reference id, and the details only go to the log.
- **Streams** end with an `error` event (translated, with the request id) and always with `done`.
- **ILMU calls:**
  - Timeouts: understand 12 s, search helpers 8 s, answer 30 s.
  - One retry on timeout, 429 or 5xx.
  - A circuit breaker opens after 5 failures and waits 30 s.
  - After that, a template answer is built from the database.
- **No results:** the search widens one non-safety filter at a time and says so in the first sentence (`relax.js`).

---

## 7. Open findings

| # | Finding | Evidence | Severity | Suggested fix |
|---|---|---|---|---|
| E1 | **Long chats never sync.** Every body is limited to 24 KB before the 200 KB chat-sync limit applies. The client treats the 413 as "offline" and keeps retrying. | `src/lib/validate.js:8`, `src/index.js:38-44`, `src/auth.js:179,266`. **Verified:** 15 KB gives 200, 25 KB gives 413 | **High** (data loss for signed-in users) | Let `readBody` take a limit and pass 210 KB for `PUT /api/chats/:id`. Show "this chat is too large to sync" instead of the offline message. |
| PF1 | **Mascot images are 2.3 MB.** | `public/images/chatbox*.png`, 1024–2048 px, shown at ≤136 px. **Verified** live | **High** (phone load 14.8 s on slow 4G) | Resize to 272 px (2× for sharp screens) and save as WebP: about 15 KB each, total under 100 KB. Same look. |
| S1 | **Fake answer pages on the cuti2u domain.** `POST /api/share` needs no human check or sign-in, and the "assistant" text comes from the client. | `src/index.js:294-306`, `src/lib/validate.js` (validateShare). **Verified** | Medium | Require the human-check pass or a sign-in to create a share, and label shared pages "Shared by a user". |
| P1 | **Shares cannot be removed.** There is no delete route for chat or trip shares, and account deletion leaves chat shares. | `src/trips.js` (expiry only), `src/auth.js:215-225` | Medium | Add an owner and a delete button for both kinds; delete them with the account. |
| S2 | **No HSTS; no CSP on `/s/` and `/t/`.** | `src/lib/http.js:15-21`; live headers. **Verified** | Low | Add `Strict-Transport-Security` and the same CSP to `secureHeaders`. |
| S3 | **No rate limit on `/api/stats` and on share lookups.** | `src/index.js:309,409`, `src/trips.js:352` | Low | Add `checkRate` to these three routes. |
| S4 | **The human-check pass is not tied to the client.** One solved check can be reused for 30 minutes. | `src/lib/turnstile.js:117-125` | Low | Sign a hash of the IP into the pass. |
| S5 | **One rate-limit binding (15/min) for every limit.** Limits set higher in code are capped at 15. | `wrangler.toml:25-31`. **Verified** | Low | One binding per limit class. |
| P2 | **No retention limit.** Usage logs and feedback are kept forever. The quota hash uses a fixed, public salt. | `src/lib/quota.js:30-33`, `src/lib/http.js:49-52` | Low | Purge after 90 days and use a secret salt. |
| E2 | **A raw error message can show in the trace.** The fallback sends up to 60 characters of an exception message as `reason`. | `src/index.js:197-216`, `src/lib/trace.js:4` | Low | Send fixed reason codes only. |
| D1 | **Dev tool advisory.** `ws` in `wrangler`'s local server. | `npm audit`. **Verified** | Low (not shipped) | `npm audit fix` and rerun the tests. |

---

## 7a. Fixed after this review (5 Dec 2026)

| # | Fix | Test |
|---|---|---|
| E1 | Chat sync takes up to 640 KB per request (200 000 characters, including Chinese). A chat that is still too long now says "too long to save to your account", is not retried, and sign-out names that reason instead of "are you offline?". | `integration_v3` (57 KB and 450 KB chats sync, over the limit refused with a reason, other requests keep 24 KB), `e2e/chat-sync` |
| PF1 | The six mascot poses are now 272 px WebP files: 48 KB in total instead of 2.3 MB, same look. The originals moved to `design/mascot-source/`. | `e2e/page-weight` |
| S1 | Creating a share link needs the human pass or a sign-in. Shared pages now say "Shared by a cuti2u user… cuti2u did not check this copy". | `integration_v16`, `e2e/i18n` |
| S2 | HSTS (one year) on every response, and the static-file CSP on every page the worker builds. | `integration_v16` |
| S3 | Rate limits on `/api/stats` (checked before the token), `/api/share/:id` and `/api/trip-share/:id`. | `integration_v16` |
| E2 | The trace only carries our own fixed upstream reasons, never raw exception text. | Code read |

Second round, same day (the remaining open items):

| # | Fix | Test |
|---|---|---|
| P1 | Every chat link records its creator in a new `share_owners` table (migration 006; links made before keep working and expire as before). Creating a link returns a delete key that the browser keeps. **Settings > Shared links** lists your links (chat and trip; signed-in users also see links from other devices) with a Delete button. Deleting the account removes its chat links. | `integration_v17` (key, owner, stranger, CSRF, account deletion), `e2e/shared-links` (light, dark, axe, 中文) |
| P2 | A daily job (cron 03:00 Malaysia time) deletes usage logs and feedback older than 90 days, expired links, sessions and sign-in states. The quota hash uses a secret salt (`HASH_SALT`); without it, the old salt is used. | `unit_v24`, `integration_v17` (runs the job on seeded old rows) |
| S4 | The human pass is signed with the client's IP (IPv6 by its /64), so a copied pass does not work elsewhere. | `unit_v24` |
| S5 | Three rate-limit bindings: 10, 15 and 60 per minute. Each limit uses the nearest one, so 60/min limits are no longer cut to 15. | `unit_v24` |
| D1 | `npm audit fix` (wrangler 4.171): `npm audit` now reports 0 issues. | Full test run on the new version |

After both rounds, the suite is: 260 unit tests, 568 API checks (17 files) and 252 browser tests (1 skipped), all passing. No finding from section 7 is still open.

## 8. Recommended order of work (before the 8 Dec deadline)

1. **E1** chat sync limit: small change, prevents losing a user's chats. Add a test that a 25 KB chat syncs.
2. **PF1** mascot images: no code change, same look, makes the phone load several times faster.
3. **S1** human check on share creation, plus the "shared by a user" label.
4. **S2, S3, E2** small hardening, each with a test.
5. **P1, P2, S4, S5, D1**: done the same day (section 7a).

Each fix should come with a test that fails without it, in the style of the existing `tests/` files.

---

## 9. What was checked and what was not

**Checked:**
- The full test run.
- Live timing and page load on desktop and a slow phone.
- Real AI answer timing on a local server.
- Live security headers, and the production secret names (not values).
- Every route and its protection, by reading the code.
- Logging and third-party data.
- `npm audit`, and a key scan of tracked files and git history.
- A reproduction of E1.

**Not checked:**
- Behaviour under many users at once.
- A live chat on the production site (it needs the human check).
- Cloudflare dashboard settings.
- Google OAuth console settings.
- Whether `workers.dev` is HSTS-preloaded.

Items marked "Per review" were not re-run.
