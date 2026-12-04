# Virtual tour guide (R43)

Point the camera at a building, tap **Snap**, optionally tap the building to focus on it, then **Identify**. The answer is always one of
our own checked places (description, history, hours, fee, transit, etiquette, photos, Maps, Save to trip), never text the AI made up.

## How a photo becomes a place

1. The browser shrinks the photo to at most 1024 px (or crops a square around the tapped point, so a far-away building keeps its
   detail) and sends one JPEG to `POST /api/tour/identify` with the shared location, if location is on.
2. The server lists the places within 2 km (or the nearest within 15 km), at most 8, sorted by name.
3. Two `ilmu-vision-v1.3` readings run at the same time (about 1 s each):
   - **blind**: "what is this place?" (no hints), plus any signboard text;
   - **pick**: "which of these nearby places is it?" (answers 0 for none).
4. The two readings decide the outcome:

| Readings | Outcome | The user sees |
|---|---|---|
| Both name the same listed place | `match` | "This looks like ..." and the card |
| Only one names a listed place | `confirm` | "Is this ...?" Yes / No |
| They name two different listed places | `choose` | "Which one is it?" with both |
| Neither | `unknown` | Tips, and the model's words marked "AI guess, not checked" |

The model's own confidence is not used: in the probe it said 0.9 to 0.95 even when it was wrong. Agreement between the two readings
was right in 17 of 17 cases; when they disagreed, the right place was one of the two in 5 of 6.

Name matching (`matchName` in `src/lib/vision.js`) compares the blind guess with our English, Malay and Chinese names. It needs a clear
winner, ignores words that only describe a kind of place ("temple", "mosque", "museum") and matches whole words only.

## After a match

- **Listen** (R44) reads the place aloud with the ILMU voice (`ilmu-tts-v2.1`) in the app language: "This is ...", our description, and
  in English our history note too (it exists in English only). `POST /api/tour/narrate { id, lang, part }`: the client sends only the
  place id; the server builds the text from the database, splits it at sentence ends into parts of at most 300 characters and returns
  one part as audio/mpeg with `x-parts`. The browser plays the parts in order, fetches the next one while one plays and keeps them for
  replay. Same text = same audio for everyone, so repeats come from the edge cache for free. English, Malay and Chinese were checked by
  sending the audio back through `ilmu-asr-v4.2`: all three came back word for word.
  Quota `tour_tts`: `TOUR_TTS_CHARS_USER` (default 12,000 characters a day) and `TOUR_TTS_CHARS_DAY` (default 150,000).
- **Also within walking distance**: up to 3 other listed places within 1.2 km of the place, nearest first, with minutes on foot
  (straight line x 1.3 at 80 m a minute). Each opens its own card (Save, Maps); **Plan a short walk** hands the route to the chat.

## Safety, privacy and cost

- The photo is never stored or logged. Logs carry the request id, outcome, timing, byte count and format only.
- Same guards as the voice helper: origin + `x-requested-with`, rate limit, login / Turnstile, size and format read from the bytes.
- Quota in D1 (`usage_log`, intent `tour_vision`): `TOUR_PHOTOS_USER` (default 40 a day) and `TOUR_PHOTOS_DAY` (default 1500).
  One photo is two vision calls, about 1,140 tokens together.
- Photo text is treated as data in both prompts.
- The camera opens only on a tap and is closed right after the snap, when the dialog closes or the page is hidden.
  `Permissions-Policy` allows the camera for this site only (`public/_headers`).
- Camera blocked or missing: **Upload a photo** always works.

## Tests

`tests/unit_v21.test.mjs` (matching and decisions), `tests/integration_v13.mjs` (endpoint; readings faked with the `x-test-vision`
header, test mode only), `tests/e2e/tour.spec.mjs` (fake camera, stubbed endpoint), `tests/e2e/tour-shots.spec.mjs` (screenshots).

## Known limits

- The probe used clean Wikimedia photos that the model has probably seen. Real phone photos (angles, people, night, rain) still
  need a field test.
- Small or plain buildings seen from far away are often missed; tapping the building helps most.
- Places with the same name in two states (for example Pulau Besar) need location to tell apart.
