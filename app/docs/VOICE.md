# Voice helper (R37–R41)

The mic button in the composer opens the voice helper. It has two tabs:

- **Listen to a local.** Record → stop → transcribe (ILMU ASR) → explain (one ILMU LLM call). This is file-based: the speech is not transcribed in real time.
- **Speak for me.** Type a request in English, Chinese or Malay → natural Malaysian Malay plus a structured intent (one LLM call) → rule checks → the user confirms → **Show text** (always available) or **Play** (ILMU TTS, only when pressed).

Status: implemented and tested (3 Dec 2026, after merging main): browser tests `tests/e2e/voice.spec.mjs` (fake microphone, stubbed services), API tests `tests/integration_v11.mjs` (protection, input checks, services down) and unit tests `tests/unit_v18.test.mjs` (the Speak for me checks). ILMU TTS has still not passed the voice-quality gate (see below), and the Malay and Chinese UI strings are drafts that no native speaker has reviewed.

## Stress test (3 Dec 2026)

Nine demanding orders (e.g. 我要两盘烧肉饭，四碗汤，半公斤的鸡，酱油，蛋四粒; mixed one-bowl-each noodle orders; a taxi route with a price) went through the real services.

- **TTS then ASR round trip:** the Malay came back with 0 to 27% of words wrong; numbers survived. Misses are dish names ("wan tan" -> "mewah tak", "dhal" -> "kandar").
- **ASR on spoken English** (Windows voice): 0 to 3% wrong for plain English, identical on repeat; Malay words in an English accent are weaker ("roti kanai", "teller"); "no MSG" was heard as "no message".
- **The weak step is the Malay writing (LLM).** Seen: 烧肉 (roast pork) written as "ayam" (chicken); the Chinese request returned unchanged as the "Malay"; "three no onion" instead of "one"; steamed written as boiled; a whole item (四串牛) dropped; prices, takeaway, directions and examples from the instructions (KLCC, pukul 3 petang, "tea or coffee?") added.
- **Fixes in `speakcheck.js`:** the intent is grounded in what the tourist typed (unsupported price, takeaway, directions, qualifiers, quantities, copied examples and off-topic questions are dropped; a sentence shown both as an item and as "other" is shown once); the Malay is locked when it adds a price or takeaway, changes pork to another meat, is not Malay, or drops a counted Chinese quantity (四串); steamed-as-boiled asks for a check. A part not copied word for word, or one "tak nak" covering two different things, asks for a check instead of locking. The server refuses to voice Chinese text and refuses (never cuts) requests over 300 characters.
- After the fixes every wrong Malay in the test was locked or flagged; correct Malay passed or asked for a check. A native speaker should still review the Malay before this is called reliable.

## Requirements

| ID | Requirement |
|---|---|
| R37 | **Speech to text.** The microphone is requested only after the user taps Record. Recording stops automatically after 60 s. A recording that is silent, empty, shorter than 0.7 s or over 1.5 MB is caught in the browser and is not uploaded. There is one ASR request per recording, and Retry re-sends the same recording. The server works out the audio format from the file's bytes and ignores the browser's claim. By default no language hint is sent, which suits mixed-language speech. The transcript is shown in its original languages and can be edited. |
| R38 | **Explanation.** One LLM call returns the overall meaning, a translation into the UI language, and the local expressions. Each expression is labelled by the server, not by the model: **From our checked list** (meaning and usage come from `src/lib/voice/slang.js`), **AI interpretation** (no cultural note is shown), or **Unclear** (at most two possible readings). Terms that do not appear in the transcript are dropped. If the model is unavailable or the user's quota is used up, only the checked list is used. |
| R39 | **Speak for me.** The model returns an intent (items, quantities, qualifiers, takeaway, destination, directions, price, time, negations) together with the Malay text. `public/speakcheck.js` then checks it with plain rules: first source → intent, then intent → Malay. The result is ok, review or mismatch. On a mismatch the model gets one corrective retry. While the result is still a mismatch, Play and Show text stay locked until the user edits the text. The user confirms a "Check before you play it" card that is built from the intent. Edits are re-checked in the browser, with no extra model call. |
| R40 | **TTS.** ILMU `ilmu-tts-v2.1` is called with `language: "ms"`, mp3 output, and a fixed voice and speed. It runs only when the user presses Play. Replays come from memory. A repeated phrase is served from the edge cache for 24 h; the cache key is a SHA-256 hash of the settings and the text. Show text never depends on TTS. |
| R41 | **Protection.** Requests are checked in this order: `csrfOk` (origin and `x-requested-with`), the Cloudflare rate-limit binding (approximate, per location), a per-isolate burst brake, login and Turnstile (the same rules as chat), then **atomic D1 quotas**. A quota reservation is a single conditional `INSERT` into `usage_log`. It is settled afterwards to the units actually used, or to 0 when ILMU did not bill the call. Voice rows do not count toward the chat's `DAILY_CAP`. No audio, transcript or Malay text is stored or logged. |

## Configuration (all optional; code defaults shown)

| Variable | Default | Meaning |
|---|---|---|
| `ILMU_API_KEY` (secret) | — | Required. This is the same key the chat uses. |
| `ASR_MODEL` | `ilmu-asr-v4.2` | |
| `TTS_MODEL` / `TTS_VOICE` / `TTS_SPEED` | `ilmu-tts-v2.1` / `voice_1` / `1` | The voice and speed picked by the TTS gate. |
| `VOICE_DEBUG` | off | `1` turns on the debug-only ASR prompt modes and diagnostic fields. Never set it in production. |
| `VOICE_TTS` | on | Set it to `0` to switch audio off. Show text keeps working. |
| `VOICE_CHAT_MODEL` | `CHAT_MODEL` | The model used for explanations and Speak for me. |
| `ASR_TIMEOUT_MS` / `TTS_TIMEOUT_MS` | 45000 / 20000 | |
| `VOICE_ASR_SECONDS_USER` / `_DAY` | 600 / 7200 | Seconds of audio per user per day, and globally per day. |
| `VOICE_LLM_CALLS_USER` / `_DAY` | 80 / 2000 | Explain and speak calls; a corrective retry counts as a call. |
| `VOICE_TTS_CHARS_USER` / `_DAY` | 5000 / 60000 | |

A "user" is the signed-in account, or for guests the IP address (IPv6 is grouped by its /64 prefix). Quota days are UTC days, so they reset at 08:00 MYT. At the default global caps, the worst case is about RM 9.24 per day (ASR RM 1.44 + TTS RM 4.80 + LLM ≈ RM 3).

## TTS gate (to do before calling the audio "verified")

1. Generate 10 phrases with `voice_1` and `voice_2`, each at speeds 1.0 and 0.9. The phrases cover food, split sugar requests, polite requests, KLCC, directions, a negation, bargaining, RM12.50 / RM20, "esok pukul 3 petang", and local expressions.
2. At least two native Malaysian Malay speakers rate each clip independently: understood on first play, key words correct, naturalness from 1 to 5, and accent.
3. Pass criteria:
   - 9 of 10 phrases understood on first play.
   - All numbers, prices and times correct.
   - Mean naturalness of at least 3.
   - The accent sounds Malaysian rather than Indonesian on at least 8 of 10.
4. If the gate fails, set `VOICE_TTS=0` so that only Show text is offered.

## Recording reliability and debug mode

- **No live audio processing while recording (root cause of missing words).** A free A/B test in the browser console (Chrome 158, Windows, Realtek microphone array) showed the cause. Recording with MediaRecorder alone gave a complete file. Adding a live `AudioContext` and analyser on the same microphone stream, as the old level meter did, created about 0.75 s of digital silence right after the first word. That is why "bang teh ais tapao" came back as "bang" and "one … ten" lost "two three". No `AudioContext` is created while the microphone is open any more. The level bar is now a pulsing dot.
- **Offline analysis after stopping.** Once the microphone tracks are released, the finished file is decoded in memory with an `OfflineAudioContext` at 16 kHz, which opens no audio device. This gives:
  - the silence check (loudest 20 ms RMS below 0.012);
  - a loudness string with one symbol per 0.25 s;
  - **dropouts**: runs of at least 250 ms where every sample is near digital zero (|x| < 1e-4) and there is real audio (a 0.25 s window with a peak of 0.01 or more) both before and after the run.

  Ordinary pauses keep a noise floor well above 1e-4, and leading or trailing silence is never "surrounded" by audio, so neither is flagged. If decoding fails, the analysis is "unavailable" and nothing is blocked.
- **Interruptions.** `mute`/`unmute` events on the microphone track during recording are recorded with their timing.
- **When a dropout or an interruption is found**, the recording is **not uploaded**. The user sees "Your microphone cut out…". **Record again** discards the recording without uploading it. **Send anyway** uploads it exactly once.

- **One complete file.** The recorder runs without a timeslice (`MediaRecorder.start()`), so the browser hands over one complete file when recording stops: one WebM on Chrome, one non-fragmented MP4 on Safari. The file is built only after the recorder's `stop` event, which comes after its last `dataavailable` event. If `stop` has not arrived after 10 s, or no audio data came in, or the recorder reported an error, the result is `capture_failed`. That recording is never uploaded.
- **Partial-audio check.** The transcribe response compares the browser's `duration_ms` with the `duration_s` that ILMU reports. It sets `partial: true` when ILMU heard less than 60% of a clip that is at least 1.5 s long, and at least 0.8 s less in absolute terms. The app then shows a warning and does **not** start the explanation automatically. Nothing is retried or re-sent.
- **`?voicedebug=1`** (developer only, English only). Nothing is sent after Stop. The free, local parts of the panel are:
  - a player for the exact recorded file;
  - **Download recording**, to inspect the file in an audio editor;
  - the format, size, browser duration and peak input level;
  - the microphone processing the browser actually applied (`getSettings()`).

  The mic overrides `&ns=0`, `&agc=0` and `&ec=1` apply to the next recording only, so they can be compared by ear before anything is uploaded. **Send to transcribe (1 ASR call)** is the only automatic-looking path, and it still needs a tap. In debug mode the explanation is never started automatically.
- **Prompt comparison** needs both `?voicedebug=1` **and** the server variable `VOICE_DEBUG=1`. The page asks `GET /api/voice/config`, which makes no ILMU call.
  - With both set, a selector offers three fixed modes: `default` (the production prompt, unchanged), `none` (no prompt), and `short` (a short word list with no example sentence). The client cannot send prompt text of its own, and the server ignores `prompt_mode` unless `VOICE_DEBUG=1`.
  - **Re-send this SAME recording (1 ASR call)** sends the same in-memory file again. It only happens when tapped, once per tap, and is never automatic.
  - Each send is listed: prompt mode, hint sent, ILMU duration against browser duration, ILMU's language echo, segment count and span, and the transcript. All of this is shown on the page only; the server log gets the prompt mode and no content.
- **Possible mishearings.** If the model links a word that does not match the checked list (e.g. "tapa") to a checked expression (tapau), the server labels it **Unclear**. The page shows "This word may have been misheard. It could be "tapau"…". The transcript is never rewritten.

## Voice input: dictation in Speak for me and the chat (R42)

- **Shared controller.** `public/voiceinput.js` (`createDictation`) holds state only, no page elements. One dictation is one recording through the unchanged `Recorder`, then the same local checks, then **one** `POST /api/voice/transcribe` with `hint=auto`. The recognised text goes to the host page, which **adds** it to its input box. Nothing is sent onward automatically.
- **Limits.** Chat recordings stop at 30 s and Speak for me recordings at 20 s.
- **Requests.** `public/voiceapi.js` sends the chat's requests (using `ensureHuman()`) and holds the error messages. Speak for me uses the dialog's own request function, so the Turnstile check still works inside the dialog.
- **Chat.** There is a mic button `#dictateBtn` in the composer, with the timer in `#dictStatus` and screen-reader announcements in `#dictAnnounce`. The text is added to `#q` and is never sent. The user presses Send, so `send()`, `run()`, history and sessions are unchanged. Text over 1000 characters gets a warning, and `send()` already refuses it.
- **Speak for me result layout.** The Malay to say comes first, in a large "Say this in Malay" box that can be edited. The tourist's original request is quoted under it. Below that come the meaning check, the "Check before you play it" card, then **Yes, that's what I mean** → **Play**, then **Replay audio**. Replays come from memory, with no new TTS call for the same text, and **Show text** offers the same Play / Replay audio. Audio only ever plays on a tap.
- **Speak for me.** A **Speak instead** button sits under the request box. Make it local and TTS are never started automatically. Text over 300 characters is not cut: a warning appears and Make it local stays disabled until the text is shortened.
- **One recording at a time.** At most one dictation can hold the microphone, and none can start while Listen to a local is recording. Dictation is cancelled when the user switches tab in the dialog, opens or closes the dialog, starts a new chat or switches chat, goes offline, or hides the page.
- **Silence, dropouts and interruptions** are handled as in Listen, with no upload until the user taps. **Record again** (or Cancel) discards the recording; **Send anyway** uploads once.
- **Errors.** If an error might go away on a second attempt, **Try again** re-sends the same recording when tapped. The first use in the chat shows a short privacy confirmation, using the same consent key as the voice helper.

## Privacy

The notice inside the dialog says the following:

- Content is sent to ILMU and processed in Malaysia.
- cuti2u stores no recordings, transcripts or Malay text, and keeps only anonymous counts.
- Spoken phrases may be cached for 24 h.
- ILMU may keep request data for up to 30 days.
- The `X-ILMU-No-Capture` header is sent on every call. It is documented for chat completions; for audio it is **not** documented.
- ILMU says it does not train on API requests.

The one path that keeps content is **Ask cuti2u**: it copies the transcript into the chat box, and a sent chat message is saved like any other.

## Known limits

- The service supports English, Malay and Mandarin only, as documented by ILMU. Hokkien, Cantonese and regional Malay dialects are not claimed.
- The lexicons in `speakcheck.js` cover common cases. Anything they cannot read is reported as "review", never as "ok".
- The Cache API may be a no-op on `workers.dev`. When it is, every Play of a new phrase costs TTS characters.

## Food and phrase dictionary (3 Dec 2026)

`public/lexicon.js` holds about 250 checked local words (常用词汇) with the Chinese and English ways a tourist writes them:
kopitiam and mamak drinks (kopi O kosong, teh O ais limau, Milo dinosaur, sirap bandung, siu dai, peng, kaw), how a dish is made
(kurang pedas, tak nak sayur, kuah banjir, asingkan, kering), Chinese hawker and roast dishes (siew york, char siew, mee wan tan,
telur kicap, chee cheong fun, yong tau foo), Malay and mamak dishes, meat, seafood, vegetables, sauces, cooking methods, measure
words, taxi directions (belok kiri, pusing balik, lampu isyarat, pintu utama) and shopping (boleh kurang, saiz besar, resit).
Agreed with the team: 烧肉 = siew york (siew yuk, siu yuk, siew yoke also accepted), 云吞面 = mee wan tan, 卤蛋 = telur kicap,
走青 = tak nak sayur, 干捞 = kering. Sources are listed at the top of the file; the Malay is a draft awaiting a native-speaker review.

It is used in four places:
- Speak for me: only the entries the request mentions are given to the model as "LOCAL WORDS" (rule 12).
- The checker: a dish, drink or ingredient named in the request but missing from the Malay asks the user to check
  ("item_word", review only, never a lock), with the expected word shown, e.g. "卤蛋 (telur kicap)". Word order may differ.
- Listen to a local: the local words found in the transcript are given to the model with their English meaning.
- Speech to text: about 30 of the most often misheard words were added to the short recognition hint.

Stress re-run with the real model (16 complicated orders): the 9 orders of the first stress test went from 6 locked to 2 locked;
the 7 new dictionary orders (云吞面干捞走青, 咖啡乌冰少甜, 叉烧饭, roti telur / tosai / limau ais, nasi kandar kuah banjir,
猪肠粉 / 酿豆腐 / 炒粿条, 红绿灯掉头) all passed with the local words. The run also found and fixed checker false alarms:
半公斤 is a quantity, "tak pedas" means not spicy, 猪肠粉 is not pork, and a quantity of 1 the tourist never said is not demanded.

## Bahasa rojak, second round (3 Dec 2026)

The checked slang list grew from 40 to 121 expressions (`src/lib/voice/slang_rojak.js`, added to `slang.js`): Manglish particles
and patterns (ah, wor, hor, liao, one, what, can or not, got or not, also can, on/off the light, send you), exclamations (aiyo,
walao, adoi, fuyoh), Hokkien and Cantonese loans (kiasu, sien, ngam, jialat, huat, yam cha, leng zai / leng lui, tauke, chop seat),
Malay street slang (takpe, takde, kot, weh, betul ke, kesian, sempoi, cabut, kantoi, saman, habis, tutup, makan angin, gila) and
Tamil/mamak words (tambi, anneh, macha). Rude words are left out on purpose. Words that are also ordinary English or Malay
(one, what, got, best, member, dah, ke) are only shown when the model lists them. The most common ones were added to the
speech-to-text hint. Test with the real model: 8 rojak sentences, 33 of 43 listed terms came from the checked list (most of the rest were dish names or plain words such as "change"); the gaps
found ("send" alone, "also can", "gila" meaning "very") were added.

## Sidebar and profile (3 Dec 2026)

Signed in, the account name is the "My profile" button (no separate button). The sidebar fits the screen: only the chat history
scrolls, with no visible scrollbar; on a very short screen the whole sidebar scrolls so no button is cut off.
