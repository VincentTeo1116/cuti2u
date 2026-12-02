# public: the front end

Static files served by the Worker. Plain HTML, CSS and ES modules: **no framework, no bundler, no build step.** Edit a file, refresh the page.

| File | Responsibility |
|---|---|
| `index.html` | The chat page: sidebar (chats, account, trips, profile), conversation log, composer (mode pill, trip chip, location, send/stop), dialogs. |
| `app.js` | Main module: chat store, message rendering, pipeline status line and details, streaming (SSE), share, location, mode menu, account start-up. |
| `ui.js` | Shared helpers: `el()`, inline-SVG `icon()`, `toast()`, `copyText()`, `confirmBox()`. |
| `api.js` | `api(method, path, body)` for calls that use the session cookie (adds the CSRF header). |
| `account.js` | Who is signed in, profile sync, chat sync (last write wins). |
| `trips.js` | Save button and menu on cards, trip chip, "My trips" dialog (tiers, days, route, budget, share). |
| `human.js` | Turnstile for guests: loads Cloudflare's script only when needed, gets a token, posts it to `/api/human`. |
| `md.js` | Safe markdown renderer (escapes HTML first). |
| `share.html` / `share.js` | Read-only page for a shared chat (`/s/<id>`). |
| `trip.html` / `trip.js` | Read-only page for a shared trip (`/t/<id>`). |
| `404.html` | Custom not-found page (served with a real 404 status). |
| `app.css` | All styling: design tokens at the top, light and dark themes (follows the OS). |
| `_headers` | Security headers and the Content-Security-Policy. |

## Rules (the tests enforce most of these)

1. **No inline `style=` or `<script>` and no `eval`.** The CSP is `script-src 'self' https://challenges.cloudflare.com; style-src 'self'`. Use classes in `app.css`. If you need a new third-party origin, add it to `_headers` deliberately and say why in the pull request.
2. **No emoji.** Icons are inline SVG paths in `ui.js` (`ICONS`); add a new path there.
3. **Never put server or user text into `innerHTML`.** Use `textContent`, `el()`, or `renderMd()` (which escapes first). The shared pages are tested against hostile content.
4. **Accessibility is a requirement:** touch targets at least 44 px, visible focus, labels on every control, meaning never by colour alone, `aria-live` for status. The axe scan (WCAG 2.2 AA) runs at 320 to 1920 px in light and dark.
5. **Style from the tokens** (`--pri`, `--surface`, `--s3` ...) at the top of `app.css`, not raw colours. Mobile first.
6. **Writes that use the session cookie** go through `api.js` so they carry `X-Requested-With: cuti2u` (the server rejects them otherwise).
7. Keep `data-testid` attributes: the browser tests find elements with them.
8. Guests must keep working. Anything that needs an account must show a clear "Sign in" path instead of failing.

## How to add a screen or control

1. Markup in `index.html` (or build it in a module with `el()`).
2. Wire it in `app.js` `init()` or in its own module, imported from `app.js`.
3. Add classes to `app.css`.
4. Add a Playwright test in `../tests/e2e/`, including the axe scan for the new state.
5. Run `npm run test:e2e` (with the dev server running) before pushing.
