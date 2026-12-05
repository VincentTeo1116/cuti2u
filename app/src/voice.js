// Voice helper endpoints (R37-R41). Each layer can stop the request:
//   csrfOk (origin + x-requested-with) -> rate limit (CF binding per location + per-isolate burst brake) -> login / Turnstile
//   -> input checks -> ATOMIC D1 quota reservation -> ILMU -> settle the reservation with the units really used.
// Nothing here stores or logs content: logs carry the request id, feature, status, timing and upstream status code only.
//   POST /api/voice/transcribe  multipart: audio, hint (auto|en|ms|zh), duration_ms, lang  -> { text, empty, hint, duration_s }
//   POST /api/voice/explain     { transcript, lang, situation }                           -> { meaning, translation, expressions[], ... }
//   POST /api/voice/speak       { text, style, lang, situation }                          -> { malay, intent, check, attempts }
//   POST /api/voice/tts         { text }                                                  -> audio/mpeg (only when the user presses Play)
import { ApiError, jsonResponse, secureHeaders } from "./lib/http.js";
import { clientIp, checkRate, memLimit, faultsFrom } from "./lib/guard.js";
import { csrfOk, getUser } from "./auth.js";
import { requireHuman } from "./lib/turnstile.js";
import { UpstreamError } from "./lib/ilmu.js";
import { reserve, settle, subjectHash } from "./lib/voice/quota.js";
import { sniffAudio, transcribe, AUDIO_MAX_BYTES, AUDIO_MIN_BYTES, HINTS, MAX_SECONDS, PROMPT_MODES } from "./lib/voice/asr.js";
import { explain, glossaryOnly, SITUATIONS } from "./lib/voice/explain.js";
import { speakOnce, regenerate, STYLES, SPEAK_SITUATIONS } from "./lib/voice/speak.js";
import { synthesize, cachedAudio, storeAudio, TTS_MAX_CHARS } from "./lib/voice/tts.js";

const LANGS = ["en", "ms", "zh"];
const PER_MIN = { transcribe: 6, explain: 10, speak: 10, tts: 12 }; // per isolate: a burst brake, not a quota (D1 holds the real quotas)
const clean = (s, n) => String(s ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, n);
const log = (o) => console.log(JSON.stringify({ voice: true, ...o }));

async function guard(request, env, kind) {
  csrfOk(request, env); // a multipart POST is a CORS "simple request": the custom header is what forces a preflight and blocks cross-site use
  const ip = clientIp(request, env);
  if (!(await checkRate(env, "voice:" + ip, 15, 60000)) || !memLimit(`voice-${kind}:${ip}`, PER_MIN[kind], 60000))
    throw new ApiError(429, "rate_limited", "Too many requests. Please wait a moment.", { "Retry-After": "20" });
  return ip;
}

async function identify(request, env, ip) {
  const user = await getUser(request, env);
  if (env.REQUIRE_LOGIN === "1" && !user) throw new ApiError(401, "auth_required", "Please sign in to use cuti2u.");
  await requireHuman(request, env, user); // guests need the short Turnstile pass, exactly as for the chat
  return subjectHash(user, ip, env);
}

// Did ILMU (probably) bill this failed call? ILMU does not charge failed requests; a timeout or a cut-off answer may still have been processed.
function billed(e) {
  if (!(e instanceof UpstreamError)) return false;
  if (e.status) return false;
  return !["circuit_open", "not_configured", "network"].includes(e.message) && !e.message.startsWith("fault:");
}
const codeOf = (e) => (e instanceof UpstreamError ? (e.code || e.message || "upstream").slice(0, 40) : (e?.code || "error"));

function upstreamError(e, kind) {
  if (e instanceof ApiError) return e;
  const st = e?.status || 0, code = e?.code || "", msg = String(e?.message || "");
  if (msg === "not_configured") return new ApiError(503, "voice_not_configured", "The voice helper is not configured on this server.");
  if (st === 402 || code === "insufficient_quota") return new ApiError(503, "provider_quota", "The voice service has run out of credit for now.", { "Retry-After": "3600" });
  if (st === 429) return new ApiError(429, "provider_busy", "The voice service is busy. Please try again shortly.", { "Retry-After": "20" });
  if (kind === "asr" && st === 413) return new ApiError(413, "audio_too_large", "This recording is too large. Keep it under one minute.");
  if (kind === "asr" && st >= 400 && st < 500) return new ApiError(422, "unreadable_audio", "We could not read this recording. Please record again.");
  if (kind === "tts" && st >= 400 && st < 500) return new ApiError(422, "tts_rejected", "This text could not be turned into speech. Try shorter or simpler text.");
  if (kind === "tts" && (msg === "tts_empty" || msg === "tts_not_audio")) return new ApiError(502, "tts_empty", "No audio came back. Use Show text instead.");
  return new ApiError(503, kind + "_unavailable", "This voice feature is temporarily unavailable. Please try again.", { "Retry-After": "10" });
}

// ---------- R37 speech to text ----------
// Did ILMU decode the whole recording? Compares the browser's measured length with the length ILMU reports for the file.
// "partial" means ILMU heard clearly less than was recorded (a container it read only partly, or a truncated upload). Never retried
// automatically: the user is told and can record again or correct the text. Thresholds leave room for leading/trailing silence trimming.
export function durationCheck(clientMs, asrSeconds) {
  const client = Number.isFinite(clientMs) && clientMs > 0 ? Math.round(clientMs / 100) / 10 : null;
  if (client == null || asrSeconds == null) return { status: "unavailable", partial: false, client };
  const partial = client >= 1.5 && asrSeconds < client * 0.6 && client - asrSeconds >= 0.8;
  return { status: partial ? "partial" : "ok", partial, client };
}

async function handleTranscribe(request, env, ctx, rid) {
  const ip = await guard(request, env, "transcribe");
  if (!(request.headers.get("content-type") || "").toLowerCase().startsWith("multipart/form-data"))
    throw new ApiError(415, "unsupported_media_type", "Content-Type must be multipart/form-data.");
  if (Number(request.headers.get("content-length") || 0) > AUDIO_MAX_BYTES + 65536)
    throw new ApiError(413, "audio_too_large", "This recording is too large. Keep it under one minute.");
  const subject = await identify(request, env, ip); // before reading the body, so a guest without a pass fails fast
  let form;
  try { form = await request.formData(); } catch { throw new ApiError(400, "invalid_form", "The upload could not be read."); }
  const audio = form.get("audio");
  if (!audio || typeof audio === "string" || typeof audio.arrayBuffer !== "function") throw new ApiError(422, "empty_audio", "The recording is empty. Please record again.");
  if (audio.size > AUDIO_MAX_BYTES) throw new ApiError(413, "audio_too_large", "This recording is too large. Keep it under one minute.");
  if (audio.size < AUDIO_MIN_BYTES) throw new ApiError(422, "empty_audio", "The recording is empty. Please record again.");
  const durMs = Number(form.get("duration_ms"));
  if (Number.isFinite(durMs) && durMs > 0 && durMs < 500) throw new ApiError(422, "too_short", "The recording is too short. Hold the button a little longer.");
  if (Number.isFinite(durMs) && durMs > (MAX_SECONDS + 5) * 1000) throw new ApiError(413, "audio_too_large", "This recording is too large. Keep it under one minute.");
  const bytes = new Uint8Array(await audio.arrayBuffer());
  const ext = sniffAudio(bytes);
  if (!ext) throw new ApiError(415, "unsupported_audio", "This recording format is not supported.");
  const hint = HINTS.includes(String(form.get("hint"))) ? String(form.get("hint")) : "auto";
  const lang = LANGS.includes(String(form.get("lang"))) ? String(form.get("lang")) : null;
  // Diagnostics (VOICE_DEBUG=1 only): choose one of three FIXED prompt modes. Never free text from the client. Without the flag the
  // field is ignored and production always uses the default prompt.
  const debug = env.VOICE_DEBUG === "1";
  const promptMode = debug && PROMPT_MODES.includes(String(form.get("prompt_mode"))) ? String(form.get("prompt_mode")) : "default";

  const id = await reserve(env, "asr", subject, MAX_SECONDS, { rid, lang }); // worst case first; settled to the real duration below
  const t0 = Date.now();
  const estimate = Math.ceil(Number.isFinite(durMs) && durMs > 0 ? durMs / 1000 : MAX_SECONDS);
  try {
    const r = await transcribe(env, bytes, ext, hint, { faults: faultsFrom(request, env), promptMode });
    const secs = Math.ceil(r.duration ?? estimate);
    const check = durationCheck(durMs, r.duration);
    await settle(env, id, secs, r.text ? (check.partial ? "partial" : "ok") : "empty", Date.now() - t0, check.partial ? "partial_audio" : null);
    log({ rid, kind: "asr", status: r.text ? "ok" : "empty", ms: Date.now() - t0, secs, client_ms: Number.isFinite(durMs) ? Math.round(durMs) : null, partial: check.partial, format: ext, hint, bytes: bytes.length, prompt_mode: promptMode });
    return jsonResponse({ text: r.text, empty: !r.text, hint, duration_s: r.duration, client_duration_s: check.client, partial: check.partial, duration_check: check.status, format: ext, request_id: rid,
      ...(debug ? { debug: r.diag } : {}) }); // structural facts only: prompt mode, hint sent, ILMU's language echo, segment count and span
  } catch (e) {
    await settle(env, id, billed(e) ? estimate : 0, "failed", Date.now() - t0, codeOf(e));
    log({ rid, kind: "asr", status: "failed", ms: Date.now() - t0, upstream: e?.status || 0, code: codeOf(e) });
    throw upstreamError(e, "asr");
  }
}

// ---------- R38 explanation (one model call; the checked list answers alone when the model cannot) ----------
async function handleExplain(request, env, ctx, rid, readBody) {
  const ip = await guard(request, env, "explain");
  const b = await readBody(request);
  // a full minute of fast speech can exceed 1000 characters: accept up to 2000 and REJECT longer text instead of silently cutting it
  const transcript = clean(b?.transcript, 4001);
  if (transcript.length > 2000) throw new ApiError(422, "transcript_too_long", "The text is too long (maximum 2000 characters).");
  if (!transcript || !/[\p{L}\p{N}]/u.test(transcript)) throw new ApiError(422, "empty_transcript", "There is no text to explain.");
  const lang = LANGS.includes(b?.lang) ? b.lang : "en";
  const situation = SITUATIONS.includes(b?.situation) ? b.situation : "other";
  const subject = await identify(request, env, ip);

  let id;
  try { id = await reserve(env, "llm", subject, 1, { rid, lang }); }
  catch (e) {
    if (e instanceof ApiError && e.code.startsWith("voice_quota")) return jsonResponse({ ...glossaryOnly(transcript, lang), degraded: ["quota"], request_id: rid });
    throw e;
  }
  const t0 = Date.now();
  try {
    const out = await explain(env, transcript, lang, situation, { faults: faultsFrom(request, env) });
    await settle(env, id, 1, "ok", Date.now() - t0);
    log({ rid, kind: "explain", status: "ok", ms: Date.now() - t0, n: out.expressions.length });
    return jsonResponse({ ...out, degraded: [], request_id: rid });
  } catch (e) {
    await settle(env, id, billed(e) ? 1 : 0, "failed", Date.now() - t0, codeOf(e));
    log({ rid, kind: "explain", status: "glossary_only", ms: Date.now() - t0, upstream: e?.status || 0, code: codeOf(e) });
    return jsonResponse({ ...glossaryOnly(transcript, lang), degraded: ["glossary_only"], request_id: rid });
  }
}

// ---------- R39 Speak-For-Me ----------
const RANK = { ok: 0, review: 1, mismatch: 2 };
async function handleSpeak(request, env, ctx, rid, readBody) {
  const ip = await guard(request, env, "speak");
  const b = await readBody(request);
  if (typeof b?.text === "string" && b.text.trim().length > 300) throw new ApiError(422, "invalid_request", "The text is too long (maximum 300 characters).");
  const text = clean(b?.text, 300);
  if (!text || !/[\p{L}\p{N}]/u.test(text)) throw new ApiError(422, "empty_text", "Please type what you want to say.");
  const style = STYLES.includes(b?.style) ? b.style : "natural";
  const lang = LANGS.includes(b?.lang) ? b.lang : "en";
  const situation = SPEAK_SITUATIONS.includes(b?.situation) ? b.situation : "other";
  const subject = await identify(request, env, ip);
  const faults = faultsFrom(request, env);

  const id = await reserve(env, "llm", subject, 1, { rid, lang });
  const t0 = Date.now();
  let first;
  try {
    first = await speakOnce(env, text, style, lang, situation, { faults });
    await settle(env, id, 1, first.result.check.status, Date.now() - t0);
  } catch (e) {
    await settle(env, id, billed(e) ? 1 : 0, "failed", Date.now() - t0, codeOf(e));
    log({ rid, kind: "speak", status: "failed", ms: Date.now() - t0, upstream: e?.status || 0, code: codeOf(e) });
    throw upstreamError(e, "speak");
  }
  let result = first.result, attempts = 1;
  if (result.check.status === "mismatch") { // one corrective retry, only if the user still has quota for it
    let id2 = null;
    try { id2 = await reserve(env, "llm", subject, 1, { rid, lang }); } catch { id2 = null; }
    if (id2 != null) {
      const t1 = Date.now();
      try {
        const r2 = await regenerate(env, text, first, { faults });
        await settle(env, id2, 1, r2.check.status, Date.now() - t1);
        attempts = 2;
        if (r2.malay && (RANK[r2.check.status] < RANK[result.check.status] || (r2.check.status === result.check.status && r2.check.issues.length < result.check.issues.length))) result = r2;
      } catch (e) { await settle(env, id2, billed(e) ? 1 : 0, "failed", Date.now() - t1, codeOf(e)); }
    }
  }
  log({ rid, kind: "speak", status: result.check.status, ms: Date.now() - t0, attempts });
  if (!result.malay) throw new ApiError(503, "speak_unavailable", "This voice feature is temporarily unavailable. Please try again.", { "Retry-After": "10" });
  return jsonResponse({ malay: result.malay, intent: result.intent, check: result.check, style, attempts, request_id: rid });
}

// ---------- R40 text to speech (user-triggered only) ----------
function audioResponse(buf, cache) {
  return new Response(buf, { status: 200, headers: secureHeaders(new Headers({ "content-type": "audio/mpeg", "cache-control": "no-store", "x-voice-cache": cache })) });
}
async function handleTts(request, env, ctx, rid, readBody) {
  const ip = await guard(request, env, "tts");
  const b = await readBody(request);
  const text = clean(b?.text, TTS_MAX_CHARS + 1).replace(/\s+/g, " ");
  if (!text || !/\p{L}/u.test(text)) throw new ApiError(422, "empty_text", "There is no text to speak.");
  if (text.length > TTS_MAX_CHARS) throw new ApiError(422, "invalid_request", "The text is too long (maximum 300 characters).");
  if (/[㐀-鿿]/.test(text)) throw new ApiError(422, "not_malay", "Only Malay text can be played. Press Make it again."); // the voice is Malay-only: Chinese text comes out as gibberish
  if (env.VOICE_TTS === "0") throw new ApiError(503, "tts_disabled", "Spoken audio is switched off. Use Show text instead.");
  const subject = await identify(request, env, ip);

  const hit = await cachedAudio(env, text); // a repeated phrase costs nothing
  if (hit) { log({ rid, kind: "tts", status: "cached", chars: text.length }); return audioResponse(hit, "hit"); }
  const id = await reserve(env, "tts", subject, text.length, { rid, lang: "ms" });
  const t0 = Date.now();
  try {
    const buf = await synthesize(env, text, { faults: faultsFrom(request, env) });
    await settle(env, id, text.length, "ok", Date.now() - t0);
    ctx.waitUntil(storeAudio(env, text, buf.slice(0)));
    log({ rid, kind: "tts", status: "ok", ms: Date.now() - t0, chars: text.length });
    return audioResponse(buf, "miss");
  } catch (e) {
    await settle(env, id, billed(e) ? text.length : 0, "failed", Date.now() - t0, codeOf(e));
    log({ rid, kind: "tts", status: "failed", ms: Date.now() - t0, upstream: e?.status || 0, code: codeOf(e) });
    throw upstreamError(e, "tts");
  }
}

const ROUTES = { "/api/voice/transcribe": handleTranscribe, "/api/voice/explain": handleExplain, "/api/voice/speak": handleSpeak, "/api/voice/tts": handleTts };

export async function handleVoiceRoute(request, env, ctx, rid, path, readBody) {
  // GET /api/voice/config: tells the ?voicedebug=1 page whether the server accepts diagnostics. No ILMU call, no secrets, no quota.
  if (path === "/api/voice/config") {
    if (request.method !== "GET") throw new ApiError(405, "method_not_allowed", "Use GET.", { Allow: "GET" });
    if (!(await checkRate(env, "voicecfg:" + clientIp(request, env), 30, 60000))) throw new ApiError(429, "rate_limited", "Too many requests. Please wait a moment.", { "Retry-After": "20" });
    return jsonResponse({ debug: env.VOICE_DEBUG === "1" });
  }
  const route = ROUTES[path];
  if (!route) throw new ApiError(404, "not_found", "Not found");
  if (request.method !== "POST") throw new ApiError(405, "method_not_allowed", "Use POST.", { Allow: "POST" });
  return route(request, env, ctx, rid, readBody);
}
