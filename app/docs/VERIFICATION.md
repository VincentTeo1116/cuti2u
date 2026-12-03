# Verification report: chat UI v2

Run locally against `wrangler dev` (`APP_ENV=test`), Chromium via Playwright, real ILMU API for the live checks.
Not deployed: production still runs the hotfixed v1 UI until you approve the deploy.

## Results by requirement

| Req | What | Status | Evidence |
|---|---|---|---|
| R1 | Send (button, Enter, Shift+Enter), Stop, sample chips send on click | Verified | `chat.spec` R1/R2, Enter/Shift+Enter, Stop tests |
| R2 | Sample questions in EN / MS / ZH | Verified | chip test; chips visible in `screenshots/home-*` |
| R3 | Streamed answer, safe markdown, no HTML injection | Verified | `chat.spec` R3, `unit_v2` renderMd tests; **mutation check**: removing `<` escaping made R3 fail, restoring made it pass |
| R4 | 4-step pipeline view live, durations, filters, scores, rerank before/after, behind a toggle | Verified | `chat.spec` R4/R5; real request showed `understand 695 ms (ai)`, `search 98 ms (semantic)`, `rerank 90 ms (ai)`, `generate 1138 ms (ai)` |
| R5 | Prompts visible and copyable (understand system+user, model JSON, answer prompt) | Verified | `chat.spec` R4/R5 reads clipboard; `integration_v2` checks prompt fields in the stream |
| R6 | Copy response (plain text, no markdown markers) | Verified | `chat.spec` R6 |
| R7 | Share text (native share or copy) and 30-day read-only link | Partly | Link create/view/404/limits verified. **Native OS share sheet not testable in headless Chromium**; falls back to copy, which is the path tested |
| R8 | Multiple saved chats: new, switch, rename, delete, persist on reload | Verified | `chat.spec` R8 |
| R9 | Regenerate, thumbs up/down saved server-side | Verified | `chat.spec` R9, `integration_v2` feedback |
| R10 | Result cards with halal label, map link, unverified badges | Verified | `chat.spec` R10 |
| R11 | Visible fallbacks: server error + reference id + retry, mid-stream error, simplified-mode notice, offline banner | Partly | First three verified with mocked responses. Offline banner is coded but **not browser-tested** |
| R12 | Profile (halal, vegetarian, allergens), mode, GPS | Partly | Profile sent with request: verified. GPS button coded, **not tested** (needs a geolocation grant) |
| R13 | Responsive 320/375/768/1024/1440/1920, light + dark, no overflow, 44 px targets, axe WCAG 2.2 AA | Verified | `responsive.spec`: 12 layout cases, drawer, 404 at 320/1920, keyboard walkthrough; screenshots in `docs/screenshots/` viewed by eye |
| R14 | Custom 404 with real 404 status; unknown API route is JSON 404 | Verified | `chat.spec` 404 test; `/nope` -> 404, `/api/nope` -> 404 JSON |
| R15 | Share/feedback hardening: origin check, rate limit, size limits, noindex, expiry, strict ids | Verified | `integration_v2` (19 checks) + `unit_v2` validators. **Expiry after 30 days not tested** (would need clock control) |
| R16 | Backend trace events, no secrets in them | Partly | Events verified. A check that the API key never appears in a trace is in the main suite only when `ILMU_API_KEY` is exported to the test runner, so it is weak |

## Test totals (last runs)

- Unit: 27/27 (`npm test`)
- Integration v1: 40/41 on one run, then the one failing check (prompt-injection reveals system prompt) passed 3/3 on re-run. **See flaky note below.**
- Integration v2: 19/19 (`npm run test:integration:v2`)
- Browser: 32/32 after fixes (`npm run test:e2e`)

## Bugs found and fixed during verification

1. Share validator silently **truncated** messages over 4000 chars, so a long trip plan would be shared missing its ending. Now rejected with a clear 413 above 8000 chars; more than 20 messages is also a 413 and the UI sends the latest 20.
2. My narrow-screen header tweak shrank Auto/Food/Trip below 44 px. The responsive test caught it; fixed by giving the title its own row.
3. Windows shows the flag emoji as the letters "MY"; replaced with a compass icon.
4. Test mistake (not an app bug): a malformed share id correctly gets the 404 page, so the "expired" message is tested with a well-formed unknown id.

## Honest limits

- **Flaky check:** the prompt-injection test greps free model text for leak markers. It failed once and passed three times after. It is a probabilistic check of model behaviour, not a guarantee. The structural defence (`<context>` tags, security rules) is what is relied on.
- The live-AI browser test only asserts that an answer appears and the search step finished. It does not judge answer quality.
- Mocked-stream tests prove UI behaviour; they say nothing about AI accuracy.
- Halal and allergen data is largely unverified (labelled as such in the UI). This is a data limitation, not a UI one.
- Not run: dependency audit, Lighthouse/performance budget, Firefox/Safari, real phones, screen reader.
- The CSP now blocks inline scripts and styles. It was exercised by every browser test (no console CSP failures surfaced as test failures), but I did not separately assert zero CSP console errors.

## Update: redesign round (composer, pipeline, location, look)

Decisions from the owner: mode picker = pill + dropdown beside the input; location = icon with popover; Send turns into Stop while generating; pipeline details open in place under a one-line status; keep the centred column and the terracotta palette; no Concise/Detailed toggle.

| Change | Evidence |
|---|---|
| Mode dropdown (Auto/Food/Trip), keyboard: arrows, Enter, Escape, focus returns | `chat.spec` "mode picker" (also checks `mode` sent to the server) |
| Location is an icon with state (off/loading/on/approximate/outside/error), details in a popover | `location.spec` (4 cases), `popovers.spec` screenshots |
| Send disabled while generating or empty, Stop replaces it, Enter during generation sends nothing | `chat.spec` "Send is disabled while generating" (counts server hits = 1) |
| Pipeline: live line while generating, "Completed N steps in T" after, details open in place | `chat.spec` layout + live-label tests; real run showed Working, Understanding, Ranking, Writing, Completed 4 steps in 6.4 s |
| No emoji anywhere in the front end (inline SVG icons) | Unicode Extended_Pictographic scan of all public/*.html, js, css found none |

### Bug reported by the owner: "Details does nothing"
Reproduced with a long answer: the details opened BELOW the answer, off-screen, so the click looked like a no-op. My earlier test used a short answer and missed it. Regression test `details-visible.spec` failed before the fix and passes after (details now open directly under the status line and are scrolled into view).

### Also fixed in this round
- Icon-only buttons (thumbs) were 42 px wide; now 44 px minimum (caught by the responsive test).
- `[hidden]` was overridden by `display:flex` rules (location panel stayed visible); global `[hidden]{display:none!important}`.

### Totals after this round
Browser 43/43, unit 27/27, API v2 26/26. The 4 popover screenshots are evidence only (no visual-diff assertion).

### Still not verified
Real GPS hardware, native share sheet, Firefox/Safari, real phones, screen reader, offline banner, link expiry after 30 days. Production still runs the earlier hotfix; v2 is not deployed.

## Update: Google sign-in + Trips backend (local only, NOT deployed)

Owner decisions: Google sign-in required; trips, profile and chat history sync; backend first, frontend by another developer.

| Req | Status | Evidence |
|---|---|---|
| R17 add to trip + smart default | Verified (API) | integration_v3: suggest picks the matching-region trip, proposes "Kuala Lumpur trip" when none, reports already-in-trip, duplicates 409, unknown place 404 |
| R18-R20 trips, tiers, visited, day, move | Verified (API) | integration_v3 |
| R21 safety badges | Verified | unit_v3 (unknown halal is never safe) + integration_v3 |
| R22 route, day split, Maps link | Verified | unit_v3 + integration_v3 (no place lost; visited/no-coordinate places reported as skipped) |
| R23 budget | Verified | unknown price counted as unknown, never 0 |
| R24 trip in chat | Verified | the answer prompt contains the signed-in user own trip; another user trip id adds nothing |
| R25 trip share | Verified | public read, noindex, no user name/email/id in the page |
| R26 sign-in | PARTLY | Sessions, cookie flags, CSRF, logout, forged cookie all verified through the test-only login. **The real Google flow (redirect, code exchange, ID token checks) has NOT been run: no OAuth credentials exist yet.** |
| R28 chat sync | Verified | last-write-wins, stale copy refused, size/role limits, per-user isolation |
| R29 delete account | Verified | removes trips, shares, chats, sessions; re-registering starts empty |

Totals: unit 30 + 9, API v1 41/41, v2 26/26, v3 80/80, browser 46/46. Mutation check: removing the owner check made 8 v3 checks fail; restored, all pass.

Bugs found while building: (1) the Cloudflare rate-limit binding is fixed at 15/min for every key, which would block normal trip editing, so signed-in writes use a per-user 120/min in-memory limit; (2) the trace view clips prompts at 6000 characters, so the trip block is placed before the long context.

Not verified: Google OAuth end to end; REQUIRE_LOGIN=1 gating (no automated test sets that flag); remote migration 003 not applied; no frontend; session expiry after 30 days; the trip-share link expiry.

## Update: frontend for sign-in and trips (local, NOT deployed)

New files: `public/ui.js`, `api.js`, `account.js`, `trips.js`, `trip.html`, `trip.js`; `app.js`, `index.html`, `app.css` extended; Worker serves `/t/<id>`; `/api/me` reports `login_required`; `wrangler.toml` run_worker_first adds `/t/*`.

| Feature | Status | Evidence |
|---|---|---|
| Sign in / out button, account name, guest still works | Verified | `trips.spec` (guest and signed-in), real Google redirect checked by `integration_v3` (PKCE S256, state, nonce) and by the owner locally (/api/me showed signed in) |
| Save on every card with smart default, new-trip name prefilled, duplicates refused | Verified | `trips.spec` signed-in flow (real backend, real place ids) |
| Trip chip in composer; chat request carries trip_id | Verified | `trips.spec` captures the request body |
| My trips dialog: tiers, day, visited, remove, budget, safety labels, route + Maps link, share link, delete | Verified | `trips.spec`; badge count shown in the UI is checked against a halal profile |
| Public trip page /t/<id>, no name/email, malformed id = 404 | Verified | `trips.spec`, `integration_v3` |
| Chat sync: write, forget local storage, reload, chat returns | Verified | `trips.spec` |
| Delete account from the UI | Verified | `trips.spec` |
| Login-required gate and 401 "Sign in" message | Verified with mocked responses only | `trips-a11y.spec`; the real REQUIRE_LOGIN=1 server path has not been run end to end |
| Accessibility, overflow, 44px targets for the new screens, 320/768/1440, light and dark | Verified | `trips-a11y.spec` (axe WCAG 2.2 AA); screenshots in `docs/screenshots/trips-*` viewed |

Found and fixed: the Save popup was marked role=menu but contains a text field and a button, which axe rejected (aria-required-children); it is now a labelled group. A one-stop route day no longer says "0 km between stops". My own integration test assumed Google secrets were absent; it now accepts either valid outcome.

Totals: unit 30 + 9, API v1 41/41, v2 26/26, v3 81/81, browser 61/61.

Not verified: real Google sign-in on the production site; chats pulled from another device lose their cards (only text syncs, by design); trips edited on two devices at once (last action wins); Firefox/Safari; real phones; screen reader.

## Update: Cloudflare Turnstile for guests (R30) (local only, NOT deployed)

Owner choices: hostnames cuti2u.vincent16.workers.dev + localhost + 127.0.0.1; guests only, on chat, with a 30-minute signed "human pass"; widget mode Managed (rendered with appearance interaction-only). Signed-in users and sign-in itself are not challenged.
Widget created with `wrangler turnstile widget create` (sitekey 0x4AAAAAAGcJ4KXHN75dKi4H, public, in wrangler.toml). The secret is a Worker secret (`TURNSTILE_SECRET`) and is also in the git-ignored `.dev.vars`; it was never printed.

| Check | Status | Evidence |
|---|---|---|
| Server-side siteverify requires success===true, action "chat", hostname = this site (localhost only in test mode); fails closed on network error, non-200, bad JSON | Verified | `unit_v4` (12 tests, mocked Cloudflare) |
| Mutation: action check disabled -> 2 unit tests fail; gate removed -> API test fails | Verified | run and restored |
| Human pass cookie: HttpOnly, signed, expiry enforced, tampering and other-secret forgeries refused | Verified | `unit_v4`, `integration_v4` |
| Gate on /api/chat for guests; signed-in users skip; enforcement off in test mode unless requested | Verified | `integration_v4` (20 checks) |
| The stored secret is accepted by Cloudflare | Verified | a REAL siteverify call with an invalid token returns `invalid-input-response` and not `invalid-input-secret` |
| Browser flow: one check, then the pass covers later messages; expired pass re-checks once and retries; failed check = clear error and nothing sent; script blocked = fail closed; signed-in never loads the widget | Verified with a FAKED widget script | `turnstile.spec` (5 tests) |
| CSP allows only challenges.cloudflare.com for script, frame, connect | Verified | `_headers`; all other browser tests still pass |
| **Real widget issues a token, server accepts it once, replay refused** | **NOT VERIFIED** | Cloudflare fails the widget in automated browsers (error 600010 headless; headed waits for a human click). `turnstile.spec` has an opt-in test (`REAL_TURNSTILE=1 ... --headed`) for a person to run |

Rollback if the real widget misbehaves in production (guests would be blocked, because it fails closed): `npx wrangler secret delete TURNSTILE_SECRET` turns enforcement off at once, no deploy needed.

Totals: unit 30 + 21, API v1 41/41 (one earlier run 40/41, passed on re-run), v2 26/26, v3 81/81, v4 20/20, browser 66 passed, 1 skipped (the opt-in real-widget test); one browser test failed once in an earlier run and passed on re-run, cause not identified.

## Update: chat sync lifecycle and sign-out (R28 revised) (local; deploy pending)

Bug reported by the owner: after sign-in the guest chats merged (intended), but after sign-out the chats stayed visible in the browser. Rules now implemented:

| Rule | Status | Evidence |
|---|---|---|
| Sign-out first pushes every unsynced chat, then ends the session and clears this browser's chats, profile and owner marker | Verified | `chat-sync.spec` test 1 |
| If something cannot be saved (offline), sign-out warns; Cancel keeps everything, "Sign out anyway" clears | Verified | test 3 |
| Sign-in again recovers every synced chat from the server | Verified | test 1 |
| A chat that failed to sync is marked unsynced (`updated > synced`) and retried on reconnect, tab focus and the next sign-in | Verified | test 2 (blocked requests, then `online` event) |
| A different account on the same browser never sees or inherits the first account's chats (owner marker) | Verified | test 4 |
| Session ended (cookie gone or expired): the account's chats are removed from view; but if the account status cannot be read (offline) nothing is wiped | Verified | tests 5 and 7 |
| A chat deleted on another device disappears here at the next sync; failed deletes are remembered so the chat is not resurrected | Verified (delete-elsewhere); pending-delete retry Not verified | test 6 |
| Deleting the account keeps local chats as plain guest chats a new account can adopt | Verified | test 8 |

Mutation checks: removing the wipe at sign-out alone is NOT detected (the owner check on the next page load wipes the data as a second net), so both were removed together and tests 1, 3, 5 failed. Removing the owner check plus the delete-elsewhere rule failed tests 4, 5, 6. Marking failed pushes as synced failed the retry tests. Code restored (files identical).
Regression after the change: browser 74 passed, 1 skipped; unit 30; API v3 81/81.

Known limits: unsynced chats are lost if the browser is cleared while offline and the owner confirms "Sign out anyway"; chats above the server cap (50) or size cap are not synced; a chat edited on two devices at once keeps the newest (last write wins); the pending-delete retry has no browser test; real Google sign-in on a phone not tested.

## Update: backend for setup, travel style and language (R31-R34) (local; deploy pending)

| Rule | Status | Evidence |
|---|---|---|
| Profile stores and returns `lang`, `name`, `style`, `use_style`, `setup`; old profiles get defaults | Verified | `unit_v5` sanitizeProfile tests; `integration_v5` round trip via PUT /api/me/profile and GET /api/me |
| Hostile input is cleaned: markup and control characters in the nickname, 10,000-character names, NaN / Infinity / strings in style, unknown keys, bad lang or setup | Verified | `unit_v5` and `integration_v5` |
| Chat request accepts only `lang` and `style` (style dropped when `use_style` is false); the nickname is not accepted | Verified | `unit_v5` validateChat; `integration_v5` |
| Style only reorders rows that already passed the filters; with a strongly opposed style every halal card is still halal-OK, region and allergen filters hold | Verified | SAFETY unit test (same id set before and after); `integration_v5` halal, region and allergen checks with style null / quiet / lively |
| Style boost is bounded (0.05 semantic, 0.5 keyword), deterministic, a no-op for null style | Verified | `unit_v5` |
| Pace sets stops per day (3 / 4 / 5, total at most 20) | Verified (rule and a live trip with slow vs fast pace) | `unit_v5`, `integration_v5` |
| Row signals (which tags and categories count as quiet, lively, nature, budget and so on) are sensible | Partly | Mapping chosen from the real dataset values and unit-tested for direction; not tuned or judged on real users |
| Does the style actually change the places a person sees in a useful way | Not verified | Only structure and safety are tested, not quality |
| The AI prompt carries the preference line and never overrides safety | Partly | Prompt text unit-tested; whether the model obeys it is not tested |
| Reply language: Chinese -> zh, Malay words -> ms, clear English -> en, ambiguous -> saved language; greetings follow the same rule | Verified | `unit_v5` (pickLanguage, understand with the AI unavailable, smallTalk); `integration_v5` (q.language in meta and trace) |
| Trace shows `style_applied` (search step) and `style_used` (understand step) | Verified | `integration_v5` |

Mutation check: `applyStyle` was changed to push an extra row after sorting. Three unit tests failed (the SAFETY test, the "only reorders" test and the bounded-boost test). Code restored and the file is back to passing.
One existing test was adjusted, not weakened: `unit_v3` "profile sanitiser" now expects the new default fields too, because the profile contract grew.
Regression: unit (`npm test`) 30/30; `unit_v3` + `unit_v4` + `unit_v5` 47/47 (`unit_v5` has 26); integration 41/41, v2 26/26, v3 81/81, v4 20/20, v5 47/47. The first full run of `integration.mjs` aborted once on a dropped connection to the local dev server (the front end was being edited at the same time); it passed on re-run.

## Release candidate: wizard, languages, Maps links, trip planner, popovers (not yet deployed)

Run on `wrangler dev` (APP_ENV=test), nothing else using the server.

| Area | Evidence | Result |
|---|---|---|
| Unit | `npm test` 30; `unit_v3..v10` 92 (v10 = planner logic: validation, ordering, day split, map data, translations) | pass |
| API | integration v1 41, v2 26, v3 81, v4 20, v5 47, **v6 40** (planner: coverage, invalid plans, ordering, Borneo flight, safety filters, budget, long trips, abuse) | pass |
| Browser | 119 passed, 1 skipped (opt-in real Turnstile widget). New: `planner.spec` 18 (map hover/click/keyboard, validation, calendar, phone 3 steps at 320/375, axe light/dark, ms/zh), `menus.spec` 6 (popovers), `maps.spec` 2, `setup.spec` 11 | pass |
| Mutation | 13 deliberate breaks of planner rules (past dates, days<states, budget minimum, departure airport ignored, server skipping validation, form skipping validation, phone step skipping validation, tick removed, ...): all caught after two weak tests were strengthened. Old `position:absolute` popover CSS fails all 6 menu tests | caught |
| Not verified | Real Google sign-in/sign-out on the live site; Malay and Chinese text (drafts, no native speaker review); Chinese wrapping on a real phone; airport coordinates (approximate, from memory of public data, used only to order states); real AI answers for multi-state plans; Maps links on real devices | open |

Known limits: synced chats keep only role and text, so a plan chat restored on another device loses its cards and form data. Budget covers food and attraction fees per person only (hotels, flights, transport are not in our data). The map is schematic (peninsula enlarged, East Malaysia placed beside it) and says so under the map. A planner trip of 14 days over few states returns fewer days when we hold fewer places than days (said in the plan summary).

## Release 2 (2026-12-02): My trips views, share preview, private prompts

| Item | Status | Evidence |
|---|---|---|
| Timeline, route map (two panels when a trip crosses the sea), donut of trip composition, keep/remove checklist | Verified | tests/unit_v12 (13), tests/e2e/tripviews.spec.mjs (screenshots by eye, light and dark, 390px and 1100px) |
| Swap a stop (same state and type, halal/allergy profile applied by the server, day and priority kept) | Verified | tests/integration_v7 (30/30), e2e swap tests |
| Calendar export (.ics), print sheet | Verified | unit (folding at 75 octets, month and year ends), e2e download test, print media emulation. Not tried: importing the file into Google/Apple/Outlook calendar, a real printer or "Save as PDF" |
| Skeleton loaders (My trips list and trip, Save menu, swap menu), static under reduced motion | Verified | e2e |
| Share preview image and Open Graph / Twitter tags | Built, not verified in WhatsApp/Telegram/Facebook/X | link previews are cached by those apps |
| Prompts hidden from users | Verified | unit_v11 (production strips every prompt field; mutation caught), e2e chat spec; only APP_ENV=test exposes them |
| Prompt-leak guard (probe detection + output markers) | Verified | 12/12 injection attempts clean in EN/BM/ZH; integration.mjs 6/6 after the fix (it failed 2 of 3 runs before: the model translated its own rules) |
| Scrollbars hidden in pop-ups, still scrollable | Verified | e2e (mutation caught) |

Found and fixed while building: swap button closed its own menu (click reached the document handler), places added in the same second had no stable order (now rowid), the native "required" bubble blocked our own date message, the first route map squashed a Melaka cluster into one dot beside Sabah.
Limits: the order of places inside one day is the order they were added; there is no drag to reorder yet. Malay and Chinese text are drafts.

## Release 3 (2026-12-02): saved trips, booking links, deeper quiz, weather

Deployed: save-as-trip with reorder, start date and Google Maps route buttons (version cfe3e663, migration 004 applied to the remote D1 first); official booking links (7348d92f); optional deeper quiz round (5d4a8c73). **Weather (below) is built and tested locally; NOT deployed.**

### Weather (R40, local)
| Requirement | Evidence | Status |
|---|---|---|
| Forecast for a trip date, with chance of rain, temperature and the driest part of the day | `/api/weather` (Open-Meteo, cached 3 h); `integration_v9` (47), `unit_v13` (17) | Verified locally |
| Chat answers use the forecast and never invent weather | live check with the real model and real forecast: day-by-day clauses ("Showers likely, 29 C"), no claims for days without a forecast; prompt rules tested for presence | Verified once by reading one real answer (model wording is not asserted) |
| Dates in free text ("next Friday", "esok", "明天") | `public/when.js`, 17 unit assertions in 3 languages, plus refusal cases ("2.5 hours", "1/2 day") | Verified |
| Outdoor stops placed on the driest days (inside one state only) | property test over 400 random trips (nothing lost or duplicated, wetter days never hold more outdoor places), API test, 4 mutation checks all caught | Verified |
| Weather in My trips, timeline and the shared page | `e2e/weather.spec.mjs` (12 tests, light and dark, 320/375 px, axe) | Verified locally |
| Failure and far dates are honest | provider down: notice, no numbers; dates beyond 16 days: no request is sent, only typical-season notes worded as "often/common" | Verified |
| Privacy: only rounded coordinates reach the provider | e2e asserts the query is exactly lat, lng, start, end with at most 3 decimals; user location is never used (state centre or place coordinates) | Verified |

**Bugs the tests found and I fixed before release:** Chinese "12月20日" read as February; a missing weather code shown as "Sunny"; rain amounts rounded to whole millimetres; one day without a forecast blocked reordering of its whole run; the model once claimed it had moved places when it had not (prompt rule added and re-checked on a live answer).

**Not verified:** real Open-Meteo availability at scale (free tier is for non-commercial use; a launch needs a paid key); forecast accuracy itself; the typical-season notes (monsoon months, island closures) are general knowledge, not checked against an operator or MET Malaysia; BM/ZH wording is an unreviewed draft; the quality of the model's weather wording varies between runs.

Counts at this point: unit 170, API v2-v9 all passing (v9: 47), e2e 167 passed / 1 skipped.

## Design port (branch `design-port`, 3 Dec 2026, local only)
The `joker` branch's look was ported onto main's tested logic instead of merging `joker` (its review found it dropped most features, blocked guests at the human check, and shipped a service worker that broke share links). Changed: CSS tokens and a design layer at the end of `app.css`, logo/favicon on all pages, a CSS-only splash, fonts and images (about 80 KB instead of 3.4 MB), red danger buttons, themed text selection. Behaviour changes: the trip editor now auto-scrolls while a place is dragged near the top or bottom edge (new e2e test; fails when auto-scroll is removed). The drag test now centres rows before grabbing them, because the taller rows no longer fit a 720 px window.
Found and fixed during the port: `color-mix()` hover colours are reported as `color(srgb …)` and broke a contrast test (replaced with explicit `--pri-hover`); the splash's fading wordmark failed axe contrast (the logo image already carries the name, so the text was removed).
Follow-up (same day, deployed 7aa9fb1b): icons re-cut from the original logo with the white corners removed (transparent rounded corners for `logo-192.png`, `logo-96.webp`, new `favicon-32.png`; `apple-touch-icon.png` is full-bleed because iOS rounds it itself). Checked by counting light pixels inside each corner (0 at the top; the bottom ones are the cream leaves in the artwork). Link preview replaced: `og-v2.jpg` (2400x1260, 204 KB, new design; new file name so chat apps do not show the cached old one); `og.png` removed. Shared chat `/s/…` and trip `/t/…` pages now carry their own preview tags (generic text only, never the chat or trip content).

## Waiter allergy card (branch `waiter-card`, 3 Dec 2026, local only)
New: `public/waiter.js`, `public/waiter-text.js`, `tests/unit_v14.test.mjs` (7 tests + 2 to-dos until the Malay and Chinese text is checked), `tests/e2e/waiter.spec.mjs` (14 tests: content, language switch and memory, answers, Chinese UI, empty profile saved to My profile, restaurant-card button, save as PNG, wake lock on/off and unsupported, no network traffic, phone 320/375 layout, axe light and dark). Mutation checks: removing the wake-lock release, and showing every allergen instead of the profile's, each fail their tests. A unit test found that `"toString"` passed the allergen filter through the object prototype; fixed with `Object.hasOwn`.

## Trip answer layout (branch `waiter-card`, 3 Dec 2026, local only)
User-approved format: every day is `### Day N: title`, a theme line, **Stops** as a numbered list (1, 2, 3, restarting each day) with at most two indented details (price · transit, one note), and **Meals** as labelled items ("Lunch: name") with halal words and price · transit underneath.
- `public/md.js`: lists nest by indentation, `<ol start>` keeps numbering after an interruption, blank lines between items no longer split a list, indented lines continue an item; Copy keeps numbers and indentation.
- `src/lib/answer.js`: layout given in the reply language (`tripLayout`); halal in plain words only, never on sights; allergen line only for the user's own allergens (restaurants containing them are already filtered out, so it reads "No peanut listed: still confirm with the staff"), none when the user has none; no bold duplicate day title; no "weather data is missing" sentence. `forModel` sends the model halal words instead of codes and drops the per-restaurant allergen list (cards still show it). The no-AI template uses the same layout.
- `src/lib/i18n.js`: clearer halal words in EN/MS/ZH ("Muslim-owned, not certified", "halal not verified, ask the restaurant").
- `public/app.js`: safety net shows a stray halal code (e.g. muslim_owned) as words on screen, in Copy and in Share.
- Checked with the real model (EN 3D2N KL with a peanut profile; ZH 2 days KL): layout followed, no codes, no duplicate titles, no weather sentence.
- Tests: `tests/unit_v15.test.mjs` (12), `tests/e2e/answer-layout.spec.mjs` (3); two template tests updated for the new halal words.

## Place photos (branch `photos`, 3 Dec 2026)
Approved design: photo strip on top of attraction cards (no flip), swipe or arrows with dots, never moves by itself; full-screen viewer with prev/next, keyboard arrows, zoom (button or double-click), Play = 3-second slideshow that stops on any touch and is hidden for reduced motion. Attractions only. Every photo credits its author and licence, linked to the Commons page.
- Data: `scripts/photos.mjs` collected 301 free-licence candidates (CC0 / public domain / CC BY / CC BY-SA) from each attraction's Wikipedia page; every one was checked by eye and 212 photos for 116 attractions were kept (list, reasons and how to remove one: `docs/PHOTOS_REVIEW.md`). Self-hosted WebP 960x540 + 400x225 (about 25 MB); the CSP (`img-src 'self'`) is unchanged, users never contact Wikimedia.
- `public/photos.js` (strip + viewer), cards in `public/app.js`, a thumbnail in saved trips (`public/trips.js`), styles in `public/app.css`, MS/ZH labels.
- Tests: `tests/e2e/photos.spec.mjs` (8: strip, swipe, viewer, slideshow with a fake clock, reduced motion, Chinese labels, every entry credited with an allowed licence and its files served, saved-trip thumbnail; axe on the viewer).

## Long-weekend planner (branch `long-weekend`, 3 Dec 2026)
- Data: `public/holidays.js`, all 52 rows of the official "Jadual Hari Kelepasan Am Persekutuan dan Negeri 2027" (Bahagian Kabinet, Perlembagaan dan Perhubungan Antara Kerajaan, JPM: https://www.kabinet.gov.my/storage/2026/08/HKA_2027.pdf), transcribed on 3 Dec 2026, per state. Rows marked "tertakluk kepada perubahan" and Islamic-calendar dates are shown as "expected". Replacement days are not in that table: they are worked out by rule (a holiday on Sunday, or on Friday in Kedah/Kelantan/Terengganu, moves to the next working day that is not already a holiday) and always shown as expected. Weekends: Friday-Saturday in Kedah, Kelantan, Terengganu; Saturday-Sunday elsewhere (Johor since 2025). 2026 is not included (the official 2026 file could not be downloaded), so the list starts in January 2027.
- `public/longweekend.js`: sidebar "Long weekends" dialog: choose the home state (saved to the profile), breaks of 3+ days with their holidays, optional ideas that need 1-2 days of leave (which days), "Plan a trip for these dates" opens the trip planner with the dates filled in; link to the official list.
- Home state: `home` in the profile (client `public/profile.js`, server `sanitizeProfile`; JSON column, no migration), in My profile and as an optional setup step (step 4 of 6). Only the state code is kept; it is never sent with chat questions.
- Tests: `tests/unit_v16.test.mjs` (9), `tests/e2e/longweekend.spec.mjs` (5, axe), setup tests updated for the new step plus one for the home state.

## Holidays round 2 and answer fixes (branch `holidays-2`, 3 Dec 2026)
- 2026 public holidays: all 49 rows of the official "Jadual Hari Kelepasan Am Persekutuan dan Negeri 2026" (https://www.kabinet.gov.my/storage/2025/08/HKA-2026.pdf), transcribed 3 Dec 2026. The rule for replacement days agrees with the note on the official page (Wesak on Sun 31 May 2026 is replaced on Tue 2 Jun, because Mon 1 Jun is the Agong's birthday).
- School holidays 2026 and 2027: the Ministry of Education's "Kalendar Akademik" (group A: Kedah, Kelantan, Terengganu; group B: the rest), term breaks plus the extra festive days, as published on kabinet.gov.my. Days before school starts in early January 2026/2027 that belong to the previous year's break are not listed (the previous calendar was not read).
- Chinese holiday names are our translation of the official Malay names (`holidayName`); Malay shows the official name.
- Trip planner calendar: a dot on public holidays and a thin bar on school holidays for the states chosen on the map (with none chosen, only holidays kept in every state); names on hover (title), on tap/keyboard focus (line under the calendar) and in the button's accessible name; a line lists the holidays inside the chosen dates.
- Plans with dates: each day carries its holidays and school-holiday flag (cards badge, the AI prompt as facts with a "never invent holidays" rule, and the fixed answer).
- Home screen: "Next long weekend in <state>" with Plan it / All long weekends, when a home state is set.
- Answer fixes: (1) flights are only mentioned when the route crosses to Borneo; (2) vegetarian = "has vegetarian options" (card badge and prompt rule); (3) a day with no restaurant within 60 km gets the nearest within 150 km, marked "far" (and not taken from later days); (4) reply language gate: the first ~160 characters are checked and a reply in the wrong language is replaced by the fixed answer in the right one (test-only switches `reply_en` / `reply_zh` exercise it).
- Tests: unit_v16 (12), integration_v9 (+ holidays, language gate), e2e calendar-holidays (3), longweekend (+ home screen, 7).
