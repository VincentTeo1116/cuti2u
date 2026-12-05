// Endpoint protection: client IP, rate limit, daily cost cap, same-origin check, admin auth, test-only fault injection.
import { ApiError, safeEqual } from "./http.js";

export function clientIp(request, env) {
  // CF-Connecting-IP is set by Cloudflare and cannot be forged by the caller. The override exists for tests only.
  if (env.APP_ENV === "test" && request.headers.get("x-test-ip")) return request.headers.get("x-test-ip").slice(0, 64);
  return request.headers.get("CF-Connecting-IP") || "unknown";
}

// ----- rate limit: Cloudflare binding when available, otherwise in-isolate sliding window -----
const mem = new Map();
let lastSweep = 0;

export function memLimit(key, limit, windowMs, now = Date.now()) {
  if (now - lastSweep > 60000) { // sweep idle buckets so the map cannot grow without bound
    lastSweep = now;
    for (const [k, v] of mem) if (!v.length || now - v[v.length - 1] > windowMs) mem.delete(k);
  }
  const hits = (mem.get(key) || []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) { mem.set(key, hits); return false; }
  hits.push(now);
  mem.set(key, hits);
  return true;
}

// Both layers must allow the request. Cloudflare's binding is approximate and per-location: a live test showed it let
// 65 rapid requests from one client through, so the in-isolate window is enforced as well (it stops a single client's burst
// that lands on the same instance). If the binding is missing or throws, only the in-memory layer applies.
// S5: a Cloudflare binding has one fixed limit, so each limit class has its own (wrangler.toml): RL_LOW 10/min, RL 15/min, RL_HIGH 60/min.
// The binding nearest above the asked limit is the cross-location backstop; the in-memory window enforces the exact number.
export function bindingFor(env, limit) {
  if (limit <= 10 && env.RL_LOW) return env.RL_LOW;
  if (limit > 15 && env.RL_HIGH) return env.RL_HIGH;
  return env.RL;
}
export async function checkRate(env, key, limit = 15, windowMs = 60000) {
  let bindingOk = true;
  const rl = bindingFor(env, limit);
  if (rl && typeof rl.limit === "function") {
    try { bindingOk = (await rl.limit({ key })).success; } catch { /* in-memory layer still applies */ }
  }
  const memOk = memLimit(key, limit, windowMs);
  return bindingOk && memOk;
}

// ----- daily cost cap: protects the ILMU credits from abuse -----
let capCache = { at: 0, n: 0 };
export async function dailyCapReached(env) {
  const cap = Number(env.DAILY_CAP || 5000);
  if (Date.now() - capCache.at > 30000) {
    try {
      // voice rows (quota reservations, R41) have their own D1 quotas and must not use up the chat's cap
      const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM usage_log WHERE ts >= date('now') AND (intent IS NULL OR intent NOT IN ('voice_asr', 'voice_llm', 'voice_tts', 'tour_vision', 'tour_tts'))").first();
      capCache = { at: Date.now(), n: r?.n || 0 };
    } catch { return false; } // if we cannot count, do not block users
  }
  return capCache.n >= cap;
}

// ----- same-origin check (the API is only meant to be called by our own page) -----
export function originOk(request, env) {
  const o = request.headers.get("Origin");
  if (!o) return true; // non-browser clients; they are still rate limited
  try { if (new URL(o).host === new URL(request.url).host) return true; } catch { return false; }
  return (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean).includes(o);
}

// ----- admin auth for /api/stats: bearer token from a secret; disabled (404) when no secret is set -----
export async function requireAdmin(request, env) {
  if (!env.ADMIN_TOKEN) throw new ApiError(404, "not_found", "Not found");
  const m = /^Bearer (.+)$/.exec(request.headers.get("authorization") || "");
  if (!m || !(await safeEqual(m[1], env.ADMIN_TOKEN))) throw new ApiError(401, "unauthorized", "Authentication required");
}

// ----- fault injection, honoured ONLY when APP_ENV=test (never set in production) -----
export function faultsFrom(request, env) {
  if (env.APP_ENV !== "test") return new Set();
  return new Set((request.headers.get("x-fault") || "").split(",").map((s) => s.trim()).filter(Boolean));
}
