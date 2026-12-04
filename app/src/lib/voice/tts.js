// Text to speech through ILMU TTS (R40). Only ever called when the user presses Play; Show Text never depends on it.
// The voice and speed are fixed by configuration (TTS_VOICE / TTS_SPEED) and chosen by the listening test, not by the user.
// Repeated phrases are served from the Cloudflare edge cache for up to 24 h so they cost nothing; the cache key is a SHA-256 of
// model|voice|speed|text, so the key does not reveal the text. (On some setups the Cache API is a no-op; then nothing is cached.)
import { UpstreamError } from "../ilmu.js";
import { voiceFetch, breakers } from "./upstream.js";

export const TTS_MAX_CHARS = 300;
const CACHE_HOST = "https://voice-cache.cuti2u.internal/tts/";

export function ttsSettings(env) {
  const speed = Number(env.TTS_SPEED || 1);
  return { model: env.TTS_MODEL || "ilmu-tts-v2.1", voice: /^voice_[1-5]$/.test(env.TTS_VOICE || "") ? env.TTS_VOICE : "voice_1", speed: Number.isFinite(speed) && speed >= 0.8 && speed <= 1.2 ? speed : 1 };
}

async function cacheKey(env, text, language = "ms") {
  const s = ttsSettings(env);
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${s.model}|${s.voice}|${s.speed}|${language}|${text}`));
  return new Request(CACHE_HOST + [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join(""));
}

export async function cachedAudio(env, text, language = "ms") {
  if (env.APP_ENV === "test" || typeof caches === "undefined") return null;
  try { const r = await caches.default.match(await cacheKey(env, text, language)); return r ? await r.arrayBuffer() : null; } catch { return null; }
}
export async function storeAudio(env, text, buf, language = "ms") {
  if (env.APP_ENV === "test" || typeof caches === "undefined") return;
  try { await caches.default.put(await cacheKey(env, text, language), new Response(buf, { headers: { "content-type": "audio/mpeg", "cache-control": "public, max-age=86400" } })); } catch { /* caching is optional */ }
}

// language: ms (the voice helper) or en / zh (the tour guide reads our place text in the user's language; checked by ASR round trip)
export async function synthesize(env, text, { faults, language = "ms" } = {}) {
  const s = ttsSettings(env);
  const r = await voiceFetch(env, "/audio/speech", {
    json: { model: s.model, input: text, voice: s.voice, language: ["ms", "en", "zh"].includes(language) ? language : "ms", response_format: "mp3", speed: s.speed },
    breaker: breakers.tts, name: "tts", timeoutMs: Number(env.TTS_TIMEOUT_MS || 20000), retries: 1, faults,
  });
  const type = (r.headers.get("content-type") || "").toLowerCase();
  if (type.includes("json")) throw new UpstreamError("tts_not_audio", false);
  const buf = await r.arrayBuffer();
  if (buf.byteLength < 200) throw new UpstreamError("tts_empty", false);
  return buf;
}
