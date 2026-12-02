# src: the Cloudflare Worker

All server code. One Worker serves the API (`/api/*`), the shared pages (`/s/*`, `/t/*`) and falls through to the static files in `../public`.

| File | Responsibility |
|---|---|
| `index.js` | Entry point and router. Chat endpoint and its SSE pipeline, share, feedback, location lookup, Turnstile endpoint, stats, 404 page. |
| `auth.js` | Google sign-in (PKCE), cookie sessions, profile, synced chats, account deletion, CSRF check. |
| `trips.js` | Trips: CRUD, add place, tiers/visited/day, route plan, budget, badges, share, and the trip summary given to the chat. |
| `lib/` | Pure helpers and external clients (below). |

## `lib/`

| File | Responsibility |
|---|---|
| `nlu.js` | Query understanding (AI, with a rule-based fallback), region codes and keywords. |
| `retrieve.js` | Database search: SQL hard filters, scoring, trip planning, distance (`hav`). |
| `ilmu.js` | Calls to the ILMU API: chat stream, embeddings, rerank, with timeouts. |
| `breaker.js` | Circuit breaker so a failing AI service is skipped quickly. |
| `answer.js` | Prompt building (system prompt with data tags) and the template fallback answer. |
| `validate.js` | Strict request validation (chat, share, feedback). |
| `guard.js` | Client IP, rate limits, daily cost cap, origin check, admin auth, test-only fault injection. |
| `turnstile.js` | Server-side Turnstile verification and the signed human-pass cookie. |
| `tripcalc.js` | Pure trip rules: route order, day split, Maps link, budget, safety badges. |
| `style.js` | Pure travel-style helpers: profile style/name/language cleaning, soft ranking boost (never adds or removes rows), summary for the prompt, stops per day. |
| `smalltalk.js` | Greetings and thanks answered without any AI call. |
| `i18n.js` | Localised error and notice text (en/ms/zh). |
| `http.js` | `ApiError`, JSON responses, security headers, request ids. |

## Rules for changes

1. **Fail closed.** If a check cannot run (AI down, Turnstile unreachable, database error), refuse or become more cautious; never skip the check.
2. **Never trust the client.** Re-read place facts from the database; validate every body (`validate.js`); check ownership on every trip and chat row (a foreign id is a plain 404).
3. **Keep `lib/` pure where possible** so it can be unit-tested without a server (`tripcalc.js` and `turnstile.js` take their dependencies as arguments).
4. **Secrets** come from `env` (Worker secrets). Never log them, never return them. Do not add logs that contain message text or coordinates.
5. **New route?** Add it in `index.js`, a validator in `validate.js`, an integration test in `../tests/`, and a row in the API table in `../README.md`.
6. **Test-only hooks** (`x-test-ip`, `x-fault`, `/api/auth/test-login`, relaxed Turnstile) must stay behind `APP_ENV === "test"`.
7. Change the SSE event shapes (`trace`, `meta`, `delta`, `notice`, `error`, `done`) only together with `../public/app.js` and the tests.

### Weather
`lib/weather.js` fetches Open-Meteo (3 s timeout, 3 h edge cache, rounded coordinates only), `lib/weatherctx.js` dates a chat answer, attaches forecasts, reorders outdoor stops and builds the facts for the model. Any failure returns no forecast, never a guess.
