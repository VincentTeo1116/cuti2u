// Voice quotas (R41), enforced in D1 so they hold across every Worker isolate and Cloudflare location.
// No migration: a reservation is a usage_log row. intent = voice_asr | voice_llm | voice_tts, session = salted hash of the subject,
// n_results = units (audio seconds | model calls | TTS characters), status = reserved -> ok | failed | cached, request_id = the request id.
// Reserve is ONE conditional INSERT: SQLite runs a statement atomically and D1 serialises writes, so two concurrent requests cannot both
// pass a check that only one of them fits into. Settle rewrites the row with the units actually used (0 when ILMU was not billed).
// Days are UTC days (usage_log.ts is CURRENT_TIMESTAMP), so quotas reset at 08:00 Malaysia time.
import { ApiError, shortHash } from "../http.js";

export const KINDS = {
  asr: { intent: "voice_asr", user: "VOICE_ASR_SECONDS_USER", userDef: 600, global: "VOICE_ASR_SECONDS_DAY", globalDef: 7200 },
  llm: { intent: "voice_llm", user: "VOICE_LLM_CALLS_USER", userDef: 80, global: "VOICE_LLM_CALLS_DAY", globalDef: 2000 },
  tts: { intent: "voice_tts", user: "VOICE_TTS_CHARS_USER", userDef: 5000, global: "VOICE_TTS_CHARS_DAY", globalDef: 60000 },
  narrate: { intent: "tour_tts", user: "TOUR_TTS_CHARS_USER", userDef: 12000, global: "TOUR_TTS_CHARS_DAY", globalDef: 150000 }, // tour guide narration, characters spoken (cache hits are free)
  vision: { intent: "tour_vision", user: "TOUR_PHOTOS_USER", userDef: 40, global: "TOUR_PHOTOS_DAY", globalDef: 1500 }, // photos identified (2 vision calls each)
};
export const VOICE_INTENTS = Object.values(KINDS).map((k) => k.intent);

const num = (v, d) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : d; };
export const limitsFor = (env, kind) => ({ user: num(env[KINDS[kind].user], KINDS[kind].userDef), global: num(env[KINDS[kind].global], KINDS[kind].globalDef) });

// IPv6 clients are keyed by their /64, so rotating addresses inside one allocation does not reset a guest's quota
export function ipv6Prefix(ip) {
  const [head, tail] = ip.split("::");
  const h = head ? head.split(":") : [];
  const t = tail !== undefined ? (tail ? tail.split(":") : []) : null;
  const all = t === null ? h : [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t];
  return all.slice(0, 4).map((x) => (x || "0").toLowerCase().replace(/^0+(?=.)/, "")).join(":") + "::/64";
}
// P2: the salt is a Worker secret (HASH_SALT) in production, so a stored hash cannot be matched to an IP by someone who reads this code.
// Without the secret (local runs) the old fixed salt is used.
export const saltOf = (env) => (env && typeof env.HASH_SALT === "string" && env.HASH_SALT.length >= 16 ? env.HASH_SALT : "cuti2u-voice-v1");
// Signed-in users by account (cookies and sessions are never part of the key); guests by IP. Stored only as a short salted hash.
export async function subjectHash(user, ip, env) {
  const key = user ? "u:" + user.id : "ip:" + (ip.includes(":") ? ipv6Prefix(ip) : ip);
  return shortHash(saltOf(env) + "|" + key);
}

// Returns the reservation row id. Throws 429 (this user is out for today) or 503 (the whole service is out, or D1 is down: fail closed).
export async function reserve(env, kind, subject, units, { rid, lang = null } = {}) {
  const k = KINDS[kind], lim = limitsFor(env, kind);
  let res;
  try {
    res = await env.DB.prepare(
      `INSERT INTO usage_log (session, intent, lang, n_results, ms, status, request_id)
       SELECT ?1, ?2, ?3, ?4, 0, 'reserved', ?5
       WHERE (SELECT COALESCE(SUM(n_results), 0) FROM usage_log WHERE ts >= date('now') AND intent = ?2 AND session = ?1) + ?4 <= ?6
         AND (SELECT COALESCE(SUM(n_results), 0) FROM usage_log WHERE ts >= date('now') AND intent = ?2) + ?4 <= ?7`,
    ).bind(subject, k.intent, lang, units, rid || null, lim.user, lim.global).run();
  } catch {
    throw new ApiError(503, "voice_unavailable", "The voice helper is temporarily unavailable.", { "Retry-After": "30" });
  }
  if (res?.meta?.changes === 1) return res.meta.last_row_id;
  // which limit? (one extra read, only on refusal)
  let mine = 0;
  try { mine = (await env.DB.prepare("SELECT COALESCE(SUM(n_results), 0) AS n FROM usage_log WHERE ts >= date('now') AND intent = ? AND session = ?").bind(k.intent, subject).first())?.n || 0; } catch { /* treat as global */ }
  if (mine + units > lim.user) throw new ApiError(429, "voice_quota_user", "You have reached today's limit for this voice feature.", { "Retry-After": "3600" });
  throw new ApiError(503, "voice_quota_global", "The voice helper has reached today's capacity.", { "Retry-After": "3600" });
}

// Never throws: a failed settle leaves the (larger) reserved amount counted, which errs on the safe side.
export async function settle(env, id, units, status, ms = 0, degraded = null) {
  if (id == null) return;
  try {
    await env.DB.prepare("UPDATE usage_log SET n_results = ?, status = ?, ms = ?, degraded = ? WHERE id = ?").bind(Math.max(0, Math.round(units)), status, Math.round(ms), degraded, id).run();
  } catch { /* see above */ }
}
