# Requirements: chat UI v2 (cuti2u)

Source: user brief of 2026-12-02 plus answers to the gap-check questions (pipeline view for everyone behind a toggle; Share = text AND read-only link; multi-chat sidebar; hotfix deployed).
Judging weights (memory): working product 40%, real-world use 30%, creativity 20%, demo 10%.

| ID | Requirement | Priority | Acceptance criteria |
|---|---|---|---|
| R1 | Send a message with Enter or the Send button | Must | 1-1000 chars; Shift+Enter = newline; empty is refused; input disabled while a reply streams; Stop button cancels |
| R2 | Sample-question chips on a new chat | Must | Clicking a chip sends it immediately; chips are in EN, MS, ZH |
| R3 | Streamed answer rendering | Must | Text appears as it arrives; bold, lists and line breaks render; no raw HTML is ever executed |
| R4 | Pipeline view per answer | Must | Four steps shown live: Understand, Search knowledge base, Rerank, Generate. Each has status, duration and key numbers. A per-answer toggle ("How I answered"), collapsed by default |
| R5 | Prompts visible | Must | The understanding prompt and the answer prompt are viewable in the pipeline panel and copyable; very long context is truncated with a visible notice |
| R6 | Copy response | Must | One click copies the answer as plain text; confirmation shown; works without clipboard permission via fallback |
| R7 | Share | Must | (a) Share text: native share sheet, else copy to clipboard. (b) Create link: read-only page at /s/<id>, expires after 30 days, noindex |
| R8 | Multi-chat history (browser only) | Must | Sidebar lists chats; new, switch, rename, delete; restored after refresh; max 30 chats; works (in memory) if storage is blocked |
| R9 | Message actions | Should | Regenerate last answer; thumbs up/down stored without message text |
| R10 | Result cards | Must | Restaurant and attraction cards with halal badge, allergens, transit, Maps link (kept from v1) |
| R11 | Visible fallbacks | Must | "Simplified answer" notice, error with reference id and Retry, offline banner |
| R12 | Profile, mode toggle, location | Must | Halal, vegetarian, allergies saved in the browser; Auto/Food/Trip; GPS button |
| R13 | Responsive and accessible | Must | No horizontal scroll at 320/375/768/1024/1440/1920; light and dark; keyboard-only usable; WCAG 2.2 AA targets |
| R14 | Custom 404 | Must | Unknown page returns HTTP 404 with a styled page; unknown API path returns JSON 404 |
| R15 | Secure sharing and feedback | Must | Same-origin only, size limits, rate limits, no HTML injection on the shared page, expiry cleanup |
| R16 | Backend trace | Must | Worker emits trace events (step, status, timing, details) without leaking secrets or the API key |

## Non-goals (now)
Login/OAuth, server-side chat history, voice, vision.
