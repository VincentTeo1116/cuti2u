// Speech to text through ILMU ASR (R37). One request per recording, file based (record -> stop -> transcribe): not real time.
// ILMU picks the decoder from the FILE EXTENSION, so the extension is derived from the bytes (magic numbers), never from what the
// browser claims. ILMU does not auto-detect language: "auto" sends no language hint, which suits code-switched speech; a hint is optional.
import { UpstreamError } from "../ilmu.js";
import { voiceFetch, breakers } from "./upstream.js";

export const AUDIO_MAX_BYTES = 1_500_000; // about 4 min of 48 kbps Opus; our recorder stops at 60 s (about 0.4 MB)
export const AUDIO_MIN_BYTES = 800;
export const MAX_SECONDS = 60;
export const HINTS = ["auto", "en", "ms", "zh"];

const MIME = { webm: "audio/webm", ogg: "audio/ogg", m4a: "audio/mp4", mp4: "audio/mp4", wav: "audio/wav", mp3: "audio/mpeg", flac: "audio/flac" };

export function sniffAudio(b) {
  if (!b || b.length < 12) return null;
  const at = (i, s) => [...s].every((c, j) => b[i + j] === c.charCodeAt(0));
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "webm"; // EBML (WebM / Matroska)
  if (at(0, "OggS")) return "ogg";
  if (at(4, "ftyp")) return at(8, "M4A ") ? "m4a" : "mp4";       // iPhone Safari records AAC in MP4
  if (at(0, "RIFF") && at(8, "WAVE")) return "wav";
  if (at(0, "fLaC")) return "flac";
  if (at(0, "ID3") || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return "mp3";
  return null;
}

// Decoding hint (documented "prompt" field): spelling of local words, so "tapau" is not heard as "the pow". Kept short on purpose.
export const ASR_PROMPT = "Malaysian conversation that may mix Bahasa Malaysia, English and Mandarin. Local words: lah, lor, meh, boss, tapau, bungkus, makan, lepak, kaw, teh tarik, teh ais, kopi O, kosong, kurang manis, mamak, nasi lemak, roti canai, jalan jem, alamak, cincai, abang, kakak, ringgit, siew york, char siew, wan tan mee, kuey teow, bihun, yong tau foo, chee cheong fun, bak kut teh, roti telur, tosai, Milo ais, sirap bandung, limau ais, teh O, kopi C, siu dai, peng, kurang pedas, tak nak, sambal, kicap, kangkung, belok kiri, belok kanan, jalan terus, berhenti sini, boleh kurang, aiyo, walao, liao, can or not, got or not, takpe, takde, kot, tambi, yam cha, leng zai, jialat.";

// Debug-only prompt modes (VOICE_DEBUG=1, see src/voice.js). PRODUCTION ALWAYS USES "default" = ASR_PROMPT above, unchanged.
//   none  : no prompt field at all
//   short : a short list of local words only (no example sentence, so it cannot suggest whole phrases)
export const PROMPT_MODES = ["default", "none", "short"];
const SHORT_PROMPT = "Malaysian speech. lah, boss, bang, tapau, bungkus, teh ais, teh tarik, kopi O, kosong, kurang manis.";
export const promptFor = (mode) => (mode === "none" ? null : mode === "short" ? SHORT_PROMPT : ASR_PROMPT);

const norm = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
// On silence, prompt-conditioned recognisers sometimes "read back" the prompt. Such output is treated as no speech.
// Only a long verbatim run (10+ words) counts, so a real order made of prompt words ("kopi O kosong, teh ais") is never dropped.
export function looksLikePromptEcho(text, prompt = ASR_PROMPT) {
  if (!prompt) return !norm(text);
  const t = norm(text);
  if (!t) return true;
  const p = " " + norm(prompt) + " ";
  const words = t.split(" ");
  for (let i = 0; i + 10 <= words.length; i++) if (p.includes(" " + words.slice(i, i + 10).join(" ") + " ")) return true;
  return false;
}

// promptMode is honoured only when the caller passes it (the route accepts it only with VOICE_DEBUG=1); otherwise "default".
export async function transcribe(env, bytes, ext, hint, { faults, promptMode = "default" } = {}) {
  const mode = PROMPT_MODES.includes(promptMode) ? promptMode : "default";
  const prompt = promptFor(mode);
  const form = new FormData();
  form.append("file", new File([bytes], "audio." + ext, { type: MIME[ext] || "application/octet-stream" }));
  form.append("model", env.ASR_MODEL || "ilmu-asr-v4.2");
  form.append("response_format", "verbose_json");
  form.append("temperature", "0");
  if (prompt) form.append("prompt", prompt);
  if (hint && hint !== "auto") form.append("language", hint);
  const r = await voiceFetch(env, "/audio/transcriptions", { body: form, breaker: breakers.asr, name: "asr", timeoutMs: Number(env.ASR_TIMEOUT_MS || 45000), retries: 1, faults });
  let data;
  try { data = await r.json(); } catch { throw new UpstreamError("bad_asr_response", false); }
  // "text" is the authoritative full transcript, kept exactly apart from whitespace collapsing. Only when it is empty are the
  // segment texts joined (in order) as a fallback. A 4000-character safety cap (far above a minute of speech) applies.
  let raw = typeof data?.text === "string" ? data.text : "";
  if (!raw.trim() && Array.isArray(data?.segments)) raw = data.segments.map((s) => (typeof s?.text === "string" ? s.text : "")).join(" ");
  const text = raw.replace(/\s+/g, " ").trim().slice(0, 4000);
  const duration = Number(data?.duration);
  // structural facts only (no text): used by the debug panel to see what ILMU did with the request
  const segs = Array.isArray(data?.segments) ? data.segments : [];
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
  const diag = {
    prompt_mode: mode,
    hint_sent: hint && hint !== "auto" ? hint : null,
    language_echo: typeof data?.language === "string" ? data.language.slice(0, 12) : null,
    segments: segs.length,
    seg_start: segs.length ? num(segs[0]?.start) : null,
    seg_end: segs.length ? num(segs[segs.length - 1]?.end) : null,
  };
  return { text: looksLikePromptEcho(text, prompt) ? "" : text, duration: Number.isFinite(duration) && duration > 0 ? duration : null, diag };
}
