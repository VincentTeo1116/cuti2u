// Strict input validation. Anything outside the limits is rejected (422) or dropped; nothing is trusted.
import { ApiError } from "./http.js";
import { sanitizeLang, sanitizeStyle } from "./style.js";
import { validatePlan, todayMY } from "../../public/plan.js";

export const ALLERGENS = ["peanut", "shellfish", "fish", "egg", "dairy", "gluten", "soy", "tree_nut", "sesame"];
export const MODES = ["auto", "food", "trip"];
export const MAX_BODY = 24000;
const MAX_MSG = 1000;

const clean = (s, n) => String(s ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, n);

export function validateChat(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new ApiError(422, "invalid_request", "Request body must be a JSON object.");
  const message = clean(body.message, MAX_MSG);
  if (!message) throw new ApiError(422, "invalid_request", "Please type a message (1 to 1000 characters).");
  if (typeof body.message === "string" && body.message.length > MAX_MSG * 2) throw new ApiError(422, "invalid_request", "Message is too long (maximum 1000 characters).");

  const mode = body.mode === undefined ? "auto" : body.mode;
  if (!MODES.includes(mode)) throw new ApiError(422, "invalid_request", "Unknown mode.");

  const history = [];
  if (Array.isArray(body.history)) {
    for (const m of body.history.slice(-8)) {
      if (!m || typeof m.content !== "string") continue;
      history.push({ role: m.role === "assistant" ? "assistant" : "user", content: clean(m.content, 1500) });
    }
  }

  const p = body.profile && typeof body.profile === "object" ? body.profile : {};
  const profile = {
    halal: p.halal === true,
    vegetarian: p.vegetarian === true,
    allergens: Array.isArray(p.allergens) ? [...new Set(p.allergens.filter((a) => ALLERGENS.includes(a)))] : [],
  };
  // lang/style are added only when valid so older clients and tests see the same shape; the nickname is deliberately not accepted here
  const lang = sanitizeLang(p.lang), style = p.use_style === false ? null : sanitizeStyle(p.style);
  if (lang) profile.lang = lang;
  if (style) profile.style = style;

  let location = null;
  const l = body.location;
  if (l && Number.isFinite(l.lat) && Number.isFinite(l.lng) && l.lat >= 0.5 && l.lat <= 7.7 && l.lng >= 99 && l.lng <= 120) {
    location = { lat: l.lat, lng: l.lng };
  }

  const session = typeof body.session === "string" && /^[A-Za-z0-9-]{8,64}$/.test(body.session) ? body.session : "anonymous";
  const trip_id = typeof body.trip_id === "string" && /^[a-f0-9]{12}$/.test(body.trip_id) ? body.trip_id : null;
  // R36: the trip-planner form. Checked with the SAME rules as the browser form; a bad plan is refused with the list of problems (stable codes).
  let plan = null;
  if (body.plan !== undefined && body.plan !== null) {
    const v = validatePlan(body.plan, { today: todayMY() });
    if (!v.ok) { const e = new ApiError(422, "invalid_plan", "The trip plan is not valid."); e.errors = v.errors; throw e; }
    plan = v.plan;
  }
  return { message, mode, history, profile, location, session, trip_id, plan };
}

// ---------- share + feedback (R7, R9, R15) ----------
export function validateShare(body) {
  if (!body || typeof body !== "object" || !Array.isArray(body.messages)) throw new ApiError(422, "invalid_request", "Nothing to share.");
  if (body.messages.length > 20) throw new ApiError(413, "payload_too_large", "Too many messages to share as a link.");
  const messages = [];
  let total = 0;
  for (const m of body.messages) {
    if (!m || typeof m.content !== "string") continue;
    // reject instead of silently cutting text: a shared answer must never lose its ending without the user knowing
    if (m.content.length > 8000) throw new ApiError(413, "payload_too_large", "One message is too long to share as a link. Use Share text instead.");
    const content = clean(m.content, 8000);
    if (!content) continue;
    total += content.length;
    messages.push({ role: m.role === "assistant" ? "assistant" : "user", content });
  }
  if (total > 20000) throw new ApiError(413, "payload_too_large", "This conversation is too long to share as a link.");
  if (!messages.some((m) => m.role === "assistant")) throw new ApiError(422, "invalid_request", "There is no answer to share yet.");
  return { title: clean(body.title, 80) || "cuti2u conversation", messages };
}

export function validateFeedback(body) {
  if (!body || typeof body !== "object") throw new ApiError(422, "invalid_request", "Invalid feedback.");
  if (typeof body.request_id !== "string" || !/^[a-f0-9]{12}$/.test(body.request_id)) throw new ApiError(422, "invalid_request", "Invalid reference.");
  if (!["up", "down"].includes(body.rating)) throw new ApiError(422, "invalid_request", "Invalid rating.");
  return { request_id: body.request_id, rating: body.rating };
}
