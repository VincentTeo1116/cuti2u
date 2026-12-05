// cuti2u Worker. Request flow (each layer can stop the request):
//   origin check -> content-type/size -> rate limit (per IP) -> daily cap -> validation  (all return JSON errors)
//   then the answer streams over SSE and ALWAYS ends with a `done` event; failures inside the stream degrade:
//   smalltalk (no AI) -> understand (AI, else rules) -> retrieve (SQL filters; embeddings, else keywords)
//   -> rerank (AI, else similarity order) -> generate (AI, else template).
// SSE events: trace {step,status,t,...} | meta {cards,query,degraded} | delta {text} | notice | error | done   (R16)
import { ApiError, errorResponse, jsonResponse, secureHeaders, newId, shortHash, safeEqual } from "./lib/http.js";
import { traceFor } from "./lib/trace.js";
import { probesPrompt, leaksPrompt } from "./lib/leak.js";
import { applyWeather } from "./lib/weatherctx.js";
import { addHolidays } from "./lib/holidayctx.js";
import { fetchForecast, clampRange, inMalaysia } from "./lib/weather.js";
import { validISO, todayMYT } from "../public/when.js";
import { clientIp, checkRate, memLimit, dailyCapReached, originOk, requireAdmin, faultsFrom } from "./lib/guard.js";
import { validateChat, validateShare, validateFeedback, MAX_BODY } from "./lib/validate.js";
import { smallTalk } from "./lib/smalltalk.js";
import { handleAuthRoute, getUser, csrfOk, sha256hex } from "./auth.js";
import { handleTripRoute, handleTripShareGet, handleTripShareDelete, tripContext } from "./trips.js";
import { handleVoiceRoute } from "./voice.js";
import { handleTourRoute } from "./tour.js";
import { enforcing, verifyToken, requireHuman, makePass, passCookie } from "./lib/turnstile.js";
import { tr, wrongLanguage } from "./lib/i18n.js";
import { saltOf } from "./lib/voice/quota.js";
import { purgeOld } from "./lib/retention.js";
import { understand, understandPlan } from "./lib/nlu.js";
import { findPlan, slimDays } from "./lib/planner.js";
import { inferPlan } from "./lib/multistate.js";
import { findFood, findTrip, hav } from "./lib/retrieve.js";
import { chatStream, streamText, breaker, UpstreamError } from "./lib/ilmu.js";
import { buildSystemPrompt, wrapUser, templateAnswer, forModel, allergenNames } from "./lib/answer.js";
import { styleSummary } from "./lib/style.js";
import { regionFromNames, namedIn } from "./lib/placeref.js";
import { relaxSearch, safetyOn, widenedLine } from "./lib/relax.js";
import { REGIONS as STATE_INFO } from "../public/regions.js";

const PIPELINE_BUDGET_MS = 50000; // after this we stop calling the model and answer from the template
const PROMPT_CLIP = 12000;         // test-mode only: clip for the trace (the full prompt is still what the model gets)
const clip = (s, n) => (s.length > n ? s.slice(0, n) : s);

// max: 24 KB for everything except chat sync, which passes its own larger limit (a synced chat may hold up to 200 000 characters)
async function readBody(request, max = MAX_BODY) {
  if (!(request.headers.get("content-type") || "").toLowerCase().includes("application/json"))
    throw new ApiError(415, "unsupported_media_type", "Content-Type must be application/json.");
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > max) throw new ApiError(413, "payload_too_large", "Request is too large.");
  const text = await request.text();
  if (text.length > max) throw new ApiError(413, "payload_too_large", "Request is too large.");
  try { return JSON.parse(text); } catch { throw new ApiError(400, "invalid_json", "Request body is not valid JSON."); }
}

function sse(ctx, run) {
  const { readable, writable } = new TransformStream();
  const w = writable.getWriter();
  const enc = new TextEncoder();
  const send = (event, data) => w.write(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)).catch(() => {});
  ctx.waitUntil((async () => {
    try { await run(send); } catch { await send("error", { code: "internal_error", detail: "Something went wrong.", request_id: "" }); }
    finally { await send("done", {}); try { await w.close(); } catch { /* client gone */ } }
  })());
  return new Response(readable, {
    headers: secureHeaders(new Headers({ "content-type": "text/event-stream", "cache-control": "no-store", "x-accel-buffering": "no" })),
  });
}

async function logUsage(env, row) {
  console.log(JSON.stringify({ rid: row.rid, intent: row.intent, region: row.region, lang: row.lang, n: row.n, ms: row.ms, degraded: row.degraded, status: row.status }));
  try {
    await env.DB.prepare("INSERT INTO usage_log (session, intent, region, lang, n_results, ms, degraded, status, request_id) VALUES (?,?,?,?,?,?,?,?,?)")
      .bind(row.session, row.intent, row.region, row.lang, row.n, row.ms, row.degraded, row.status, row.rid).run();
  } catch { /* logging must never affect the user */ }
}

async function runPipeline(env, req, rid, faults, send) {
  const t0 = Date.now();
  const emit = (step, status, data = {}) => send("trace", { step, status, t: Date.now() - t0, ...data });
  const st = { faults, degraded: new Set(), opts: { faults }, emit };
  const session = await shortHash(saltOf(env) + "|" + req.session);
  const done = (q, n, status) => logUsage(env, { rid, session, intent: q.intent, region: q.region || null, lang: q.language, n, ms: Date.now() - t0, degraded: [...st.degraded].join(",") || null, status });

  // 1. greetings etc: fixed reply, no AI call at all
  const talk = smallTalk(req.message, req.profile.lang);
  if (talk) {
    const q = { intent: "chat", language: talk.lang };
    await emit("shortcut", "done", { note: "Greeting recognised, so a fixed reply is used. No AI call was needed." });
    await send("meta", { request_id: rid, query: q, cards: {}, degraded: [] });
    await send("delta", { text: tr(talk.lang)[talk.kind] });
    return done(q, 0, "smalltalk");
  }

  // 2. understand (AI, else rules)
  const tU = Date.now();
  let q, nluDown, uTrace;
  if (req.plan) { // R36: the form is already structured, so no AI call is made to understand it
    await emit("understand", "start", { model: null });
    q = understandPlan(req.message, req.profile); q.intent = "trip";
    q.region = req.plan.states[0]; q.days = req.plan.days; q.categories = []; q.near_me = false;
    if (["en", "ms", "zh"].includes(req.profile?.lang)) q.language = req.profile.lang; // the form text is always English; the reply follows the app language
    nluDown = false; uTrace = { method: "form", model: null, system: null, user: req.message, raw: null };
  } else {
    await emit("understand", "start", { model: env.CHAT_MODEL });
    ({ q, degraded: nluDown, trace: uTrace } = await understand(env, req.message, req.history, req.profile, req.mode, st.opts));
  }
  if (nluDown) st.degraded.add("rule_based_understanding");
  if (!req.plan && q.intent === "trip") { // free text naming several states: plan it as a multi-state trip (assumed airports are shown on the plan)
    const inferred = inferPlan(req.message, q.days);
    if (inferred) { req.plan = inferred; q.region = inferred.states[0]; q.days = inferred.days; q.categories = []; q.near_me = false; }
  }
  await emit("understand", "done", {
    ms: Date.now() - tU, ...traceFor(env, uTrace),
    result: { intent: q.intent, region: q.region, language: q.language, halal_required: q.halal_required, avoid_allergens: q.avoid_allergens, vegetarian: q.vegetarian, days: q.days, categories: q.categories, near_me: q.near_me, car_free: !!q.car_free, style_used: !!styleSummary(q.style) },
    note: req.plan ? "The trip planner form is already structured, so no AI call was needed to understand it. Your saved profile (halal, allergies) is still merged in as a safety constraint." : nluDown ? "The AI was unavailable, so deterministic rules extracted the constraints instead." : "Your saved profile (halal, allergies) is always merged in as a safety constraint.",
  });
  const t = tr(q.language);

  // 2b. the question names one of our places. With no state ("Tell me about Zoo Negara"), take the state from the place if it is in only
  // one state (also when the rules called it "chat": naming one of our places makes it a travel question). Either way, the named places
  // are pinned first in the answer, so asking for a place by name always shows that place.
  if (!req.plan) {
    try {
      const rows = (await env.DB.prepare("SELECT id, region, name_en, name_ms, name_zh FROM attractions").all()).results
        .map((r) => ({ id: r.id, region: r.region, names: [r.name_en, r.name_ms, r.name_zh] }));
      if (!q.region) {
        const hit = regionFromNames(req.message, rows);
        if (hit) { q.region = hit.region; if (q.intent === "chat") q.intent = "trip"; }
      }
      if (q.region && q.intent !== "food") q.pin_ids = namedIn(req.message, rows, q.region);
    } catch { /* no database: fall through to asking for the state */ }
  }

  // 3. off-topic chat or missing region: fixed guidance instead of guessing places
  // a food question with no place named, while location sharing is on, means "near where I am now" (asking for a state would ignore the shared location)
  if (q.intent === "food" && !q.region && req.location && !q.near_me) { q.near_me = true; q.near_me_inferred = true; }
  const canLocate = q.intent === "food" && q.near_me && req.location;
  if (canLocate) q.located = true; // tells the answer prompt that the places were picked around the user
  // sightseeing with location shared and no place named ("places near me", "where should I go?"): take the state from the listed attraction
  // nearest to the user instead of asking for it. A trip with a length but no place ("3 days trip") may be planned from home: still asked.
  if (q.intent === "trip" && (q.near_me || !q.days) && !q.region && req.location && !req.plan) {
    try {
      const near = await env.DB.prepare("SELECT region FROM attractions WHERE lat IS NOT NULL ORDER BY (lat - ?) * (lat - ?) + (lng - ?) * (lng - ?) LIMIT 1")
        .bind(req.location.lat, req.location.lat, req.location.lng, req.location.lng).first();
      if (near?.region) { q.region = near.region; q.located = true; }
    } catch { /* no database: ask for the state below */ }
  }
  if (q.intent === "chat" || (!q.region && !canLocate)) {
    await emit("clarify", "done", { note: q.intent === "chat" ? "This is not a Malaysia travel or food question, so no search was run." : "No state or city was found, so I ask instead of guessing places." });
    await send("meta", { request_id: rid, query: q, cards: {}, degraded: [...st.degraded] });
    await send("delta", { text: q.intent === "chat" ? t.chat_scope : t.ask_region });
    return done(q, 0, "clarify");
  }

  // 4. retrieve + rerank (hard filters always applied; throws ApiError 503 if the database is down). Stages emit their own traces.
  let data = req.plan ? await findPlan(env, q, req.location, st, req.plan) : q.intent === "trip" ? await findTrip(env, q, req.location, st) : await findFood(env, q, req.location, st);
  if (data.car_free?.no_data) q.car_free_no_data = true; // no car, but we hold no public transport details for this state
  if (canLocate && !q.region && !data.items.length) { q.radius_km = 50; data = await findFood(env, q, req.location, st); } // nothing within 15 km: look further out before giving up
  // nothing at all: loosen one non-safety filter at a time (price, kind of place, car-free, near me, then a neighbouring state) and say so.
  // Halal, allergens and vegetarian are never loosened.
  const found = (d) => (q.intent === "trip" ? (d.days || []).reduce((s, x) => s + x.stops.length, 0) : (d.items || []).length);
  if (!req.plan && q.region && !found(data)) {
    const r = await relaxSearch(q, (qq) => (qq.intent === "trip" ? findTrip(env, qq, req.location, st) : findFood(env, qq, req.location, st)));
    if (r.data) {
      Object.assign(q, r.q); data = r.data;
      const sn = (c) => (STATE_INFO[c]?.name || c).split(" (")[0];
      q.widened = widenedLine(r.relaxed, t, sn); // shown to the user, in their language, above the answer
      q.widened_en = widenedLine(r.relaxed, tr("en"), sn); // the same facts for the model
      const moved = r.relaxed.find((x) => x.what === "region");
      if (moved) q.widened_where = { from: sn(moved.from), to: sn(moved.to) };
    }
  }
  // 4b. weather (never blocks the answer): dates from the planner form or the message; a failure just means no forecast
  let wx = null;
  if (q.intent !== "chat") {
    try {
      const r = await applyWeather(env, q, req, q.intent === "trip" ? data.days : null, faults);
      if (q.intent === "trip") data.days = r.days;
      wx = r.weather;
    } catch { wx = null; }
  }
  // 4c. public and school holidays on dated trip days (official lists; never blocks the answer)
  let hol = null;
  if (q.intent === "trip") { try { hol = addHolidays(data.days); } catch { hol = null; } }
  const wxCard = wx && (wx.state || wx.season.length) ? { state: wx.state, updated: wx.updated, season: wx.season, moved: wx.moved, single: wx.single || undefined } : undefined;
  const n = q.intent === "trip" ? data.days.reduce((s, d) => s + d.stops.length, 0) : data.items.length;
  const cards = q.intent === "trip" ? { days: data.days, ...(req.plan ? { plan: data.plan } : {}), ...(wxCard ? { weather: wxCard } : {}) } : { items: data.items, note: data.halalNote, ...(wxCard ? { weather: wxCard } : {}) };
  await send("meta", { request_id: rid, query: q, cards, degraded: [...st.degraded] });

  if (n === 0) {
    await emit("generate", "skipped", { note: "Nothing matched the filters, so no answer was generated." });
    const safe = safetyOn(q, (a) => allergenNames([a], q.language)[0]);
    await send("delta", { text: q.near_me_inferred ? t.none_near + " " + t.ask_region : safe.length ? t.no_results_safety.replace("{filters}", safe.join(q.language === "zh" ? "、" : ", ")) : t.no_results });
    return done(q, 0, "no_results");
  }

  // 5. generate (AI stream, else template). A stream that breaks mid-way is NOT retried: that would repeat or garble text.
  const context = req.plan ? slimDays(data.days) : q.intent === "trip" ? data.days : data.items;
  const system = buildSystemPrompt(q, forModel(context, q.language), req.tripCtx || null, req.plan ? data.plan : null, wx?.ctx || null, hol);
  const gStart = Date.now();
  const gTrace = { model: env.CHAT_MODEL, prompt: clip(system, PROMPT_CLIP), prompt_chars: system.length, prompt_clipped: system.length > PROMPT_CLIP, history_turns: req.history.length, context_items: n };
  await emit("generate", "start", traceFor(env, gTrace));
  if (q.widened) await send("delta", { text: q.widened + "\n\n" });
  const fallback = async (why, reason) => {
    st.degraded.add(why);
    await send("delta", { text: templateAnswer(q, data) });
    await send("notice", { code: "fallback_answer" });
    await emit("generate", "done", { ms: Date.now() - gStart, method: "template", reason, model: null, note: "The AI was unavailable, so a template answer was built directly from the retrieved places." });
    return done(q, n, "fallback");
  };
  if (Date.now() - t0 > PIPELINE_BUDGET_MS) return fallback("time_budget", "time budget exceeded");
  let upstream;
  try {
    const maxTokens = q.intent === "trip" ? Math.min(4500, 800 + 700 * (q.days || 2)) : 1200; // about 700 tokens per planned day (more in Malay and Chinese)
    // test mode only (faults are empty in production): a model that answers in a fixed language, to test the language gate
    const fake = faults.has("reply_en") ? "Hello! Here is a lovely plan for your trip with great food and sights to enjoy. Day 1 starts in the city centre with a walk, then lunch at a local favourite. " : faults.has("reply_zh") ? "你好！这是为您准备的行程，包含美食和景点。第一天从市中心开始散步，然后在当地人喜爱的餐厅吃午餐。下午参观博物馆，晚上去夜市品尝小吃。" : null;
    if (fake) upstream = new Response([...fake.repeat(2)].reduce((a, ch, i) => { if (i % 20 === 0) a.push(""); a[a.length - 1] += ch; return a; }, []).map((p) => "data: " + JSON.stringify({ choices: [{ delta: { content: p } }] }) + "\n\n").join("") + "data: [DONE]\n\n");
    else upstream = await chatStream(env, [
      { role: "system", content: system },
      ...req.history,
      { role: "user", content: wrapUser(req.message) },
    ], { ...st.opts, maxTokens });
  } catch (e) { return fallback("template_answer", e instanceof UpstreamError ? e.message.slice(0, 60) : "unexpected error"); } // only our own fixed upstream reasons reach the trace, never raw exception text

  // Prompt privacy: a message that asks about our instructions is answered only after the whole text has been checked (nothing is shown
  // mid-stream); any answer that contains markers of our instructions is replaced by a polite refusal.
  const probing = probesPrompt(req.message);
  let sent = 0, ttft = null, held = "", leaked = false;
  // Language gate: the first ~160 characters are held and checked; a reply in the wrong language is dropped for the fixed answer.
  let gate = "", gateOpen = false, wrongLang = false;
  const GATE = 160;
  const pass = async (text) => { if (gateOpen) return send("delta", { text }); gate += text; if (gate.length < GATE) return; if (wrongLanguage(gate, q.language)) { wrongLang = true; return; } gateOpen = true; await send("delta", { text: gate }); };
  const flushGate = async () => { if (gateOpen || !gate || wrongLang) return; if (wrongLanguage(gate, q.language)) { wrongLang = true; return; } gateOpen = true; await send("delta", { text: gate }); };
  const info = {};
  try {
    for await (const piece of streamText(upstream, 20000, info)) {
      if (ttft === null) ttft = Date.now() - gStart;
      sent += piece.length;
      if (!leaked) {
        held += piece;
        if (leaksPrompt(held)) { leaked = true; held = ""; }
        else if (!probing) { await pass(piece); held = held.slice(-80); if (wrongLang) break; }
      }
      if (faults.has("stream_cut") && sent > 40) throw new UpstreamError("fault:stream_cut");
    }
    if (leaked) await send("delta", { text: t.no_prompt });
    else if (probing && held) await send("delta", { text: held });
    else await flushGate();
  } catch {
    if (!probing && !leaked) await flushGate().catch(() => {});
    if (wrongLang) return fallback("wrong_language", "the reply was not in " + q.language);
    if (probing && !leaked && held) await send("delta", { text: held }).catch(() => {});
    if (sent === 0) return fallback("template_answer", "stream failed before the first token");
    await send("notice", { code: "interrupted", detail: t.interrupted });
    st.degraded.add("interrupted");
    await emit("generate", "done", { ms: Date.now() - gStart, ttft_ms: ttft, chars: sent, method: "interrupted", model: env.CHAT_MODEL });
    return done(q, n, "interrupted");
  }
  if (wrongLang) return fallback("wrong_language", "the reply was not in " + q.language);
  if (sent === 0) return fallback("template_answer", "empty answer");
  if (info.finish === "length") { await send("notice", { code: "truncated", detail: t.truncated }); st.degraded.add("truncated"); } // never leave a cut-off answer looking finished
  await emit("generate", "done", { ms: Date.now() - gStart, ttft_ms: ttft, chars: sent, method: "ai", model: env.CHAT_MODEL, finish: info.finish || null });
  return done(q, n, "ok");
}

async function handleChat(request, env, ctx, rid) {
  if (!originOk(request, env)) throw new ApiError(403, "forbidden_origin", "Requests from this origin are not allowed.");
  const ip = clientIp(request, env);
  if (!(await checkRate(env, "chat:" + ip, 15, 60000)))
    throw new ApiError(429, "rate_limited", tr("en").errors.rate_limited, { "Retry-After": "30" });
  if (await dailyCapReached(env)) throw new ApiError(503, "capacity", tr("en").errors.capacity, { "Retry-After": "3600" });
  const req = validateChat(await readBody(request));
  // R26: when REQUIRE_LOGIN=1 the chat needs a signed-in user. The flag stays off until Google sign-in is configured, so production keeps working.
  const user = await getUser(request, env);
  if (env.REQUIRE_LOGIN === "1" && !user) throw new ApiError(401, "auth_required", "Please sign in to use cuti2u.");
  await requireHuman(request, env, user); // R30: guests need the short human pass (Turnstile); signed-in users skip it
  if (user && req.trip_id) { try { req.tripCtx = await tripContext(env, user.id, req.trip_id); } catch { req.tripCtx = null; } } // a trip that cannot be read must not block the answer
  const faults = faultsFrom(request, env);
  return sse(ctx, async (send) => {
    try {
      await runPipeline(env, req, rid, faults, send);
    } catch (e) {
      // anything unexpected inside the stream: a friendly, localized, non-leaking error event with a reference id
      const lang = /[㐀-鿿]/.test(req.message) ? "zh" : "en";
      const code = e instanceof ApiError ? e.code : "internal_error";
      const detail = tr(lang).errors[code] || tr(lang).errors.internal_error;
      if (!(e instanceof ApiError)) console.error(JSON.stringify({ rid, level: "error", type: e?.name, msg: String(e?.message || e).slice(0, 200) }));
      await send("error", { code, detail, request_id: rid });
    }
  });
}

// ---------- share links (R7, R15) ----------
const SHARE_ID = /^[A-Za-z0-9]{10}$/;
function randomId(n = 10) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const b = crypto.getRandomValues(new Uint8Array(n));
  return [...b].map((x) => chars[x % chars.length]).join("");
}

async function handleShareCreate(request, env) {
  if (!originOk(request, env)) throw new ApiError(403, "forbidden_origin", "Requests from this origin are not allowed.");
  const ip = clientIp(request, env);
  // two layers: the platform limiter and a stricter per-isolate cap (sharing is rare, so 5/min is plenty)
  if (!(await checkRate(env, "share:" + ip)) || !memLimit("share:" + ip, 5, 60000))
    throw new ApiError(429, "rate_limited", tr("en").errors.rate_limited, { "Retry-After": "30" });
  const v = validateShare(await readBody(request));
  // a share page shows text written by the browser on the cuti2u domain: guests need the same human pass as for the chat, so bots cannot mass-publish fake answers
  const user = await getUser(request, env);
  await requireHuman(request, env, user);
  const id = randomId();
  // P1: the creator can delete the link later. Signed-in users by account; guests (and every creator) with a delete key only their browser keeps.
  const deleteKey = randomId(24);
  try {
    await env.DB.prepare("DELETE FROM shares WHERE expires_at < datetime('now')").run().catch(() => {}); // opportunistic expiry cleanup
    await env.DB.batch([
      env.DB.prepare("INSERT INTO shares (id, data, expires_at) VALUES (?, ?, datetime('now','+30 days'))").bind(id, JSON.stringify(v)),
      env.DB.prepare("INSERT INTO share_owners (share_id, user_id, key_hash, title) VALUES (?, ?, ?, ?)").bind(id, user?.id || null, await sha256hex(deleteKey), v.title),
    ]);
  } catch { throw new ApiError(503, "data_unavailable", "Sharing is temporarily unavailable.", { "Retry-After": "10" }); }
  return jsonResponse({ id, url: `${new URL(request.url).origin}/s/${id}`, expires_in_days: 30, delete_key: deleteKey }, 201);
}

// P1: DELETE /api/share/:id by the signed-in creator, or by anyone holding the delete key (x-delete-key) the creation returned.
// Same answer (404) for "no such link" and "not yours", so ids cannot be probed.
async function handleShareDelete(request, env, id) {
  csrfOk(request, env);
  if (!memLimit("sharedel:" + clientIp(request, env), 30, 60000)) throw new ApiError(429, "rate_limited", tr("en").errors.rate_limited, { "Retry-After": "30" });
  const gone = () => new ApiError(404, "not_found", "This shared link does not exist or was already removed.");
  if (!SHARE_ID.test(id)) throw gone();
  let row;
  try { row = await env.DB.prepare("SELECT user_id, key_hash FROM share_owners WHERE share_id = ?").bind(id).first(); }
  catch { throw new ApiError(503, "data_unavailable", "Shared links are temporarily unavailable.", { "Retry-After": "10" }); }
  if (!row) throw gone();
  const key = request.headers.get("x-delete-key") || "";
  const user = await getUser(request, env);
  const mine = (user && row.user_id === user.id) || (key.length >= 16 && key.length <= 64 && (await safeEqual(await sha256hex(key), row.key_hash)));
  if (!mine) throw gone();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM shares WHERE id = ?").bind(id),
    env.DB.prepare("DELETE FROM share_owners WHERE share_id = ?").bind(id),
  ]);
  return jsonResponse({ ok: true });
}


async function handleShareGet(id, env) {
  if (!SHARE_ID.test(id)) throw new ApiError(404, "not_found", "This shared link does not exist or has expired.");
  let row;
  try { row = await env.DB.prepare("SELECT data, created_at, expires_at FROM shares WHERE id = ? AND expires_at > datetime('now')").bind(id).first(); }
  catch { throw new ApiError(503, "data_unavailable", "Shared links are temporarily unavailable.", { "Retry-After": "10" }); }
  if (!row) throw new ApiError(404, "not_found", "This shared link does not exist or has expired.");
  return jsonResponse({ ...JSON.parse(row.data), created_at: row.created_at, expires_at: row.expires_at }, 200, { "X-Robots-Tag": "noindex" });
}

async function handleFeedback(request, env) {
  if (!originOk(request, env)) throw new ApiError(403, "forbidden_origin", "Requests from this origin are not allowed.");
  if (!(await checkRate(env, "fb:" + clientIp(request, env)))) throw new ApiError(429, "rate_limited", tr("en").errors.rate_limited, { "Retry-After": "30" });
  const v = validateFeedback(await readBody(request));
  try { await env.DB.prepare("INSERT INTO feedback (request_id, rating) VALUES (?, ?)").bind(v.request_id, v.rating).run(); }
  catch { throw new ApiError(503, "data_unavailable", "Feedback is temporarily unavailable.", { "Retry-After": "10" }); }
  return jsonResponse({ ok: true }, 201);
}


// R12: "where am I?" check. Matches coordinates to the nearest places in OUR data (no outside geocoder).
// Coordinates are used for this one query only: not stored, not logged.
async function handleWhere(request, env) {
  if (!originOk(request, env)) throw new ApiError(403, "forbidden_origin", "Requests from this origin are not allowed.");
  if (!(await checkRate(env, "wh:" + clientIp(request, env)))) throw new ApiError(429, "rate_limited", tr("en").errors.rate_limited, { "Retry-After": "30" });
  const b = await readBody(request);
  const lat = Number(b?.lat), lng = Number(b?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new ApiError(422, "invalid_request", "Invalid coordinates.");
  const inBounds = lat >= 0.5 && lat <= 7.7 && lng >= 99 && lng <= 120; // same box validateChat uses
  let nearest = [];
  if (inBounds) {
    const d = 0.6; // about 65 km box, then exact distance in JS
    try {
      const [a, r] = await Promise.all([
        env.DB.prepare("SELECT name_en AS name, city, region, lat, lng, 'attraction' AS kind FROM attractions WHERE lat BETWEEN ? AND ? AND lng BETWEEN ? AND ?").bind(lat - d, lat + d, lng - d, lng + d).all(),
        env.DB.prepare("SELECT name, city, region, lat, lng, 'restaurant' AS kind FROM restaurants WHERE lat BETWEEN ? AND ? AND lng BETWEEN ? AND ?").bind(lat - d, lat + d, lng - d, lng + d).all(),
      ]);
      nearest = [...a.results, ...r.results]
        .map((x) => ({ name: x.name, kind: x.kind, city: x.city, region: x.region, dist_km: Math.round(hav(lat, lng, x.lat, x.lng) * 10) / 10 }))
        .sort((x, y) => x.dist_km - y.dist_km).slice(0, 3);
    } catch { throw new ApiError(503, "data_unavailable", "Place lookup is temporarily unavailable.", { "Retry-After": "10" }); }
  }
  const top = nearest[0];
  return jsonResponse({
    in_malaysia_box: inBounds, // rough bounding box, not a border check
    region: top && top.dist_km <= 60 ? top.region : null,
    city: top && top.dist_km <= 60 ? top.city : null,
    nearest,
  }, 200, { "Cache-Control": "no-store" });
}

// R30: Turnstile. The browser sends the widget token here; the SERVER verifies it with Cloudflare (siteverify) and, on success, sets a 30-minute signed pass cookie.
async function handleHuman(request, env) {
  if (!originOk(request, env)) throw new ApiError(403, "forbidden_origin", "Requests from this origin are not allowed.");
  const ip = clientIp(request, env);
  if (!(await checkRate(env, "human:" + ip, 10, 60000))) throw new ApiError(429, "rate_limited", tr("en").errors.rate_limited, { "Retry-After": "30" });
  if (!enforcing(request, env)) return jsonResponse({ ok: true, skipped: true });
  const b = await readBody(request);
  const v = await verifyToken(env, b?.token, { ip, host: new URL(request.url).hostname });
  if (!v.ok) {
    if (v.reason === "unavailable") throw new ApiError(503, "human_check_unavailable", "The human check is temporarily unavailable. Please try again in a moment.", { "Retry-After": "10" });
    return jsonResponse({ detail: "We could not verify you are human. Please try again.", code: "human_check_failed", reason: v.reason, error_codes: v.codes }, 403);
  }
  const h = secureHeaders(new Headers({ "content-type": "application/json", "cache-control": "no-store" }));
  h.append("Set-Cookie", passCookie(request, await makePass(env, Date.now(), ip)));
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers: h });
}

// R36: how many places we hold per state, so the planner can warn before the user picks a state we know little about. Public, cached, no personal data.
// GET /api/weather?lat=&lng=&start=&end= : the forecast for one spot in Malaysia and up to 16 dates, from Open-Meteo, cached 3 hours.
// Public (the shared trip page needs it) and limited per IP. Only the coordinates (rounded) go to the provider. A failure answers 200 with unavailable:true.
async function handleWeather(request, env) {
  if (!(await checkRate(env, "wx:" + clientIp(request, env), 40, 60000))) throw new ApiError(429, "rate_limited", tr("en").errors.rate_limited, { "Retry-After": "30" });
  const u = new URL(request.url);
  const num = (k) => (u.searchParams.has(k) && u.searchParams.get(k).trim() !== "" ? Number(u.searchParams.get(k)) : NaN);
  const lat = num("lat"), lng = num("lng"), start = u.searchParams.get("start") || "", end = u.searchParams.get("end") || start;
  if (!inMalaysia(lat, lng)) throw new ApiError(422, "invalid_request", "lat and lng must be a position in Malaysia.");
  if (!validISO(start) || !validISO(end) || end < start || Date.parse(end + "T00:00:00Z") - Date.parse(start + "T00:00:00Z") > 15 * 86400000) throw new ApiError(422, "invalid_request", "start and end must be dates (YYYY-MM-DD), at most 16 days apart.");
  const cache = env.APP_ENV === "test" ? { "Cache-Control": "no-store" } : { "Cache-Control": "public, max-age=900" };
  const r = clampRange(start, end, todayMYT());
  if (!r) return jsonResponse({ days: [], beyond: true }, 200, cache);
  const f = await fetchForecast(env, { lat, lng, ...r }, faultsFrom(request, env));
  if (!f) return jsonResponse({ days: [], unavailable: true }, 200, { "Cache-Control": "no-store" });
  return jsonResponse({ days: f.days, updated: f.updated, source: f.source, clamped: r.start !== start || r.end !== end }, 200, cache);
}

async function handleCoverage(request, env) {
  if (!(await checkRate(env, "cov:" + clientIp(request, env), 30, 60000))) throw new ApiError(429, "rate_limited", tr("en").errors.rate_limited, { "Retry-After": "30" });
  let a, r;
  try {
    [a, r] = await Promise.all([
      env.DB.prepare("SELECT region, COUNT(*) AS n FROM attractions GROUP BY region").all(),
      env.DB.prepare("SELECT region, COUNT(*) AS n FROM restaurants GROUP BY region").all(),
    ]);
  } catch { throw new ApiError(503, "data_unavailable", "Coverage is temporarily unavailable.", { "Retry-After": "10" }); }
  const regions = {};
  for (const x of a.results) (regions[x.region] ||= { attractions: 0, restaurants: 0 }).attractions = x.n;
  for (const x of r.results) (regions[x.region] ||= { attractions: 0, restaurants: 0 }).restaurants = x.n;
  return jsonResponse({ regions }, 200, { "Cache-Control": "public, max-age=3600" });
}

async function handleStats(request, env) {
  // limited before the token check, so the admin token cannot be guessed at speed
  if (!(await checkRate(env, "stats:" + clientIp(request, env), 10, 60000))) throw new ApiError(429, "rate_limited", tr("en").errors.rate_limited, { "Retry-After": "30" });
  await requireAdmin(request, env);
  const q = (sql) => env.DB.prepare(sql).all().then((r) => r.results);
  const [tot, byIntent, byStatus, last24, fb] = await Promise.all([
    q("SELECT COUNT(*) AS requests, COUNT(DISTINCT session) AS sessions FROM usage_log"),
    q("SELECT intent, COUNT(*) AS n FROM usage_log GROUP BY intent"),
    q("SELECT status, COUNT(*) AS n FROM usage_log GROUP BY status"),
    q("SELECT COUNT(*) AS requests, COUNT(DISTINCT session) AS sessions FROM usage_log WHERE ts >= datetime('now','-1 day')"),
    q("SELECT rating, COUNT(*) AS n FROM feedback GROUP BY rating").catch(() => []),
  ]);
  return jsonResponse({ total: tot[0], last24h: last24[0], by_intent: byIntent, by_status: byStatus, feedback: fb, ai_breaker: breaker.state() });
}

async function notFoundPage(env, url) {
  const res = await env.ASSETS.fetch(new Request(new URL("/404.html", url)));
  return new Response(res.body, { status: 404, headers: secureHeaders(new Headers({ "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex" })) });
}

export default {
  async fetch(request, env, ctx) {
    const rid = newId();
    const url = new URL(request.url);
    const path = url.pathname;
    try {
      if (path === "/api/chat") {
        if (request.method !== "POST") throw new ApiError(405, "method_not_allowed", "Use POST.", { Allow: "POST" });
        return await handleChat(request, env, ctx, rid);
      }
      if (path === "/api/share") {
        if (request.method !== "POST") throw new ApiError(405, "method_not_allowed", "Use POST.", { Allow: "POST" });
        return await handleShareCreate(request, env);
      }
      if (path.startsWith("/api/share/")) {
        if (request.method === "DELETE") return await handleShareDelete(request, env, path.slice("/api/share/".length));
        if (request.method !== "GET") throw new ApiError(405, "method_not_allowed", "Use GET or DELETE.", { Allow: "GET, DELETE" });
        if (!(await checkRate(env, "shareget:" + clientIp(request, env), 60, 60000))) throw new ApiError(429, "rate_limited", tr("en").errors.rate_limited, { "Retry-After": "30" });
        return await handleShareGet(path.slice("/api/share/".length), env);
      }
      if (path === "/api/feedback") {
        if (request.method !== "POST") throw new ApiError(405, "method_not_allowed", "Use POST.", { Allow: "POST" });
        return await handleFeedback(request, env);
      }
      if (path === "/api/whereami") {
        if (request.method !== "POST") throw new ApiError(405, "method_not_allowed", "Use POST.", { Allow: "POST" });
        return await handleWhere(request, env);
      }
      if (path.startsWith("/api/auth/") || path === "/api/me" || path.startsWith("/api/me/") || path === "/api/chats" || path.startsWith("/api/chats/"))
        return await handleAuthRoute(request, env, path, readBody);
      if (path === "/api/trips" || path.startsWith("/api/trips/")) return await handleTripRoute(request, env, path, readBody);
      if (path.startsWith("/api/trip-share/")) {
        if (request.method === "DELETE") return await handleTripShareDelete(request, env, path.slice("/api/trip-share/".length));
        if (request.method !== "GET") throw new ApiError(405, "method_not_allowed", "Use GET or DELETE.", { Allow: "GET, DELETE" });
        if (!(await checkRate(env, "shareget:" + clientIp(request, env), 60, 60000))) throw new ApiError(429, "rate_limited", tr("en").errors.rate_limited, { "Retry-After": "30" });
        return await handleTripShareGet(path.slice("/api/trip-share/".length), env);
      }
      if (path === "/api/human") {
        if (request.method !== "POST") throw new ApiError(405, "method_not_allowed", "Use POST.", { Allow: "POST" });
        return await handleHuman(request, env);
      }
      if (path === "/api/health") return jsonResponse({ ok: true });
      if (path === "/api/weather") {
        if (request.method !== "GET") throw new ApiError(405, "method_not_allowed", "Use GET.", { Allow: "GET" });
        return await handleWeather(request, env);
      }
      if (path === "/api/coverage") {
        if (request.method !== "GET") throw new ApiError(405, "method_not_allowed", "Use GET.", { Allow: "GET" });
        return await handleCoverage(request, env);
      }
      if (path === "/api/stats") return await handleStats(request, env);
      if (path.startsWith("/api/voice/")) return await handleVoiceRoute(request, env, ctx, rid, path, readBody); // R37-R41, own guards and quotas
      if (path.startsWith("/api/tour/")) return await handleTourRoute(request, env, ctx, rid, path); // R43 virtual tour guide, own guards and quota
      if (path.startsWith("/api/")) throw new ApiError(404, "not_found", "Not found");
      if (path.startsWith("/s/")) { // shared conversation page; the id is validated when the page fetches /api/share/<id>
        if (!SHARE_ID.test(path.slice(3))) return await notFoundPage(env, url);
        const res = await env.ASSETS.fetch(new Request(new URL("/share.html", url)));
        return new Response(res.body, { status: res.status, headers: secureHeaders(new Headers({ "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex", "cache-control": "no-store" })) });
      }
      if (path.startsWith("/t/")) { // shared trip page; the id is validated when the page fetches /api/trip-share/<id>
        if (!/^[A-Za-z0-9]{10}$/.test(path.slice(3))) return await notFoundPage(env, url);
        const res = await env.ASSETS.fetch(new Request(new URL("/trip.html", url)));
        return new Response(res.body, { status: res.status, headers: secureHeaders(new Headers({ "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex", "cache-control": "no-store" })) });
      }
      const res = await env.ASSETS.fetch(request);
      return new Response(res.body, { status: res.status, headers: secureHeaders(new Headers(res.headers)) });
    } catch (e) {
      return errorResponse(e, rid);
    }
  },
  // P2: the daily retention run (cron in wrangler.toml)
  async scheduled(event, env, ctx) {
    ctx.waitUntil(purgeOld(env));
  },
};
