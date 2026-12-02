# Design note: chat UI v2

## Parts and ownership
| Part | Responsibility | Requirements |
|---|---|---|
| `public/index.html`, `app.css`, `app.js` | Chat UI, sidebar, composer, pipeline panel, actions | R1-R13 |
| `public/md.js` | Safe markdown-lite renderer (escape first, then format); unit-tested | R3 |
| `public/share.html` | Read-only shared conversation viewer | R7, R15 |
| `public/404.html` | Styled 404 (served with status 404 by the assets layer) | R14 |
| `src/index.js` | Router, guards, SSE stream, `/api/share`, `/api/feedback` | R7, R9, R15, R16 |
| `src/lib/*` | Pipeline stages emit trace events through `st.emit` | R16 |
| D1 `shares`, `feedback` | Snapshot storage with expiry; thumbs without text | R7, R9 |

## Data flow (one message)
1. Browser POST `/api/chat` {message, history(last 8), profile, mode, location, session}.
2. Worker streams SSE: `trace`(understand start/done + prompt), `trace`(search), `trace`(rerank), `meta`(cards), `trace`(generate start), `delta`* , `notice`?, `done`.
3. Browser renders trace into the stepper live, cards on `meta`, text on `delta`, stores the full turn (text, cards, trace) in localStorage.
4. Share link: browser POST `/api/share` with the chat's visible text only; Worker stores it with a 30-day expiry and returns `/s/<id>`.

## Data inventory (what is stored, where, why)
| Item | Where | Why | Req |
|---|---|---|---|
| Chats, profile | Browser localStorage | History and preferences, private to the device | R8, R12 |
| Shared snapshot (text only) | D1 `shares`, 30 days | Read-only link, only on explicit user action | R7 |
| Thumb rating + request id | D1 `feedback` | Quality signal, no message text | R9 |
| Usage counters | D1 `usage_log` (existing) | Real-user evidence, no message text | - |

## Stack choice
Plain HTML, CSS and JavaScript (ES modules), no framework or build step: one screen, small state, deployed as static assets by the existing Worker. Fewer dependencies and nothing to break at demo time.

## Design brief
- Audience: tourists and locals on phones, often outdoors, low patience. Tone: warm, clear, trustworthy about food safety.
- Main task: type or tap a question and get a safe, grounded answer. The composer is the most prominent element; sample chips sit above it on a new chat.
- Hierarchy: answer text, then cards, then the pipeline panel (secondary, collapsed).
- Tokens: teal primary, warm neutral surfaces, 8 px spacing scale, 12 px radius, system font stack; light and dark follow the OS.
- States per screen: empty, loading/streaming, error, offline, fallback ("simplified"), no results.
- Delight: step-by-step pipeline animation that respects reduced motion.

## Fallbacks (UI side)
| Dependency | Behaviour |
|---|---|
| `/api/chat` fails before streaming | Error bubble with reference id and Retry |
| Stream drops mid-answer | Keep partial text, "interrupted" notice, Regenerate available |
| Server sends `error` event | Localized message plus reference id |
| localStorage blocked | In-memory chats and a small notice |
| Clipboard API blocked | Falls back to a hidden textarea + `execCommand`, then shows the text selected |
| Web Share unsupported | Copies text instead |
| Offline | Banner; Send disabled until back online |

## Logic check
No circular dependencies (app.js imports md.js only). Each requirement has one owning file. Nothing is stored that the table above does not list. No secret reaches the client: traces include prompts but never the API key or admin token.
