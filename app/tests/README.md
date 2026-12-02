# tests

Three layers of tests. Run them before every push.

| Layer | Files | Needs the dev server? | Command |
|---|---|---|---|
| Unit (pure logic) | `unit.test.mjs`, `unit_v2.test.mjs`, `unit_v3.test.mjs`, `unit_v4.test.mjs` | no | `npm test`, then `node --test tests/unit_v3.test.mjs tests/unit_v4.test.mjs` |
| API / integration | `integration.mjs` (chat, safety, faults), `integration_v2.mjs` (trace, share, feedback, location), `integration_v3.mjs` (sessions, trips, sync, delete account), `integration_v4.mjs` (Turnstile) | **yes** | `npm run test:integration`, `...:v2`, `...:v3`, `...:v4` |
| Browser (Playwright) | `e2e/*.spec.mjs` | **yes** | `npm run test:e2e` |

## Running everything

```bash
# terminal 1 (APP_ENV=test must be in app/.dev.vars)
npx wrangler dev --port 8787
# terminal 2
npm test && node --test tests/unit_v3.test.mjs tests/unit_v4.test.mjs
npm run test:integration && npm run test:integration:v2 && npm run test:integration:v3 && npm run test:integration:v4
npm run test:e2e
```

Install the browser once: `npx playwright install chromium`. Use **one** dev server on port 8787 (a stale `workerd` process answering with old settings causes confusing failures).

## What the test mode does

`APP_ENV=test` in `.dev.vars` switches on hooks that exist only for tests (never set it in production):

- `x-test-ip` gives each request its own client IP so the per-IP rate limit does not interfere.
- `x-fault` injects a failure (AI down, database down, stream cut) to test the fallbacks.
- `POST /api/auth/test-login` creates a signed-in session without Google.
- Turnstile is off unless the request sends `x-turnstile-enforce: 1`.

Run against the live site instead with `BASE=https://cuti2u.vincent16.workers.dev npx playwright test` (mock-based tests are safe; tests that call the real AI use real credits, and the test-only hooks do not exist there).

## `e2e/` specs

| Spec | Covers |
|---|---|
| `chat.spec.mjs` | Sending, streaming, pipeline, prompts, copy, share, chat history, mode menu, 404. |
| `details-visible.spec.mjs` | Regression: opened pipeline details must be visible, not off-screen. |
| `location.spec.mjs`, `popovers.spec.mjs` | Location states and the composer popovers. |
| `responsive.spec.mjs` | 320 to 1920 px, light and dark: no overflow, 44 px targets, axe scan, screenshots. |
| `security.spec.mjs` | No console or CSP errors, hostile shared content, security headers. |
| `trips.spec.mjs` | Sign-in state, Save with smart default, trip chip, route, share, chat sync, delete account (real backend). |
| `chat-sync.spec.mjs` | Sign-out clears the browser, sign-in recovers, unsynced chats retry, other-account isolation, session expiry, offline safety, account deletion. |
| `trips-a11y.spec.mjs` | Sign-in gate, 401 message, axe and sizes for the trips screens. |
| `turnstile.spec.mjs` | Human check flow with a fake widget. One opt-in test uses the real widget (`REAL_TURNSTILE=1 npx playwright test turnstile.spec.mjs --headed`, needs a human click). |
| `helpers.mjs` | Shared helpers: unique test IP, fake SSE answer, `send()`. |

Screenshots from these runs are written to `../docs/screenshots/` and are evidence, not assertions.

## Rules for new tests

1. Every feature gets a test in the layer that proves it; trace it to a requirement ID in `../docs/REQUIREMENTS.md`.
2. **Prove the test can fail.** For a security or logic rule, break the rule on purpose once, confirm the test goes red, then restore it.
3. Use mocked answers (`helpers.mjs`) for UI behaviour; reserve real AI calls for a few integration checks (they cost credits and are not deterministic).
4. Do not loosen a flaky assertion to make it pass. Find the cause, or document it in `../docs/VERIFICATION.md`.
5. Tests must not contain secrets. Use `x-test-ip` so tests do not trip the real rate limiter.

### Added with the trip planner
`unit_v10.test.mjs` (planner logic), `integration_v6.mjs` (`npm run test:integration:v6`), `e2e/planner.spec.mjs`, `e2e/menus.spec.mjs` (popover placement), `e2e/maps.spec.mjs`, `e2e/setup.spec.mjs`. E2E helpers pre-skip the first-run wizard (`prepare()`, `skipSetup()`); pass `{ fresh: true }` to see it.

### Added with saved trips, booking links, the deeper quiz and weather
`integration_v8.mjs` (saved trips: import from an answer, order, start date; `npm run test:integration:v8`), `integration_v9.mjs` (weather API and chat grounding with a deterministic provider fixture; `npm run test:integration:v9`), `unit_v13.test.mjs` (date reader, weather rules, reordering property test), `e2e/savedtrips.spec.mjs`, `e2e/weather.spec.mjs` (the forecast service is replaced by `page.route`; register that route AFTER `prepare()`, because the later route wins). In test mode the header `x-fault: weather_fixture` gives fixed forecasts (odd days stormy, even days dry) and `weather_down` simulates the provider being down.
