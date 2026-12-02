# Trips + Google sign-in: draft requirements and design (for owner confirmation)

Status: BACKEND BUILT AND TESTED LOCALLY (not deployed). Frontend is out of scope for now: the owner is the backend developer and a frontend developer will design the UI.

## Confirmed by the owner
- Google sign-in now (not later).
- "Add to trip" uses a smart default with one tap to change.
- A trip chip in the composer makes the active trip part of the chat context.
- First version includes: safety badges, route order + day split + Google Maps link, budget estimate + Must-go/Maybe tiers + Visited tick, shareable read-only trip page.

## Requirements (Must unless noted)

| ID | Requirement | Acceptance criteria |
|---|---|---|
| R17 | Add to trip from any result card | Each card has "Add to trip". Opens a small menu: preselected trip = the one whose region matches the card (most recently used if several), else "New trip" with a prefilled name ("Kuala Lumpur trip"). Menu also lists every trip and "New trip...". Adding the same place twice is refused with a clear message. |
| R18 | Trips are separate containers | A trip has a name, region(s), places, optional dates. Places keep a snapshot of the card (name, city, halal status, price, coordinates) so the list stays stable if data changes. |
| R19 | Trips tab | Sidebar switches between Chats and Trips. Trip view: places grouped by day, rename, delete (with confirm), remove place, move place to another day or trip. |
| R20 | Tiers and status | Each place is Must-go or Maybe, and can be ticked Visited. |
| R21 | Safety badges | A saved place that conflicts with the current profile (non-halal or unverified halal for a halal user; allergen present) shows a visible badge with text, not colour alone. Badges recompute when the profile changes. |
| R22 | Route order, day split, Maps link | "Plan route" orders places by nearest-neighbour from the first stop, splits into N days (user picks N), and offers a Google Maps multi-stop link per day. Places without coordinates are listed separately, never silently dropped. |
| R23 | Budget estimate | Sum of price ranges (min-max, MYR) for saved restaurants and entry fees; places with no price are counted as "price unknown", never as zero. Shown as a range with a note that it is an estimate. |
| R24 | Trip chip in composer | Chip beside the mode pill: "Trip: <name> v" or "No trip". When set, the chat request carries a compact summary of the trip (names, regions, tiers) and the answer may reference it ("fill the gaps", "plan day 2 around what I saved"). Max size capped; no more than 40 places sent. |
| R25 | Shareable trip page | "Share trip" creates a read-only link (30 days, same hardening as chat share: unguessable id, noindex, rate limited, text rendered safely). |
| R26 | Google sign-in | "Sign in with Google" using the authorization-code flow with PKCE and a `state` check, handled on the Worker. Session = random token in an HttpOnly, Secure, SameSite=Lax cookie; only a hash is stored server-side. Sign out clears it. On sign-out, unsynced chats are pushed first (warning if that fails), then the chats, profile and owner marker stored in this browser are cleared; everything returns at the next sign-in. |
| R27 | Sign-in required | DECIDED by owner: sign-in is REQUIRED to chat. Implemented behind the env flag REQUIRE_LOGIN=1 (off until Google credentials exist, so the live site keeps working). Original wording was: signing in is optional. Guests keep trips in the browser. On first sign-in, local trips are offered for upload. |
| R28 | Sync | DECIDED by owner: trips, profile and chat history sync (messages only; traces and prompts are not stored). |
| R29 | Privacy and deletion | Store only: Google subject id, display name, email (for display), created date. "Delete my account and data" removes the user, sessions, trips and share links. No message text is logged. |

## Design sketch

Parts and owners (each requirement has exactly one owner):
- **Browser (`public/trips.js`, `app.js` hooks)**: Trips UI, Add-to-trip menu, local store, route/budget/badge calculations (pure functions, unit-tested), chip.
- **Worker (`src/auth.js`, `src/trips.js`)**: OAuth callback, sessions, trip CRUD for signed-in users, trip share, validation.
- **D1**: `users`, `sessions`, `trips`, `trip_places`, `trip_shares` (migration `003_auth_trips.sql`, additive).
- **Chat pipeline**: accepts an optional `trip` summary, validated and wrapped in a data tag inside the prompt (same injection hardening as `<context>`).

Data flow, sign-in: browser -> `/api/auth/google/start` (sets state+PKCE cookies, redirects to Google) -> Google -> `/api/auth/google/callback` (verifies state, exchanges code, validates the ID token, creates the session cookie) -> back to `/`.

Security notes:
- All trip endpoints require the session cookie and check the owner on every row (no id-only access). Foreign ids return 404, not 403.
- Cookie-authenticated writes need CSRF protection: same-origin check plus a custom header requirement.
- Trip text from the model or the user is always rendered with `textContent` or the escaping markdown renderer.
- Rate limits on auth and trip writes; a cap on trips per user (20) and places per trip (60).
- Google client secret is a Worker secret, never in the repo or client.

Fallbacks: Google down or sign-in fails -> guest mode continues with a clear message; trip sync fails -> local copy kept and retried, with a visible "not synced" marker; no coordinates -> place listed under "Not routed".

## What I need from the owner (blocking)
1. A Google Cloud OAuth client (steps given in chat) and its client id + secret set as Worker secrets.
2. Decisions on R27 (guest mode) and R28 (sync scope).
3. Consent-screen publishing: while the app is in "Testing", only listed test users can sign in. Judges and teammates would have to be added by email, or the screen must be published.

## Backend for setup, travel style and language (R31-R34)

New users get a first-time setup (language, nickname, a 7-question travel-style quiz, food needs). The server side is built and tested; the front end is separate.

| Id | Requirement |
|---|---|
| R31 | Profile fields. `users.profile` (JSON, no migration) and `PUT /api/me/profile` accept and return: `halal`, `vegetarian`, `allergens` (unchanged hard filters), `lang` ("en" / "ms" / "zh" / null), `name` (string, "" if none), `style` (null or the 7 axes), `use_style` (default true; false only when explicitly false), `setup` ("done" / "skipped" / null). Old stored profiles get defaults. |
| R32 | Style-aware ranking, soft only. Each axis is a number in [-1,1] (2 decimals; unknown keys dropped; missing = 0; no valid key = null). It only reorders rows that already passed the halal, allergen, region, category and radius filters, so it can never add or remove a place. `pace` sets stops per day (<= -0.4: 3, >= 0.4: 5, else 4; at most 20 in total). `plan` and a short text summary go to the AI prompt as a hint that never overrides the safety rules. Chat requests carry only `lang` and `style` (style is dropped when `use_style` is false). |
| R33 | Reply language: follow what the user types (Chinese characters -> zh; Malay words -> ms; clearly English -> en); if the text is ambiguous ("hi", a place name) use the saved `lang`, else the AI's guess, else English. Ambiguous greetings and thanks use the saved language too. |
| R34 | Nickname sanitising. Control characters and `< > & " '` are removed, whitespace collapsed, at most 30 characters. The nickname is never sent in chat requests (data minimisation). |

Axes (negative / positive): pace slow / packed, social quiet / lively, nature culture-and-history / nature-and-outdoors, adventure comfort / adventurous, spend budget / treat-yourself, food familiar / adventurous eater, plan planned / spontaneous. Row signals come from categories, tags, price tier and venue type (`src/lib/style.js`); `pace` and `plan` have no row signal.

Trace additions for the UI: the search step reports `style_applied` (rows that were nudged, or null with no style); the understand step reports `style_used`.

## R36 Trip planner (state map, gateways, dates, budget)
- New chat offers two paths: "Plan a trip" (form) or just type. The form needs 1 to 6 states (map or chips) and an arrival airport; the departure airport defaults to the arrival (round trip); dates and budget are optional.
- Rules live in `public/plan.js` and run in the browser and in the Worker (the server re-validates; invalid plans return 422 `invalid_plan` with a list of stable error codes): real dates only, not before today (Malaysia time), within a year, end not before start, 1 to 14 days, at least one day per state, whole-number budget RM30 to RM100000.
- States are visited in the order that is shortest by straight-line distance between the arrival and departure airport (exhaustive search, at most 720 orders); Peninsula to Borneo hops are counted and shown as "flight needed".
- Each state is planned with the normal trip retrieval (hard halal/allergen filters unchanged); days are numbered across the trip and carry dates. The "understand" AI call is skipped for the form. Budget verdict (within / close / above) is computed from our prices, not by the AI.
- `GET /api/coverage` returns sights and restaurants per state (public, cached 1 hour) for the map tooltips.

## R35 Maps links
Place links search by name + city centred on our coordinates (see `public/maps.js`); routes use the same.
