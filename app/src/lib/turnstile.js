// Cloudflare Turnstile: canonical server-side siteverify + a short signed "human pass" cookie. Guests only (signed-in users already have a Google identity).
// The browser never calls siteverify. The secret (TURNSTILE_SECRET) is a Worker secret.
import { ApiError, safeEqual } from "./http.js";
import { clientIp } from "./guard.js";
import { ipv6Prefix } from "./voice/quota.js";

export const ACTION = "chat";                 // must match the action the widget was rendered with
export const PASS_COOKIE = "cuti2u_hp";
export const PASS_SECONDS = 30 * 60;
const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

// Enforcement is on when the secret exists. In APP_ENV=test it stays off unless the request opts in with x-turnstile-enforce: 1,
// so the existing automated suites keep working while the dedicated tests can still exercise the real thing.
export function enforcing(request, env) {
  if (!env.TURNSTILE_SECRET || !env.TURNSTILE_SITEKEY) return false;
  if (env.APP_ENV === "test") return request.headers.get("x-turnstile-enforce") === "1";
  return true;
}

// ---- siteverify. Fails CLOSED: anything other than an explicit, matching success is a rejection. ----
export async function verifyToken(env, token, { ip, host, fetchFn = fetch } = {}) {
  if (typeof token !== "string" || !token || token.length > 2048) return { ok: false, reason: "bad_token", codes: [] };
  let data;
  try {
    const res = await fetchFn(SITEVERIFY, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip && ip !== "unknown" ? ip : undefined }),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return { ok: false, reason: "unavailable", codes: [] };
    data = await res.json();
  } catch { return { ok: false, reason: "unavailable", codes: [] }; }
  const codes = Array.isArray(data["error-codes"]) ? data["error-codes"].map(String).slice(0, 8) : [];
  if (data.success !== true) return { ok: false, reason: "rejected", codes };
  if (data.action !== ACTION) return { ok: false, reason: "wrong_action", codes };
  const okHost = data.hostname === host || (env.APP_ENV === "test" && LOCAL_HOSTS.includes(data.hostname)); // localhost is only ever accepted in test mode
  if (!okHost) return { ok: false, reason: "wrong_hostname", codes };
  return { ok: true, codes: [] };
}

// ---- human pass: "<expiry>.<hmac>" in an HttpOnly cookie; the HMAC key is derived from the Turnstile secret ----
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
async function sign(env, text) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.TURNSTILE_SECRET + "|human-pass-v1"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)));
}
// S4: the pass is signed together with the client's network (IPv4 address, or IPv6 /64 so privacy address changes do not log a guest out),
// so a solved check copied to another machine is worthless there. A phone that moves from Wi-Fi to mobile data is simply asked again.
export const clientKey = (ip) => (!ip || ip === "unknown" ? "unknown" : ip.includes(":") ? ipv6Prefix(ip) : ip);
export async function makePass(env, nowMs = Date.now(), ip = "") {
  const exp = Math.floor(nowMs / 1000) + PASS_SECONDS;
  return `${exp}.${await sign(env, exp + "|" + clientKey(ip))}`;
}
export async function passValid(env, value, nowMs = Date.now(), ip = "") {
  const m = /^(\d{9,12})\.([a-f0-9]{64})$/.exec(value || "");
  if (!m || Number(m[1]) * 1000 < nowMs) return false;
  return safeEqual(m[2], await sign(env, m[1] + "|" + clientKey(ip)));
}
export function passCookie(request, value, maxAge = PASS_SECONDS) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${PASS_COOKIE}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`;
}
export function readPass(request) {
  const m = (request.headers.get("cookie") || "").split(/;\s*/).find((c) => c.startsWith(PASS_COOKIE + "="));
  return m ? m.slice(PASS_COOKIE.length + 1) : null;
}

// Used by the chat handler: a guest needs a valid pass when enforcement is on.
export async function requireHuman(request, env, user) {
  if (user || !enforcing(request, env)) return;
  if (!(await passValid(env, readPass(request), Date.now(), clientIp(request, env)))) throw new ApiError(403, "human_check_required", "Please complete the quick human check, then send your message again.");
}
