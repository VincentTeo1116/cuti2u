# cuti2u

**A Malaysia trip and food planner you can chat with.** Ask in English, Bahasa Melayu or Chinese; get places, meals and day-by-day plans that respect your halal and allergy needs, then save the ones you like into per-trip wishlists.

Built for the ILMU (YTL AI Labs) hackathon. Live site: https://cuti2u.vincent16.workers.dev

## What it does

- **Chat planner (RAG).** Your question goes through four visible steps: understand, search, rerank, answer. Anyone can open the "how this answer was made" panel to see each step, its timing and the exact prompts.
- **Safety first.** Hard rules (halal status, allergens, region) are applied in the database query. The AI only ranks and words the results, so it cannot "forget" a filter. Halal and allergen data is labelled as unverified wherever it is not confirmed.
- **Three languages.** English, Bahasa Melayu, Chinese (Simplified).
- **Trips.** After an answer, press **Save** on a place and pick a trip (a smart default is suggested by region, or start a new one). Each trip has Must-go/Maybe tiers, days, a Visited tick, a rough budget, safety labels, a route plan with Google Maps links, and a read-only share link.
- **Accounts.** Optional Google sign-in syncs your profile, chats and trips across devices. Guests can still use the chat.
- **Abuse protection.** Cloudflare Turnstile for guests, per-IP and per-user rate limits, a daily cost cap, strict input validation and a strict Content-Security-Policy.
- **Shareable.** Share an answer as text or as a 30-day read-only link.
- **Honest fallbacks.** If an AI step fails, a rule-based fallback keeps working and the page says it is in simplified mode.

## How it works

```
Browser (plain HTML/CSS/JS, no framework)
   |  SSE stream: trace, meta (cards), delta (text), notice, error, done
   v
Cloudflare Worker  ->  ILMU API (chat ilmu-mini-v3.3, embeddings bge-m3, rerank bge-reranker)
   |
   v
Cloudflare D1 (SQLite): attractions, restaurants, dishes, users, trips, shares ...
```

Pipeline per question: **understand** (AI, else rules) -> **search** (SQL hard filters, then semantic or keyword scoring) -> **rerank** (AI, else similarity order) -> **answer** (AI streaming, else a template).

## Repository layout

| Path | What is in it |
|---|---|
| [`app/`](app/README.md) | The product: Cloudflare Worker, front end, database schema and migrations, tests, docs. **Start here to run or deploy it.** |
| [`dataset/`](dataset/README.md) | The places data (attractions, restaurants, dishes), how it is built, and how it is verified. |
| `ILMU Hack.docx` | The organiser's brief (kept locally, not committed by default). |

## Quick start (about 10 minutes)

1. Install Node 20+ and Python 3.10+.
2. `cd app && npm install`
3. Create `app/.dev.vars` (see [`app/README.md`](app/README.md#2-local-secrets-appdevvars)).
4. Create and fill the local database ([`app/README.md`](app/README.md#3-local-database)).
5. `npx wrangler dev --port 8787`, then open http://localhost:8787 (use `localhost`, not `127.0.0.1`, so Google sign-in works).

## Status and honest limits

- The dataset was drafted from model knowledge. Halal and allergen fields are mostly **unverified** and are labelled so in the UI. Ratings are deliberately empty.
- Public transport data from OpenStreetMap is generated but **not yet merged** into the places.
- Not yet verified: real GPS on phones, the native share sheet, Firefox/Safari, a screen reader, and a real Turnstile challenge in an automated test (Cloudflare blocks automation by design).
- Full evidence and open items: [`app/docs/VERIFICATION.md`](app/docs/VERIFICATION.md).

## Contributing

Work on a branch, keep the tests green (`app/README.md` lists every suite), never commit secrets, and update the matching file in `app/docs/` when behaviour changes. Each folder has its own README explaining its conventions.
