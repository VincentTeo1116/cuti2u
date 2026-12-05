// Google sign-in (authorization code + PKCE), cookie sessions, profile, synced chats, account deletion. R26-R29.
// Secrets: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET are Worker secrets. Sessions: only the SHA-256 of the token is stored.
import { ApiError, jsonResponse, secureHeaders, newId } from "./lib/http.js";
import { clientIp, checkRate, memLimit, originOk } from "./lib/guard.js";
import { ALLERGENS } from "./lib/validate.js";
import { enforcing } from "./lib/turnstile.js";
import { cleanName, sanitizeLang, sanitizeStyle } from "./lib/style.js";

const COOKIE = "cuti2u_sid";
const SESSION_DAYS = 30;
const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const rand = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));
export async function sha256hex(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(s)));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const sha256b64url = async (s) => b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))));

export function readCookie(request, name = COOKIE) {
  const m = (request.headers.get("cookie") || "").split(/;\s*/).find((c) => c.startsWith(name + "="));
  return m ? m.slice(name.length + 1) : null;
}

function cookieHeader(request, value, maxAge) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${COOKIE}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`;
}

// ---- who is calling? null when anonymous or the session is expired ----
export async function getUser(request, env) {
  const tok = readCookie(request);
  if (!tok || !/^[A-Za-z0-9_-]{20,80}$/.test(tok)) return null;
  try {
    const row = await env.DB.prepare(
      "SELECT u.id, u.email, u.name, u.profile, p.picture_url FROM sessions s JOIN users u ON u.id = s.user_id LEFT JOIN user_profile_pictures p ON p.user_id = u.id WHERE s.id_hash = ? AND s.expires_at > datetime('now')",
    ).bind(await sha256hex(tok)).first();
    return row ? { id: row.id, email: row.email, name: row.name, picture: row.picture_url || null, profile: parseProfile(row.profile) } : null;
  } catch { return null; } // database trouble means "not signed in", never "signed in"
}

export async function requireUser(request, env) {
  const u = await getUser(request, env);
  if (!u) throw new ApiError(401, "auth_required", "Please sign in to continue.");
  return u;
}

// Cookie-authenticated writes: same-origin Origin check plus a custom header a cross-site form or image cannot send (CSRF).
export function csrfOk(request, env) {
  if (!originOk(request, env)) throw new ApiError(403, "forbidden_origin", "Requests from this origin are not allowed.");
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return;
  if (request.headers.get("x-requested-with") !== "cuti2u") throw new ApiError(403, "csrf", "Missing request header.");
}

async function createSession(request, env, userId) {
  const tok = rand(32);
  await env.DB.prepare("DELETE FROM sessions WHERE expires_at < datetime('now')").run().catch(() => {});
  await env.DB.prepare("INSERT INTO sessions (id_hash, user_id, expires_at) VALUES (?, ?, datetime('now', ?))")
    .bind(await sha256hex(tok), userId, `+${SESSION_DAYS} days`).run();
  return cookieHeader(request, tok, SESSION_DAYS * 86400);
}

export function parseProfile(raw) {
  try { return sanitizeProfile(JSON.parse(raw || "{}")); } catch { return sanitizeProfile({}); }
}
const HOME_STATES = ["JHR", "KDH", "KTN", "KUL", "LBN", "MLK", "NSN", "PHG", "PJY", "PLS", "PNG", "PRK", "SBH", "SGR", "SWK", "TRG"];
export function sanitizeProfile(p) {
  const o = p && typeof p === "object" ? p : {};
  return {
    halal: o.halal === true,
    vegetarian: o.vegetarian === true,
    allergens: Array.isArray(o.allergens) ? [...new Set(o.allergens.filter((a) => ALLERGENS.includes(a)))] : [],
    lang: sanitizeLang(o.lang),
    name: cleanName(o.name),
    style: sanitizeStyle(o.style),
    use_style: o.use_style !== false,
    setup: o.setup === "done" || o.setup === "skipped" ? o.setup : null,
    home: HOME_STATES.includes(o.home) ? o.home : null, // home state code only (long weekends); never a location
  };
}

function cleanPicture(value) {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || !/^(?:[a-z0-9-]+\.)*googleusercontent\.com$/i.test(url.hostname)) return null;
    return url.href;
  } catch { return null; }
}

async function upsertUser(env, { sub, email, name, picture }) {
  const found = await env.DB.prepare("SELECT id FROM users WHERE google_sub = ?").bind(sub).first();
  let id;
  if (found) {
    await env.DB.prepare("UPDATE users SET email = ?, name = ?, last_login = datetime('now') WHERE id = ?").bind(email, name, found.id).run();
    id = found.id;
  } else {
    id = newId();
    await env.DB.prepare("INSERT INTO users (id, google_sub, email, name, profile, last_login) VALUES (?,?,?,?,?,datetime('now'))")
      .bind(id, sub, email, name, JSON.stringify(sanitizeProfile({}))).run();
  }
  const safePicture = cleanPicture(picture);
  if (safePicture) {
    await env.DB.prepare("INSERT INTO user_profile_pictures (user_id, picture_url) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET picture_url = excluded.picture_url")
      .bind(id, safePicture).run();
  }
  return id;
}

const safeReturn = (p) => (typeof p === "string" && /^\/[A-Za-z0-9\-._~/?=&%]*$/.test(p) && !p.startsWith("//") ? p : "/");
const redirect = (location, extra = []) => {
  const h = secureHeaders(new Headers({ Location: location, "cache-control": "no-store" }));
  for (const c of extra) h.append("Set-Cookie", c);
  return new Response(null, { status: 302, headers: h });
};

// ---- GET /api/auth/google/start ----
async function googleStart(request, env) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) throw new ApiError(503, "auth_unavailable", "Sign-in is not configured yet.");
  if (!(await checkRate(env, "auth:" + clientIp(request, env), 10, 60000))) throw new ApiError(429, "rate_limited", "Too many attempts. Please wait a moment.", { "Retry-After": "30" });
  const url = new URL(request.url);
  const state = rand(24), nonce = rand(16), verifier = rand(48);
  await env.DB.prepare("DELETE FROM oauth_tx WHERE expires_at < datetime('now')").run().catch(() => {});
  await env.DB.prepare("INSERT INTO oauth_tx (state_hash, verifier, nonce, return_to, expires_at) VALUES (?,?,?,?,datetime('now','+10 minutes'))")
    .bind(await sha256hex(state), verifier, nonce, safeReturn(url.searchParams.get("return_to"))).run();
  const q = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID, redirect_uri: url.origin + "/api/auth/google/callback", response_type: "code",
    scope: "openid email profile", state, nonce, code_challenge: await sha256b64url(verifier), code_challenge_method: "S256", prompt: "select_account",
  });
  return redirect("https://accounts.google.com/o/oauth2/v2/auth?" + q);
}

// ---- GET /api/auth/google/callback ----
async function googleCallback(request, env) {
  const url = new URL(request.url);
  const fail = (code) => redirect("/?auth_error=" + code);
  if (url.searchParams.get("error")) return fail("denied");
  const code = url.searchParams.get("code"), state = url.searchParams.get("state");
  if (!code || !state || state.length > 200) return fail("invalid");
  let tx;
  try {
    const h = await sha256hex(state);
    tx = await env.DB.prepare("SELECT verifier, nonce, return_to FROM oauth_tx WHERE state_hash = ? AND expires_at > datetime('now')").bind(h).first();
    await env.DB.prepare("DELETE FROM oauth_tx WHERE state_hash = ?").bind(h).run(); // single use
  } catch { return fail("unavailable"); }
  if (!tx) return fail("expired");
  let claims;
  try {
    const r = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: url.origin + "/api/auth/google/callback", grant_type: "authorization_code", code_verifier: tx.verifier }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return fail("exchange");
    const { id_token } = await r.json();
    claims = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(id_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))));
  } catch { return fail("unavailable"); }
  // The token came straight from Google over TLS in exchange for our one-time code, so signature checking is not needed; claims still are.
  const okIss = claims.iss === "https://accounts.google.com" || claims.iss === "accounts.google.com";
  if (!okIss || claims.aud !== env.GOOGLE_CLIENT_ID || claims.nonce !== tx.nonce || !(claims.exp * 1000 > Date.now()) || !claims.sub) return fail("invalid");
  if (claims.email && claims.email_verified === false) return fail("email_unverified");
  const userId = await upsertUser(env, { sub: String(claims.sub), email: String(claims.email || "").slice(0, 200), name: String(claims.name || "").slice(0, 100), picture: claims.picture });
  return redirect(safeReturn(tx.return_to), [await createSession(request, env, userId)]);
}

// ---- POST /api/auth/test-login: ONLY when APP_ENV=test (never set in production) ----
async function testLogin(request, env, readBody) {
  if (env.APP_ENV !== "test") throw new ApiError(404, "not_found", "Not found");
  const b = await readBody(request);
  const sub = String(b?.sub || "").slice(0, 64);
  if (!sub) throw new ApiError(422, "invalid_request", "sub is required.");
  const userId = await upsertUser(env, { sub: "test:" + sub, email: String(b.email || sub + "@example.test").slice(0, 200), name: String(b.name || sub).slice(0, 100), picture: b.picture });
  const h = secureHeaders(new Headers({ "content-type": "application/json", "cache-control": "no-store" }));
  h.append("Set-Cookie", await createSession(request, env, userId));
  return new Response(JSON.stringify({ ok: true, user_id: userId }), { status: 200, headers: h });
}

// ---- profile, chats, delete account ----
const CHAT_ID = /^[A-Za-z0-9_-]{4,40}$/;
const MAX_CHATS = 50, MAX_MSGS = 200, MAX_CHAT_BYTES = 200000;
// the request body limit for chat sync: 200 000 characters of text, up to 3 bytes each in UTF-8 (Chinese), plus JSON overhead
const CHAT_BODY_MAX = 640000;

function cleanChat(b, id) {
  if (!b || typeof b !== "object" || !Array.isArray(b.messages)) throw new ApiError(422, "invalid_request", "messages must be an array.");
  if (b.messages.length > MAX_MSGS) throw new ApiError(413, "payload_too_large", `A chat can hold at most ${MAX_MSGS} messages.`);
  const messages = b.messages.map((m) => {
    if (!m || typeof m !== "object" || !["user", "assistant"].includes(m.role) || typeof m.content !== "string") throw new ApiError(422, "invalid_request", "Each message needs a role and text content.");
    return { role: m.role, content: m.content.slice(0, 8000) };
  });
  const data = JSON.stringify(messages);
  if (data.length > MAX_CHAT_BYTES) throw new ApiError(413, "payload_too_large", "This chat is too large to sync.");
  const updated = Number.isFinite(Number(b.updated)) ? Math.floor(Number(b.updated)) : Date.now();
  return { id, title: String(b.title ?? "").slice(0, 120), n: messages.length, updated, data };
}

export async function handleAuthRoute(request, env, path, readBody) {
  const method = request.method;
  const need = (m) => { if (method !== m) throw new ApiError(405, "method_not_allowed", `Use ${m}.`, { Allow: m }); };

  if (path === "/api/auth/google/start") { need("GET"); return await googleStart(request, env); }
  if (path === "/api/auth/google/callback") { need("GET"); return await googleCallback(request, env); }
  if (path === "/api/auth/test-login") { need("POST"); csrfOk(request, env); return await testLogin(request, env, readBody); }

  if (path === "/api/auth/logout") {
    need("POST"); csrfOk(request, env);
    const tok = readCookie(request);
    if (tok) await env.DB.prepare("DELETE FROM sessions WHERE id_hash = ?").bind(await sha256hex(tok)).run().catch(() => {});
    const h = secureHeaders(new Headers({ "content-type": "application/json", "cache-control": "no-store" }));
    h.append("Set-Cookie", cookieHeader(request, "", 0));
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: h });
  }

  if (path === "/api/me") {
    if (method === "DELETE") { // R29: remove the account and everything that belongs to it
      csrfOk(request, env);
      const u = await requireUser(request, env);
      await env.DB.batch([
        env.DB.prepare("DELETE FROM trip_order WHERE trip_id IN (SELECT id FROM trips WHERE user_id = ?)").bind(u.id),
        env.DB.prepare("DELETE FROM trip_meta WHERE trip_id IN (SELECT id FROM trips WHERE user_id = ?)").bind(u.id),
        env.DB.prepare("DELETE FROM trip_places WHERE trip_id IN (SELECT id FROM trips WHERE user_id = ?)").bind(u.id),
        env.DB.prepare("DELETE FROM trips WHERE user_id = ?").bind(u.id),
        env.DB.prepare("DELETE FROM trip_shares WHERE user_id = ?").bind(u.id),
        env.DB.prepare("DELETE FROM shares WHERE id IN (SELECT share_id FROM share_owners WHERE user_id = ?)").bind(u.id), // P1: chat links go too
        env.DB.prepare("DELETE FROM share_owners WHERE user_id = ?").bind(u.id),
        env.DB.prepare("DELETE FROM user_chats WHERE user_id = ?").bind(u.id),
        env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(u.id),
        env.DB.prepare("DELETE FROM user_profile_pictures WHERE user_id = ?").bind(u.id),
        env.DB.prepare("DELETE FROM users WHERE id = ?").bind(u.id),
      ]);
      const h = secureHeaders(new Headers({ "content-type": "application/json", "cache-control": "no-store" }));
      h.append("Set-Cookie", cookieHeader(request, "", 0));
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: h });
    }
    need("GET");
    const u = await getUser(request, env);
    return jsonResponse(u ? { signed_in: true, user: { id: u.id, name: u.name, email: u.email, picture: u.picture }, profile: u.profile, login_required: env.REQUIRE_LOGIN === "1" } : { signed_in: false, login_required: env.REQUIRE_LOGIN === "1", human_required: enforcing(request, env), turnstile_sitekey: enforcing(request, env) ? env.TURNSTILE_SITEKEY : undefined });
  }

  // P1: the signed-in user's live links (chat and trip), newest first, so they can be removed
  if (path === "/api/me/shares") {
    need("GET");
    const u = await requireUser(request, env);
    const [c, t] = await Promise.all([
      env.DB.prepare("SELECT o.share_id AS id, o.title, s.created_at, s.expires_at FROM share_owners o JOIN shares s ON s.id = o.share_id WHERE o.user_id = ? AND s.expires_at > datetime('now') ORDER BY s.created_at DESC LIMIT 100").bind(u.id).all(),
      env.DB.prepare("SELECT id, data, created_at, expires_at FROM trip_shares WHERE user_id = ? AND expires_at > datetime('now') ORDER BY created_at DESC LIMIT 100").bind(u.id).all(),
    ]);
    const name = (d) => { try { return String(JSON.parse(d).name || "").slice(0, 120); } catch { return ""; } };
    return jsonResponse({
      chats: c.results.map((r) => ({ id: r.id, title: r.title || "", created_at: r.created_at, expires_at: r.expires_at })),
      trips: t.results.map((r) => ({ id: r.id, title: name(r.data), created_at: r.created_at, expires_at: r.expires_at })),
    }, 200, { "cache-control": "no-store" });
  }

  if (path === "/api/me/profile") {
    if (method === "PUT") {
      csrfOk(request, env);
      const u = await requireUser(request, env);
      const p = sanitizeProfile(await readBody(request));
      await env.DB.prepare("UPDATE users SET profile = ? WHERE id = ?").bind(JSON.stringify(p), u.id).run();
      return jsonResponse({ profile: p });
    }
    need("GET");
    return jsonResponse({ profile: (await requireUser(request, env)).profile });
  }

  if (path === "/api/chats") {
    need("GET");
    const u = await requireUser(request, env);
    const r = await env.DB.prepare("SELECT id, title, n, updated FROM user_chats WHERE user_id = ? ORDER BY updated DESC").bind(u.id).all();
    return jsonResponse({ chats: r.results });
  }
  if (path.startsWith("/api/chats/")) {
    const id = path.slice("/api/chats/".length);
    if (!CHAT_ID.test(id)) throw new ApiError(404, "not_found", "Chat not found.");
    if (method === "GET") {
      const u = await requireUser(request, env);
      const row = await env.DB.prepare("SELECT id, title, n, updated, data FROM user_chats WHERE user_id = ? AND id = ?").bind(u.id, id).first();
      if (!row) throw new ApiError(404, "not_found", "Chat not found.");
      return jsonResponse({ id: row.id, title: row.title, updated: row.updated, messages: JSON.parse(row.data) });
    }
    if (method === "PUT") {
      csrfOk(request, env);
      const u = await requireUser(request, env);
      if (!memLimit("chatsync:" + u.id, 120, 60000)) throw new ApiError(429, "rate_limited", "Too many requests. Please wait a moment.", { "Retry-After": "15" });
      const c = cleanChat(await readBody(request, CHAT_BODY_MAX), id);
      const have = await env.DB.prepare("SELECT updated FROM user_chats WHERE user_id = ? AND id = ?").bind(u.id, id).first();
      if (!have) {
        const cnt = await env.DB.prepare("SELECT COUNT(*) AS n FROM user_chats WHERE user_id = ?").bind(u.id).first();
        if ((cnt?.n || 0) >= MAX_CHATS) throw new ApiError(409, "limit_reached", `You can sync at most ${MAX_CHATS} chats. Delete an old one first.`);
      } else if (have.updated > c.updated) {
        return jsonResponse({ ok: true, stale: true, updated: have.updated }); // last write wins: a newer copy exists, keep it
      }
      await env.DB.prepare("INSERT INTO user_chats (user_id, id, title, n, updated, data) VALUES (?,?,?,?,?,?) ON CONFLICT(user_id, id) DO UPDATE SET title=excluded.title, n=excluded.n, updated=excluded.updated, data=excluded.data")
        .bind(u.id, id, c.title, c.n, c.updated, c.data).run();
      return jsonResponse({ ok: true, stale: false, updated: c.updated });
    }
    if (method === "DELETE") {
      csrfOk(request, env);
      const u = await requireUser(request, env);
      await env.DB.prepare("DELETE FROM user_chats WHERE user_id = ? AND id = ?").bind(u.id, id).run();
      return jsonResponse({ ok: true });
    }
    throw new ApiError(405, "method_not_allowed", "Use GET, PUT or DELETE.", { Allow: "GET, PUT, DELETE" });
  }
  throw new ApiError(404, "not_found", "Not found");
}
