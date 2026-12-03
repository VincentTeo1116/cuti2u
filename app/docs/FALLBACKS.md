# Fallbacks

Rule: a failure never makes an answer more permissive. Halal, allergen and region filters are SQL and always run; AI only ranks and words.

| Dependency / risk | If it fails | User sees | Tested |
|---|---|---|---|
| ILMU chat (understand) | Rule-based parser, profile still merged | Pipeline step marked "rules (AI unavailable)", simplified-mode notice | integration (fault injection) |
| ILMU embeddings | Keyword scoring | Search step says "keyword (embeddings unavailable)" | integration |
| ILMU rerank | Similarity order | Rerank step says "similarity order" | integration |
| ILMU chat (generate) | Deterministic template answer in the user's language | Step says "template", notice shown | integration |
| ILMU down repeatedly | Circuit breaker opens (5 failures, 30 s) | Fast simplified answers instead of waiting | unit |
| Daily cap reached | Template answers, no AI spend | Simplified mode | Not tested live |
| Network drops mid-stream | Partial text kept, error box with Try again | Error + retry | browser (mocked) |
| Server 4xx/5xx/429 | Unified `{detail, code, request_id}` | Message with reference id, retry-after hint, Try again | browser + integration |
| Browser offline | Send disabled, banner | "You're offline" | Coded, not browser-tested |
| localStorage blocked | In-memory chats, banner | "Your browser blocks saving" | Coded, not tested |
| Clipboard blocked | `execCommand` fallback, then message | "Couldn't copy" | Fallback path not tested |
| Native share missing | Copies text | "Copied" | browser |
| Share link: bad / expired id | Viewer explains; malformed id = 404 page | "does not exist or has expired" | browser + integration |
| Page closed mid-answer | Reloaded message marked interrupted | "This answer was interrupted" | Coded, not tested |
| JavaScript disabled | `<noscript>` notice | Message | Not tested |
| Model returns HTML/script | Escaped before render | Plain text | browser + unit + mutation check |
| A place photo fails to load | The photo strip (card) or thumbnail (saved trip) is removed | The card without a photo, never a broken image | browser (`photos.spec`, all images blocked) |
| Restaurant allergens not known (OpenStreetMap listings) | Hidden whenever the user has an allergy filter | Others see "Allergens not checked: ask the staff" | integration v10 |
| Question names a place but no state | State taken from the place name if it is in only one state; otherwise ask | The place first in the answer, or "which state?" | unit v17 + integration v10 |
