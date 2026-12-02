# Traceability: requirement -> code -> test

| Req | Code | Tests |
|---|---|---|
| R1 send/stop/chips | `public/app.js` (`send`, `run`, composer wiring, `SAMPLES`) | `tests/e2e/chat.spec.mjs` R1/R2, Enter, Stop |
| R2 EN/MS/ZH samples | `app.js` `SAMPLES`; `src/lib/i18n.js` | chip test; `tests/unit.test.mjs` language detection |
| R3 safe markdown | `public/md.js` | `unit_v2.test.mjs`, `chat.spec` R3 (mutation-checked) |
| R4 pipeline view | `app.js` `renderPipeline`, `stepBody`; `src/index.js` `runPipeline` trace events; `src/lib/retrieve.js`, `nlu.js` traces | `chat.spec` R4/R5; `integration_v2` trace section |
| R5 prompts visible | `app.js` `promptBlock`; `src/index.js` `gTrace.prompt`; `nlu.js` trace system/user/raw | `chat.spec` R4/R5; `integration_v2` |
| R6 copy | `app.js` `buildActions`, `md.js` `toPlain` | `chat.spec` R6; `unit_v2` |
| R7 share | `app.js` `openShareMenu`; `src/index.js` `handleShareCreate/Get`; `public/share.html`, `share.js`; `migrations/002_share_feedback.sql` | `chat.spec` R7; `integration_v2` share |
| R8 multi-chat | `app.js` sidebar functions, `store` | `chat.spec` R8 |
| R9 regenerate/feedback | `app.js` `regenerate`, `rate`; `handleFeedback` | `chat.spec` R9; `integration_v2` feedback |
| R10 cards | `app.js` `restCard`, `attCard`, `renderCards` | `chat.spec` R10 |
| R11 fallbacks | `app.js` error/notice handling; `src/lib/ilmu.js`, `breaker.js`, `answer.js` | `chat.spec` R11 x3; `integration.mjs`; `unit.test.mjs` |
| R12 profile/mode/GPS | `app.js` profile dialog, mode, `locBtn` | `chat.spec` R12 (GPS untested) |
| R13 responsive/a11y | `public/app.css`, `index.html` | `responsive.spec.mjs` |
| R14 404 | `public/404.html`, `notFoundPage` in `src/index.js`, `wrangler.toml` | `chat.spec` 404; `responsive.spec` 404; `integration.mjs` |
| R15 hardening | `src/lib/validate.js`, `guard.js`, `public/_headers` (CSP without inline) | `unit_v2`; `integration_v2` |
| R16 backend trace | `src/index.js` | `integration_v2` |
