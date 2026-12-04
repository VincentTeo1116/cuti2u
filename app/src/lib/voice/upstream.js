// ILMU calls for the voice helper (R37-R40). Kept apart from lib/ilmu.js on purpose: the travel chat keeps its own client and breaker,
// so voice traffic (429s, slow audio) can never push the chat into its fallback mode.
// Policy: short per-call timeout, at most ONE retry and only for 429/5xx (a timed-out audio upload is not re-sent), per-feature breaker.
// Every call asks ILMU not to store the content (X-ILMU-No-Capture: documented for chat completions; for audio it is not documented).
// Error messages never contain request or response content, because errorResponse() logs err.message.
import { createBreaker } from "../breaker.js";
import { UpstreamError } from "../ilmu.js";
import { sleep } from "../http.js";

export const breakers = {
  asr: createBreaker({ threshold: 3, cooldownMs: 60000 }),
  llm: createBreaker({ threshold: 5, cooldownMs: 30000 }),
  tts: createBreaker({ threshold: 3, cooldownMs: 60000 }),
  vision: createBreaker({ threshold: 4, cooldownMs: 60000 }), // the virtual tour guide (src/vision.js)
};

// ILMU's machine-readable error code (e.g. "asr.unreadable_audio", "insufficient_quota"); the body itself is never logged or returned
async function upstreamCode(r) {
  try {
    const d = await r.json();
    const c = d?.error?.code || d?.code || d?.error?.type || "";
    return typeof c === "string" ? c.slice(0, 60) : "";
  } catch { return ""; }
}

// body: FormData / bytes (sent as is) or json (serialised). Returns the Response on 2xx; throws UpstreamError otherwise.
export async function voiceFetch(env, path, { body, json, breaker, name, timeoutMs, retries = 1, retryOnTimeout = false, faults = new Set() }) {
  if (faults.has(name) || faults.has("voice")) throw new UpstreamError("fault:" + name);
  if (!env.ILMU_API_KEY) throw new UpstreamError("not_configured", false);
  if (!breaker.allow()) throw new UpstreamError("circuit_open", false);
  let last = new UpstreamError("unknown");
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const headers = { Authorization: "Bearer " + env.ILMU_API_KEY, "X-ILMU-No-Capture": "true" };
      if (json !== undefined) headers["content-type"] = "application/json";
      const r = await fetch(env.ILMU_BASE + path, { method: "POST", headers, body: json !== undefined ? JSON.stringify(json) : body, signal: ac.signal });
      if (r.ok) { breaker.success(); return r; }
      const retryable = r.status === 429 || r.status >= 500;
      last = new UpstreamError("status " + r.status, retryable, r.status);
      last.code = await upstreamCode(r);
      if (!retryable) {
        if (r.status === 401 || r.status === 403) console.error(JSON.stringify({ level: "error", msg: "ILMU auth rejected for " + name + "; check ILMU_API_KEY" }));
        throw last; // our request or our credit: retrying cannot help, and it must not trip the breaker
      }
      const ra = Number(r.headers.get("retry-after"));
      if (attempt < retries) await sleep(Math.min(Number.isFinite(ra) && ra > 0 ? ra * 1000 : 800, 2000));
    } catch (e) {
      if (e instanceof UpstreamError && !e.retryable) throw e;
      const timedOut = e?.name === "AbortError";
      last = e instanceof UpstreamError ? e : new UpstreamError(timedOut ? "timeout" : "network");
      if (timedOut && !retryOnTimeout) break;
      if (attempt < retries) await sleep(800);
    } finally {
      clearTimeout(timer);
    }
  }
  breaker.failure();
  throw last;
}

// One JSON-mode chat completion; returns the parsed object or throws UpstreamError("bad_json").
export async function chatJsonObject(env, messages, { maxTokens = 900, temperature = 0.2, faults } = {}) {
  const r = await voiceFetch(env, "/chat/completions", {
    json: { model: env.VOICE_CHAT_MODEL || env.CHAT_MODEL, messages, temperature, max_tokens: maxTokens, response_format: { type: "json_object" }, reasoning_effort: "none" },
    breaker: breakers.llm, name: "voice_llm", timeoutMs: 20000, retries: 1, faults,
  });
  let data;
  try { data = await r.json(); } catch { throw new UpstreamError("bad_json", false); }
  const ch = data?.choices?.[0];
  if (ch?.finish_reason === "length") throw new UpstreamError("truncated", false);
  return parseJsonLoose(ch?.message?.content || "");
}

export function parseJsonLoose(s) {
  const txt = String(s).trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try { const o = JSON.parse(txt); if (o && typeof o === "object" && !Array.isArray(o)) return o; } catch { /* try the outermost object below */ }
  const a = txt.indexOf("{"), b = txt.lastIndexOf("}");
  if (a >= 0 && b > a) { try { const o = JSON.parse(txt.slice(a, b + 1)); if (o && typeof o === "object") return o; } catch { /* fall through */ } }
  throw new UpstreamError("bad_json", false);
}
