// Virtual tour guide (R43): point the camera at a building -> Snap -> (optional) tap the building -> Identify -> our own place card.
// Economy and privacy by design: the camera opens only on a tap and is closed as soon as the photo is taken; ONE upload per Identify
// (two vision readings on the server); the photo is shrunk to 1024 px in the browser and never stored anywhere.
// Location makes the match far more reliable (the server compares the photo with the listed places near you), so it is offered, not forced.
import { $, el, icon } from "/ui.js";
import { t, N_, getLang, onLangChange } from "/i18n.js";
import { errText } from "/api.js";
import { ensureHuman, needsHuman, resetHuman } from "/human.js";

const MAX_SIDE = 1024, CROP = 0.5, JPEG_Q = 0.82;
const ERR = {
  network: N_("Network problem. Please check your connection and try again."),
  rate_limited: N_("Too many requests. Please wait a moment."),
  voice_quota_user: N_("You have reached today's limit for identifying photos. Please try again tomorrow."),
  voice_quota_global: N_("The tour guide has reached today's capacity. Please try again tomorrow."),
  voice_unavailable: N_("The tour guide is temporarily unavailable. Please try again."),
  tour_unavailable: N_("The tour guide is temporarily unavailable. Please try again."),
  tour_not_configured: N_("The tour guide is not set up on this server yet."),
  provider_quota: N_("The photo service has run out of credit for now. Please try again later."),
  provider_busy: N_("The photo service is busy. Please try again in a moment."),
  unreadable_image: N_("We could not read this photo. Please take another one."),
  image_too_large: N_("This photo is too large. Please take another one."),
  empty_image: N_("No photo was received. Please take one again."),
  unsupported_image: N_("This photo format is not supported. Use a JPEG, PNG or WebP photo."),
  auth_required: N_("Please sign in to continue."),
};
const CAMERR = {
  denied: N_("Camera access was blocked. Allow the camera for this site in your browser settings, or upload a photo instead."),
  no_camera: N_("No camera was found. You can upload a photo instead."),
  busy: N_("The camera is being used by another app. Close it, or upload a photo instead."),
  insecure: N_("The camera only works on a secure (https) page. You can upload a photo instead."),
  unsupported: N_("This browser can't open the camera here. You can upload a photo instead."),
  failed: N_("The camera could not start. You can upload a photo instead."),
};
const RETRYABLE = ["network", "tour_unavailable", "voice_unavailable", "provider_busy", "rate_limited"];

// phase: start | camera | shot | busy | result ; the photo stays in memory only while the dialog is open
const S = { phase: "start", stream: null, canvas: null, tap: null, result: null, chosen: null, openNear: null, err: null, errCode: null, suspended: false };
let deps = { attCard: null, ask: null, getLoc: () => null, startLoc: null };
const dlg = () => $("#tourDlg");

function button(cls, label, onClick, attrs = {}, ico = null) {
  const b = el("button", cls, null, { type: "button", ...attrs });
  if (ico) b.append(icon(ico, 18));
  if (label) b.append(el("span", null, label));
  if (onClick) b.onclick = onClick;
  return b;
}

// ---------------------------------------------------------------- camera
function camCode(e) {
  if (!window.isSecureContext) return "insecure";
  if (!navigator.mediaDevices?.getUserMedia) return "unsupported";
  const n = e?.name || "";
  if (n === "NotAllowedError" || n === "SecurityError") return "denied";
  if (n === "NotFoundError" || n === "OverconstrainedError") return "no_camera";
  if (n === "NotReadableError" || n === "AbortError") return "busy";
  return "failed";
}
function stopCamera() { // (also the moment to stop any narration: a new photo is coming)
  stopNarration();
  S.stream?.getTracks().forEach((tr) => tr.stop()); S.stream = null;
}
async function openCamera() {
  S.err = null;
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) { S.err = t(CAMERR[camCode()]); render(); return; }
  try {
    S.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    S.phase = "camera"; render();
  } catch (e) { stopCamera(); S.err = t(CAMERR[camCode(e)]); render(); }
}
function snap() {
  const v = $("#tourVideo");
  if (!v || !v.videoWidth) return;
  const c = document.createElement("canvas");
  c.width = v.videoWidth; c.height = v.videoHeight;
  c.getContext("2d").drawImage(v, 0, 0);
  stopCamera();
  S.canvas = c; S.tap = null; S.phase = "shot"; S.result = null; render();
}
async function fromFile(file) {
  if (!file) return;
  S.err = null;
  try {
    const bmp = await createImageBitmap(file);
    const c = document.createElement("canvas");
    c.width = bmp.width; c.height = bmp.height;
    c.getContext("2d").drawImage(bmp, 0, 0);
    bmp.close?.();
    stopCamera();
    S.canvas = c; S.tap = null; S.phase = "shot"; S.result = null;
  } catch { S.err = t(ERR.unreadable_image); }
  render();
}

// The photo that is sent: around the tapped point (a far-away building keeps its detail) or the whole frame, at most 1024 px, JPEG.
export function cropBox(w, h, tap, share = CROP) {
  if (!tap) return { x: 0, y: 0, w, h };
  const side = Math.round(Math.min(w, h) * share);
  const x = Math.min(Math.max(0, Math.round(tap.x * w - side / 2)), w - side), y = Math.min(Math.max(0, Math.round(tap.y * h - side / 2)), h - side);
  return { x, y, w: side, h: side };
}
function photoBlob() {
  const src = S.canvas, box = cropBox(src.width, src.height, S.tap);
  const k = Math.min(1, MAX_SIDE / Math.max(box.w, box.h));
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(box.w * k)); out.height = Math.max(1, Math.round(box.h * k));
  out.getContext("2d").drawImage(src, box.x, box.y, box.w, box.h, 0, 0, out.width, out.height);
  return new Promise((res) => out.toBlob((b) => res(b), "image/jpeg", JPEG_Q));
}

// ---------------------------------------------------------------- network (the Turnstile box lives behind this modal, as for the voice helper)
async function human() {
  if (!needsHuman()) return;
  const d = dlg(), wasOpen = d.open;
  if (wasOpen) { S.suspended = true; d.close(); }
  try { await ensureHuman(); } finally { if (wasOpen) { d.showModal(); setTimeout(() => { S.suspended = false; }, 0); } }
}
function failure(code, detail, status) {
  const e = new Error(ERR[code] ? t(ERR[code]) : errText(code, detail, status));
  e.code = code || (status ? "http_" + status : "network"); return e;
}
async function identify() {
  if (!S.canvas || S.phase === "busy") return;
  S.phase = "busy"; S.err = null; S.errCode = null; render();
  try {
    const blob = await photoBlob();
    const fd = new FormData();
    fd.append("image", blob, "photo.jpg");
    const loc = deps.getLoc?.();
    if (loc) { fd.append("lat", String(loc.lat)); fd.append("lng", String(loc.lng)); }
    fd.append("lang", getLang());
    await human();
    const go = () => fetch("/api/tour/identify", { method: "POST", credentials: "same-origin", headers: { "x-requested-with": "cuti2u" }, body: fd });
    let res;
    try { res = await go(); } catch { throw failure("network"); }
    if (res.status === 403) {
      let d = null; try { d = await res.clone().json(); } catch { /* not JSON */ }
      if (d?.code === "human_check_required") { resetHuman(); await human(); try { res = await go(); } catch { throw failure("network"); } }
    }
    if (!res.ok) { let d = null; try { d = await res.json(); } catch { /* empty */ } throw failure(d?.code, d?.detail, res.status); }
    S.result = await res.json();
    S.chosen = S.result.status === "match" ? S.result.places[0] : null;
    S.phase = "result";
  } catch (e) { S.err = e.message; S.errCode = e.code; S.phase = "shot"; }
  render();
  $("#tourResult h3")?.focus();
}

// ---------------------------------------------------------------- read aloud (R44): our text, spoken by the ILMU voice, part by part
// Audio is made only when Listen is pressed; each part is fetched once and kept for replay; the next part is fetched while one plays.
const NR = { key: null, state: "idle", parts: 0, part: 0, audio: null, err: null, urls: new Map() };
const NERR = { rate_limited: N_("Too many requests. Please wait a moment."), provider_busy: N_("The voice service is busy. Please try again in a moment."),
  narrate_unavailable: N_("Reading aloud is not available right now. The text is still on the screen."), tts_disabled: N_("Reading aloud is switched off. The text is still on the screen."),
  voice_quota_user: N_("You have reached today's limit for reading aloud. The text is still on the screen."), voice_quota_global: N_("Reading aloud has reached today's capacity. The text is still on the screen.") };
async function fetchPart(id, lang, part) {
  const k = `${id}|${lang}|${part}`;
  if (NR.urls.has(k)) return NR.urls.get(k);
  await human();
  const go = () => fetch("/api/tour/narrate", { method: "POST", credentials: "same-origin", headers: { "x-requested-with": "cuti2u", "content-type": "application/json" }, body: JSON.stringify({ id, lang, part }) });
  let res;
  try { res = await go(); } catch { throw failure("network"); }
  if (res.status === 403) {
    let d = null; try { d = await res.clone().json(); } catch { /* not JSON */ }
    if (d?.code === "human_check_required") { resetHuman(); await human(); try { res = await go(); } catch { throw failure("network"); } }
  }
  if (!res.ok) { let d = null; try { d = await res.json(); } catch { /* empty */ } const e = failure(d?.code, d?.detail, res.status); if (NERR[d?.code]) e.message = t(NERR[d.code]); throw e; }
  const v = { url: URL.createObjectURL(await res.blob()), parts: Number(res.headers.get("x-parts")) || 1 };
  NR.urls.set(k, v);
  if (NR.urls.size > 24) { const [old, o] = NR.urls.entries().next().value; URL.revokeObjectURL(o.url); NR.urls.delete(old); }
  return v;
}
function stopNarration() { if (NR.audio) { NR.audio.onended = null; NR.audio.pause(); NR.audio = null; } NR.key = null; NR.state = "idle"; NR.part = 0; NR.err = null; }
async function playPart(id, lang, part) {
  const key = id + "|" + lang;
  NR.state = "loading"; NR.err = null; updateListen();
  try {
    const v = await fetchPart(id, lang, part);
    if (NR.key !== key) return; // stopped or switched while loading
    NR.parts = v.parts; NR.part = part;
    if (NR.audio) { NR.audio.onended = null; NR.audio.pause(); }
    const a = new Audio(v.url); NR.audio = a;
    a.onended = () => { if (NR.key !== key) return; if (part + 1 < NR.parts) playPart(id, lang, part + 1); else { NR.state = "played"; NR.audio = null; updateListen(); } };
    await a.play();
    NR.state = "playing"; updateListen();
    if (part + 1 < v.parts) fetchPart(id, lang, part + 1).catch(() => { /* fetched again when needed */ });
  } catch (e) {
    if (NR.key !== key) return;
    NR.state = "error"; NR.err = e?.name === "NotAllowedError" ? t("Tap Listen again to play the audio.") : e.message; updateListen();
  }
}
function toggleListen(p) {
  const lang = getLang(), key = p.id + "|" + lang;
  if (NR.key === key && NR.state === "playing") { NR.audio?.pause(); NR.state = "paused"; updateListen(); return; }
  if (NR.key === key && NR.state === "paused" && NR.audio) { NR.audio.play().then(() => { NR.state = "playing"; updateListen(); }).catch(() => {}); return; }
  if (NR.key === key && NR.state === "loading") return;
  const resumeAt = NR.key === key && NR.state === "error" ? NR.part : 0;
  stopNarration(); NR.key = key;
  playPart(p.id, lang, resumeAt);
}
function listenLabel() {
  return { loading: [t("Loading audio…"), "play"], playing: [t("Pause"), "pause"], paused: [t("Resume"), "play"], played: [t("Listen again"), "play"] }[NR.state] || [t("Listen"), "play"];
}
function updateListen() {
  const b = document.getElementById("tourListen"); if (!b) return;
  const mine = NR.key === b.dataset.key;
  const [label, ico] = mine ? listenLabel() : [t("Listen"), "play"];
  b.replaceChildren(icon(ico, 18), el("span", null, label));
  b.setAttribute("aria-busy", String(mine && NR.state === "loading"));
  const st = document.getElementById("tourListenStatus");
  if (st) {
    st.textContent = mine && NR.state === "error" ? NR.err : mine && NR.state === "playing" && NR.parts > 1 ? t("Part {n} of {total}", { n: NR.part + 1, total: NR.parts }) : "";
    st.className = mine && NR.state === "error" ? "vh-small err-text" : "vh-small mut";
  }
}
function listenView(p) {
  const wrap = el("div", "tour-listen");
  const b = button("btn tour-listen-btn", "", () => toggleListen(p), { id: "tourListen", "data-testid": "tour-listen", "data-key": p.id + "|" + getLang(),
    "aria-describedby": "tourListenStatus" });
  wrap.append(b, el("span", "vh-small mut", null, { id: "tourListenStatus", role: "status", "data-testid": "tour-listen-status" }));
  queueMicrotask(updateListen);
  return wrap;
}

// ---------------------------------------------------------------- views
function locNote() {
  const p = el("p", "vh-small mut", null, { "data-testid": "tour-loc" });
  if (deps.getLoc?.()) { p.textContent = t("Location is on: we compare your photo with the places listed near you."); return p; }
  p.textContent = t("Turn on location for much better results: we then compare your photo with the places listed near you.") + " ";
  if (deps.startLoc) { const b = el("button", "linkish", t("Use my location"), { type: "button", "data-testid": "tour-use-loc" }); b.onclick = () => { deps.startLoc(); setTimeout(render, 1500); }; p.append(b); }
  return p;
}
function uploadButton() {
  const input = el("input", "sr", null, { type: "file", accept: "image/*", "data-testid": "tour-file", tabindex: "-1", "aria-hidden": "true" });
  input.onchange = () => fromFile(input.files?.[0]);
  const b = button("btn", t("Upload a photo"), () => input.click(), { "data-testid": "tour-upload" });
  const wrap = el("span"); wrap.append(b, input); return wrap;
}
function errorBox() {
  if (!S.err) return null;
  const box = el("div", "err-box", null, { role: "alert", "data-testid": "tour-error" });
  box.append(el("span", null, S.err));
  if (S.canvas && RETRYABLE.includes(S.errCode)) box.append(button("btn", t("Try again"), identify, { "data-testid": "tour-retry" }));
  return box;
}
function placeView(p) {
  const wrap = el("div", "tour-place");
  if (p.description || p.history) wrap.append(listenView(p));
  if (p.description) wrap.append(el("p", "vh-intro", p.description));
  if (p.history) wrap.append(el("p", "vh-small", p.history));
  if (p.dist_km != null) wrap.append(el("p", "vh-small mut", t("{km} km from you", { km: p.dist_km })));
  if (deps.attCard) wrap.append(deps.attCard(p));
  const ask = button("btn primary", t("Ask more about this place"), () => { dlg().close(); deps.ask?.(t("Tell me more about {name}: its history and what to see there.", { name: p.name })); }, { "data-testid": "tour-ask" });
  const again = button("btn", t("Snap another"), () => { S.phase = "start"; S.canvas = null; S.result = null; openCamera(); }, { "data-testid": "tour-again" });
  const acts = el("div", "vh-actions"); acts.append(ask, again); wrap.append(acts);
  const near = nearbyView(p);
  if (near) wrap.append(near);
  return wrap;
}
// "Also within walking distance": up to 3 listed places a short walk away. Each opens its own card in place (Save to trip, Maps), and
// "Plan a short walk" hands the route to the chat.
function nearbyView(p) {
  if (!p.nearby?.length) return null;
  const sec = el("section", "tour-near", null, { "data-testid": "tour-nearby", "aria-labelledby": "tourNearTitle" });
  sec.append(el("h4", null, t("Also within walking distance"), { id: "tourNearTitle" }));
  const list = el("ul", "tour-near-list");
  for (const n of p.nearby) {
    const li = el("li");
    const open = S.openNear === n.id;
    const b = button("tour-near-btn", "", () => { S.openNear = open ? null : n.id; render(); document.querySelector(`[data-near-id="${n.id}"]`)?.focus(); },
      { "data-testid": "tour-nearby-item", "data-near-id": n.id, "aria-expanded": String(open), "aria-controls": "tourNear-" + n.id });
    b.append(el("span", "tour-near-name", n.name), el("span", "vh-small mut", t("{min} min walk", { min: n.walk_min })));
    li.append(b);
    const card = el("div", "tour-near-card", null, { id: "tourNear-" + n.id });
    if (open) { if (n.description) card.append(el("p", "vh-small", n.description)); if (deps.attCard) card.append(deps.attCard(n)); } else card.hidden = true;
    li.append(card);
    list.append(li);
  }
  sec.append(list);
  const names = p.nearby.map((n) => n.name).join(", ");
  sec.append(button("btn", t("Plan a short walk"), () => { dlg().close(); deps.ask?.(t("I'm at {name}. Plan a short walk from here to {places}, in a sensible order, with what to see at each stop.", { name: p.name, places: names })); }, { "data-testid": "tour-walk" }));
  return sec;
}
function resultView() {
  const r = S.result, box = el("section", "vh-result", null, { id: "tourResult", "data-testid": "tour-result", "data-status": r.status });
  const h = (text) => el("h3", null, text, { tabindex: "-1" });
  if (S.chosen) { box.append(h(t("This looks like {name}", { name: S.chosen.name })), placeView(S.chosen)); return box; }
  if (r.status === "choose") {
    box.append(h(t("Which one is it?")), el("p", "vh-small mut", t("The photo could be either of these places near you.")));
    const row = el("div", "vh-actions");
    for (const p of r.places) row.append(button("btn", p.name, () => { S.chosen = p; S.openNear = null; render(); $("#tourResult h3")?.focus(); }, { "data-testid": "tour-option" }));
    box.append(row, notListed());
    return box;
  }
  if (r.status === "confirm") {
    const p = r.places[0];
    box.append(h(t("Is this {name}?", { name: p.name })));
    const row = el("div", "vh-actions");
    row.append(button("btn primary", t("Yes"), () => { S.chosen = p; S.openNear = null; render(); $("#tourResult h3")?.focus(); }, { "data-testid": "tour-yes" }),
      button("btn", t("No"), () => { S.result = { ...r, status: "unknown", places: [] }; render(); $("#tourResult h3")?.focus(); }, { "data-testid": "tour-no" }));
    box.append(row);
    return box;
  }
  box.append(h(t("We couldn't match this to a place in our list")));
  const g = r.guess;
  if (g?.place || g?.description) {
    const ai = el("div", "notice", null, { "data-testid": "tour-guess" });
    ai.append(el("strong", null, t("AI guess, not checked:") + " "), document.createTextNode([g.place, g.description].filter(Boolean).join(". ")));
    box.append(ai);
  }
  if (g?.text_seen) box.append(el("p", "vh-small", t("Text in the photo: {text}", { text: g.text_seen })));
  box.append(el("p", "vh-small mut", t("Tips: move closer, tap the building before Identify, or turn on location.")));
  box.append(button("btn", t("Snap another"), () => { S.phase = "start"; S.canvas = null; S.result = null; openCamera(); }, { "data-testid": "tour-again" }));
  return box;
}
function notListed() {
  const b = button("linkish", t("Neither of these"), () => { S.result = { ...S.result, status: "unknown", places: [] }; S.chosen = null; render(); }, { "data-testid": "tour-neither" });
  const p = el("p", "vh-small"); p.append(b); return p;
}
function stage() {
  const box = el("div", "tour-stage");
  if (S.phase === "camera") {
    const v = el("video", null, null, { id: "tourVideo", autoplay: "", playsinline: "", muted: "", "aria-label": t("Camera preview") });
    v.muted = true; v.srcObject = S.stream; v.play?.().catch(() => {});
    box.append(v);
    return box;
  }
  const c = S.canvas;
  const view = document.createElement("canvas");
  const k = Math.min(1, 900 / Math.max(c.width, c.height));
  view.width = Math.round(c.width * k); view.height = Math.round(c.height * k);
  view.getContext("2d").drawImage(c, 0, 0, view.width, view.height);
  view.setAttribute("role", "img"); view.setAttribute("aria-label", t("Your photo")); view.dataset.testid = "tour-photo";
  if (S.tap) {
    const g = view.getContext("2d"), b = cropBox(view.width, view.height, S.tap);
    g.lineWidth = 3; g.strokeStyle = "#F2B63F"; g.strokeRect(b.x + 1.5, b.y + 1.5, b.w - 3, b.h - 3);
  }
  if (S.phase === "shot") view.onclick = (e) => { const r = view.getBoundingClientRect(); S.tap = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; render(); };
  box.append(view);
  return box;
}
function render() {
  const d = dlg(); if (!d) return;
  const head = el("div", "vh-head");
  head.append(el("h2", null, t("Virtual tour guide"), { id: "tourTitle" }), button("icon vh-close", null, () => d.close(), { "aria-label": t("Close") }, "close"));
  const body = el("div", "vh-panel");
  if (S.phase === "start") {
    body.append(el("p", "vh-intro", t("Point your camera at a building or landmark and we'll tell you what it is, using only places we have checked.")),
      el("p", "vh-small mut", t("Your photo is only used to identify the place. It is not saved.")), locNote());
    const row = el("div", "vh-actions");
    row.append(button("btn primary", t("Open camera"), openCamera, { "data-testid": "tour-open" }, "camera"), uploadButton());
    body.append(row);
  } else if (S.phase === "camera") {
    body.append(stage());
    const row = el("div", "vh-actions");
    row.append(button("vh-rec", t("Snap"), snap, { "data-testid": "tour-snap" }, "camera"), button("btn", t("Cancel"), () => { stopCamera(); S.phase = "start"; render(); }));
    body.append(row);
  } else {
    body.append(stage());
    if (S.phase === "shot") {
      body.append(el("p", "vh-small mut", S.tap ? t("We'll focus on the marked area. Tap again to move it.") : t("Far away? Tap the building to focus on it.")));
      const row = el("div", "vh-actions");
      row.append(button("btn primary", t("Identify"), identify, { "data-testid": "tour-identify" }),
        button("btn", t("Retake"), () => { S.canvas = null; S.tap = null; openCamera(); }, { "data-testid": "tour-retake" }), uploadButton());
      body.append(row, locNote());
    } else if (S.phase === "busy") {
      const st = el("p", "vh-status", null, { role: "status", "data-testid": "tour-busy" });
      st.append(el("span", "vh-spin", null, { "aria-hidden": "true" }), el("span", null, t("Looking at your photo…")));
      body.append(st);
    } else if (S.phase === "result") body.append(resultView());
  }
  const err = errorBox(); if (err) body.append(err);
  d.replaceChildren(head, body);
}

export function openTour() {
  const d = dlg(); if (!d) return;
  S.phase = "start"; S.canvas = null; S.tap = null; S.result = null; S.chosen = null; S.err = null;
  render(); d.showModal();
}
function onClose() { if (S.suspended) return; stopCamera(); stopNarration(); S.canvas = null; S.tap = null; S.result = null; S.chosen = null; }

export function initTour(options = {}) {
  deps = { ...deps, ...options };
  const d = dlg(), btn = $("#tourBtn");
  if (!d || !btn) return;
  btn.onclick = () => openTour();
  d.addEventListener("close", onClose);
  onLangChange(() => { stopNarration(); if (d.open && S.phase !== "camera") render(); });
  const stop = () => { if (S.phase === "camera") { stopCamera(); S.phase = "start"; if (d.open) render(); } };
  window.addEventListener("pagehide", stop);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") { stop(); if (NR.state === "playing") { NR.audio?.pause(); NR.state = "paused"; updateListen(); } } });
}
