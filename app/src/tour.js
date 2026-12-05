// Virtual tour guide endpoint (R43). POST /api/tour/identify, multipart: image (jpeg/png/webp, <= 1.5 MB), lat, lng (optional), lang.
//   -> { status: "match" | "confirm" | "choose" | "unknown", places: [card items, each with nearby: up to 3 cards a short walk away], guess: { place, text_seen, description } | null,
//        located: bool, request_id }
// Same layers as the voice helper: csrfOk -> rate limit -> login / Turnstile -> input checks -> ATOMIC D1 quota -> ILMU -> settle.
// The photo lives only in this request's memory: it is never stored or logged (logs carry the request id, status, timing and counts).
import { ApiError, jsonResponse, secureHeaders } from "./lib/http.js";
import { clientIp, checkRate, memLimit, faultsFrom } from "./lib/guard.js";
import { csrfOk, getUser } from "./auth.js";
import { requireHuman } from "./lib/turnstile.js";
import { UpstreamError } from "./lib/ilmu.js";
import { reserve, settle, subjectHash } from "./lib/voice/quota.js";
import { synthesize, cachedAudio, storeAudio, TTS_MAX_CHARS } from "./lib/voice/tts.js";
import { sniffImage, shortlist, decide, readPhoto, placeItem, walkable, narration, narrationParts, IMAGE_MAX_BYTES, IMAGE_MIN_BYTES } from "./lib/vision.js";

const LANGS = ["en", "ms", "zh"];
const log = (o) => console.log(JSON.stringify({ tour: true, ...o }));
const billed = (e) => e instanceof UpstreamError && !e.status && !["circuit_open", "not_configured", "network"].includes(e.message) && !e.message.startsWith("fault:");

function upstreamError(e) {
  if (e instanceof ApiError) return e;
  const st = e?.status || 0, code = e?.code || "", msg = String(e?.message || "");
  if (msg === "not_configured") return new ApiError(503, "tour_not_configured", "The tour guide is not configured on this server.");
  if (st === 402 || code === "insufficient_quota") return new ApiError(503, "provider_quota", "The photo service has run out of credit for now.", { "Retry-After": "3600" });
  if (st === 429) return new ApiError(429, "provider_busy", "The photo service is busy. Please try again shortly.", { "Retry-After": "20" });
  if (st >= 400 && st < 500) return new ApiError(422, "unreadable_image", "We could not read this photo. Please take another one.");
  return new ApiError(503, "tour_unavailable", "The tour guide is temporarily unavailable. Please try again.", { "Retry-After": "10" });
}

async function handleIdentify(request, env, rid) {
  csrfOk(request, env);
  const ip = clientIp(request, env);
  if (!(await checkRate(env, "tour:" + ip, 12, 60000)) || !memLimit("tour:" + ip, 8, 60000))
    throw new ApiError(429, "rate_limited", "Too many requests. Please wait a moment.", { "Retry-After": "20" });
  if (!(request.headers.get("content-type") || "").toLowerCase().startsWith("multipart/form-data"))
    throw new ApiError(415, "unsupported_media_type", "Content-Type must be multipart/form-data.");
  if (Number(request.headers.get("content-length") || 0) > IMAGE_MAX_BYTES + 65536) throw new ApiError(413, "image_too_large", "This photo is too large.");
  const user = await getUser(request, env);
  if (env.REQUIRE_LOGIN === "1" && !user) throw new ApiError(401, "auth_required", "Please sign in to use cuti2u.");
  await requireHuman(request, env, user); // guests need the short Turnstile pass, exactly as for the chat

  let form;
  try { form = await request.formData(); } catch { throw new ApiError(400, "invalid_form", "The upload could not be read."); }
  const image = form.get("image");
  if (!image || typeof image === "string" || typeof image.arrayBuffer !== "function") throw new ApiError(422, "empty_image", "No photo was received. Please take one again.");
  if (image.size > IMAGE_MAX_BYTES) throw new ApiError(413, "image_too_large", "This photo is too large.");
  if (image.size < IMAGE_MIN_BYTES) throw new ApiError(422, "empty_image", "No photo was received. Please take one again.");
  const bytes = new Uint8Array(await image.arrayBuffer());
  const type = sniffImage(bytes);
  if (!type) throw new ApiError(415, "unsupported_image", "This photo format is not supported. Use a JPEG, PNG or WebP photo.");
  const lat = Number(form.get("lat")), lng = Number(form.get("lng"));
  const located = form.get("lat") != null && form.get("lng") != null && Number.isFinite(lat) && Number.isFinite(lng) && lat >= 0.5 && lat <= 7.7 && lng >= 99 && lng <= 120;
  const lang = LANGS.includes(String(form.get("lang"))) ? String(form.get("lang")) : "en";

  let all;
  try { all = (await env.DB.prepare("SELECT id, name_en, name_ms, name_zh, lat, lng FROM attractions").all()).results; }
  catch { throw new ApiError(503, "tour_unavailable", "The tour guide is temporarily unavailable. Please try again.", { "Retry-After": "10" }); }
  const list = located ? shortlist(all, lat, lng) : [];

  const faults = faultsFrom(request, env);
  let fixture = null;
  if (env.APP_ENV === "test" && request.headers.get("x-test-vision")) { try { fixture = JSON.parse(request.headers.get("x-test-vision")); } catch { /* ignored */ } }
  const subject = await subjectHash(user, ip, env);
  const id = await reserve(env, "vision", subject, 1, { rid, lang });
  const t0 = Date.now();
  let read;
  try {
    if (faults.has("vision") || faults.has("voice")) throw new UpstreamError("fault:vision");
    read = await readPhoto(env, bytes, type, list, lang, { faults, fixture });
    await settle(env, id, 1, "ok", Date.now() - t0, read.partial ? "partial" : null);
  } catch (e) {
    await settle(env, id, billed(e) ? 1 : 0, "failed", Date.now() - t0, String(e?.code || e?.message || "error").slice(0, 40));
    log({ rid, status: "failed", ms: Date.now() - t0, upstream: e?.status || 0, code: String(e?.code || e?.message || "").slice(0, 40) });
    throw upstreamError(e);
  }
  const d = decide({ blindPlace: read.blind.place, pickChoice: read.pick.choice, list, all });
  let places = [];
  if (d.ids.length) {
    try {
      const rows = (await env.DB.prepare(`SELECT * FROM attractions WHERE id IN (${d.ids.map(() => "?").join(",")})`).bind(...d.ids).all()).results;
      places = d.ids.map((x) => rows.find((r) => r.id === x)).filter(Boolean).map((r) => {
        const item = placeItem(r, lang);
        if (located) item.dist_km = Math.round(Math.hypot((r.lat - lat) * 111, (r.lng - lng) * 111 * Math.cos((lat * Math.PI) / 180)) * 10) / 10;
        return item;
      });
    } catch { places = []; }
  }
  // "Also within walking distance": up to 3 other listed places a short walk from each candidate, so one snap becomes a small walk
  if (places.length) {
    try {
      const near = places.map((p) => walkable(all, p, places.map((x) => x.id)));
      const ids = [...new Set(near.flat().map((x) => x.id))];
      const rows = ids.length ? (await env.DB.prepare(`SELECT * FROM attractions WHERE id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all()).results : [];
      places.forEach((p, i) => {
        p.nearby = near[i].map((x) => { const r = rows.find((y) => y.id === x.id); return r ? { ...placeItem(r, lang), walk_m: x.walk_m, walk_min: x.walk_min } : null; }).filter(Boolean);
      });
    } catch { places.forEach((p) => { p.nearby = []; }); }
  }
  const status = places.length ? d.status : "unknown";
  log({ rid, status, ms: Date.now() - t0, located, shortlist: list.length, calls: read.calls, bytes: bytes.length, format: type });
  // the model's words are returned only when no listed place matched: the app shows them as an unverified AI guess
  return jsonResponse({ status, places, guess: status === "unknown" || status === "confirm" ? read.blind : null, located, request_id: rid });
}

// Read aloud (R44): POST /api/tour/narrate { id, lang, part } -> audio/mpeg of one part of OUR text for that place, with x-parts (count).
// The client never sends text: the server builds it from the database, so the same place in the same language is the same audio for
// everyone and repeats come from the edge cache for free. Same guards as identify; the quota counts characters actually synthesised.
async function handleNarrate(request, env, ctx, rid) {
  csrfOk(request, env);
  const ip = clientIp(request, env);
  if (!(await checkRate(env, "tourtts:" + ip, 30, 60000)) || !memLimit("tourtts:" + ip, 20, 60000))
    throw new ApiError(429, "rate_limited", "Too many requests. Please wait a moment.", { "Retry-After": "20" });
  if (!(request.headers.get("content-type") || "").toLowerCase().startsWith("application/json")) throw new ApiError(415, "unsupported_media_type", "Content-Type must be application/json.");
  if (Number(request.headers.get("content-length") || 0) > 2048) throw new ApiError(413, "payload_too_large", "Request too large.");
  let b;
  try { b = await request.json(); } catch { throw new ApiError(400, "invalid_json", "Request body must be valid JSON."); }
  const id = typeof b?.id === "string" && /^[a-z0-9-]{3,40}$/.test(b.id) ? b.id : null;
  const lang = LANGS.includes(b?.lang) ? b.lang : "en";
  const part = Number.isInteger(b?.part) && b.part >= 0 && b.part < 10 ? b.part : 0;
  if (!id) throw new ApiError(422, "invalid_request", "Unknown place.");
  if (env.VOICE_TTS === "0") throw new ApiError(503, "tts_disabled", "Spoken audio is switched off.");
  const user = await getUser(request, env);
  if (env.REQUIRE_LOGIN === "1" && !user) throw new ApiError(401, "auth_required", "Please sign in to use cuti2u.");
  await requireHuman(request, env, user);

  let row;
  try { row = await env.DB.prepare("SELECT id, name_en, name_ms, name_zh, desc_en, desc_ms, desc_zh, history_note FROM attractions WHERE id = ?").bind(id).first(); }
  catch { throw new ApiError(503, "tour_unavailable", "The tour guide is temporarily unavailable. Please try again.", { "Retry-After": "10" }); }
  if (!row) throw new ApiError(404, "not_found", "Unknown place.");
  const parts = narrationParts(narration(row, lang), TTS_MAX_CHARS);
  if (!parts.length || part >= parts.length) throw new ApiError(422, "empty_text", "There is nothing to read for this place.");
  const text = parts[part];
  const send = (buf, cache) => new Response(buf, { status: 200, headers: secureHeaders(new Headers({ "content-type": "audio/mpeg", "cache-control": "no-store", "x-parts": String(parts.length), "x-voice-cache": cache, "x-request-id": rid })) });

  const hit = await cachedAudio(env, text, lang);
  if (hit) { log({ rid, kind: "narrate", status: "cached", chars: text.length }); return send(hit, "hit"); }
  const subject = await subjectHash(user, ip, env);
  const qid = await reserve(env, "narrate", subject, text.length, { rid, lang });
  const faults = faultsFrom(request, env);
  const t0 = Date.now();
  try {
    if (faults.has("tts") || faults.has("voice")) throw new UpstreamError("fault:tts");
    // test only: a tiny fake mp3, so the guards, quota and parts are tested without ILMU cost
    const buf = env.APP_ENV === "test" && request.headers.get("x-test-tts") ? new Uint8Array([0xff, 0xfb, 0x90, 0x00, ...new Array(400).fill(0)]).buffer : await synthesize(env, text, { faults, language: lang });
    await settle(env, qid, text.length, "ok", Date.now() - t0);
    ctx.waitUntil(storeAudio(env, text, buf.slice(0), lang));
    log({ rid, kind: "narrate", status: "ok", ms: Date.now() - t0, chars: text.length, part, parts: parts.length });
    return send(buf, "miss");
  } catch (e) {
    await settle(env, qid, billed(e) ? text.length : 0, "failed", Date.now() - t0, String(e?.code || e?.message || "error").slice(0, 40));
    log({ rid, kind: "narrate", status: "failed", ms: Date.now() - t0, upstream: e?.status || 0 });
    if (e instanceof ApiError) throw e;
    if (e?.status === 429) throw new ApiError(429, "provider_busy", "The voice service is busy. Please try again shortly.", { "Retry-After": "20" });
    throw new ApiError(503, "narrate_unavailable", "Reading aloud is not available right now. The text is still on the screen.", { "Retry-After": "10" });
  }
}

export async function handleTourRoute(request, env, ctx, rid, path) {
  const routes = { "/api/tour/identify": () => handleIdentify(request, env, rid), "/api/tour/narrate": () => handleNarrate(request, env, ctx, rid) };
  if (!routes[path]) throw new ApiError(404, "not_found", "Not found");
  if (request.method !== "POST") throw new ApiError(405, "method_not_allowed", "Use POST.", { Allow: "POST" });
  return routes[path]();
}
