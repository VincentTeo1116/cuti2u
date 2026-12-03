// Voice helper dialog (R37-R40): "Listen to a local" (record -> transcribe -> explain) and "Speak for me" (type -> Malay -> check -> play).
// API economy, by design: the mic opens only on a tap; silent, empty or too-short recordings are never uploaded; one ASR call per recording
// (Retry re-sends the SAME recording, it never re-records); one model call per explanation; audio is made only when Play is pressed and
// replays come from memory. Recordings, transcripts and Malay text live only in this page's memory.
import { $, el, icon, toast } from "/ui.js";
import { t, N_, getLang, onLangChange } from "/i18n.js";
import { errText } from "/api.js";
import { ensureHuman, needsHuman, resetHuman } from "/human.js";
import { Recorder, supported, MAX_MS, MIN_MS, MAX_BYTES } from "/recorder.js";
import { checkMalay, verdict } from "/speakcheck.js";
import { createDictation, cancelAllDictation, setExternalBusy } from "/voiceinput.js";

const CONSENT_KEY = "cuti2u.voice.consent.v1", STYLE_KEY = "cuti2u.voice.style.v1";
// Developer diagnostics (?voicedebug=1): a recording is NOT sent automatically; it can be played back locally first (no upload, no cost),
// and the browser's duration is shown next to the duration ILMU reports. Debug texts are English only on purpose.
const DEBUG = typeof location !== "undefined" && new URLSearchParams(location.search).has("voicedebug");
// debug-only microphone processing overrides (&ns=0, &agc=0, &ec=1) to compare by ear in the local preview; production defaults unchanged
function debugAudioOverrides() {
  if (!DEBUG) return null;
  const q = new URLSearchParams(location.search), o = {};
  if (q.get("ns") === "0") o.noiseSuppression = false;
  if (q.get("agc") === "0") o.autoGainControl = false;
  if (q.get("ec") === "1") o.echoCancellation = true;
  return Object.keys(o).length ? o : null;
}
let serverDebug = false; // true only when ?voicedebug=1 AND the server runs with VOICE_DEBUG=1 (asked once via GET /api/voice/config)
const PROMPT_MODES = ["default", "none", "short"];
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* blocked storage: fine */ } } };

// ---------------------------------------------------------------- texts
const VERR = {
  network: N_("Network problem. Please check your connection and try again."),
  rate_limited: N_("Too many requests. Please wait a moment."),
  voice_quota_user: N_("You have reached today's limit for this voice feature. Please try again tomorrow."),
  voice_quota_global: N_("The voice helper has reached today's capacity. Please try again tomorrow."),
  voice_unavailable: N_("The voice helper is temporarily unavailable. Please try again."),
  voice_not_configured: N_("The voice helper is not set up on this server yet."),
  provider_quota: N_("The voice service has run out of credit for now. Please try again later."),
  provider_busy: N_("The voice service is busy. Please try again in a moment."),
  audio_too_large: N_("This recording is too large. Keep it under one minute."),
  unreadable_audio: N_("We could not read this recording. Please record again."),
  empty_audio: N_("The recording is empty. Please record again."),
  too_short: N_("The recording is too short. Hold the button a little longer."),
  unsupported_audio: N_("This recording format is not supported by the voice service."),
  asr_unavailable: N_("Transcription is temporarily unavailable. Please try again."),
  speak_unavailable: N_("We could not write this in Malay right now. Please try again."),
  tts_unavailable: N_("Audio isn't available right now. Use Show text instead."),
  tts_rejected: N_("This text could not be turned into speech. Try shorter or simpler text."),
  tts_empty: N_("No audio came back. Use Show text instead."),
  tts_disabled: N_("Spoken audio is switched off. Use Show text instead."),
  empty_transcript: N_("There is no text to explain."),
  transcript_too_long: N_("The text is too long to explain (maximum 2000 characters)."),
  capture_failed: N_("The recording didn't save properly. Please record again."),
  empty_text: N_("Please type what you want to say."),
  auth_required: N_("Please sign in to continue."),
};
const MICERR = {
  denied: N_("Microphone access was blocked. Allow the microphone for this site in your browser settings, then try again."),
  no_mic: N_("No microphone was found on this device."),
  busy: N_("The microphone is being used by another app. Close it and try again."),
  insecure: N_("The microphone only works on a secure (https) page."),
  unsupported: N_("This browser can't record audio here. Try Chrome or Safari, or open the page outside an in-app browser."),
  failed: N_("The microphone could not start. Please try again."),
};
const HINTS = [["auto", N_("Mixed (auto)")], ["en", N_("Mostly English")], ["ms", N_("Mostly Malay")], ["zh", N_("Mostly Chinese")]];
const L_SITUATIONS = [["food", N_("Food & drinks")], ["taxi", N_("Taxi & directions")], ["shop", N_("Shopping")], ["guide", N_("Tour or guide")], ["other", N_("Other")]];
const P_SITUATIONS = [["food", N_("Food & drinks")], ["taxi", N_("Taxi & directions")], ["shop", N_("Shopping")], ["other", N_("Other")]];
const STYLES = [["polite", N_("Polite"), N_("Standard Malay that suits anyone.")], ["natural", N_("Natural"), N_("How people really say it at shops and stalls.")], ["casual", N_("Casual"), N_("Relaxed local words such as boss and tapau.")]];
const BASIS = { checked: N_("From our checked list"), ai: N_("AI interpretation"), unclear: N_("Unclear") };
const DIR = { left: N_("left"), right: N_("right"), straight: N_("straight on"), uturn: N_("U-turn"), stop: N_("stop here"), reverse: N_("reverse") };
const ATTR = { sugar: N_("sugar"), ice: N_("ice"), milk: N_("milk"), spicy: N_("spice"), spice: N_("spice"), chilli: N_("chilli"), chili: N_("chilli"), onion: N_("onion"), salt: N_("salt"), oil: N_("oil"), sauce: N_("sauce"), garlic: N_("garlic"), egg: N_("egg"), peanut: N_("peanut"), peanuts: N_("peanut"), meat: N_("meat"), vegetables: N_("vegetables") };
const LEVEL = { less: N_("less {attr}"), none: N_("no {attr}"), more: N_("extra {attr}"), half: N_("half {attr}"), normal: N_("normal {attr}") };
const ISSUE = {
  missing_number: N_("The number {value} is missing or changed."),
  missing_price: N_("The price {value} is missing or changed."),
  added_price: N_("The Malay adds a price you did not give ({value})."),
  added_takeaway: N_("The Malay asks for takeaway, which you did not ask for."),
  pork_changed: N_("You asked for pork, but the Malay names a different meat."),
  not_malay: N_("This is not in Malay yet. Press Make it again."),
  missing_time: N_("The time or day is missing."),
  missing_negation: N_("Something you don't want is missing."),
  missing_level_less: N_("A \"less\" request is missing (for example less sugar)."),
  missing_level_none: N_("A \"no\" request is missing (for example no sugar)."),
  missing_level_more: N_("An \"extra\" request is missing."),
  missing_level_half: N_("A \"half\" request is missing."),
  missing_takeaway: N_("Takeaway is missing."),
  missing_dinein: N_("\"Eat here\" is missing."),
  missing_direction: N_("The direction \"{value}\" is missing."),
  missing_name: N_("The name \"{value}\" must stay exactly as it is."),
  missing_span: N_("\"{value}\" is not in the Malay text."),
  missing_qty: N_("The quantity {value} is missing for one of the items."),
  item_word: N_("Check the Malay word for \"{value}\"."),
  empty: N_("The Malay text is empty."),
};
function issueText(i) {
  if (i.code === "missing_level") return t(ISSUE["missing_level_" + i.value] || ISSUE.missing_level_less);
  const value = i.code === "missing_direction" && DIR[i.value] ? t(DIR[i.value]) : i.value;
  return ISSUE[i.code] ? t(ISSUE[i.code], { value }) : i.code;
}

// ---------------------------------------------------------------- state (memory only)
const S = {
  tab: "listen",
  consent: store.get(CONSENT_KEY) === "1",
  suspended: false,
  L: { hint: "auto", situation: "food", phase: "idle", rec: null, take: null, err: null, retryable: false, transcript: "", ex: null, exFor: "", exLang: "", exBusy: false, exErr: null,
    asr: null, partial: false, preview: null, promptMode: "default", history: [] },
  P: { text: "", style: ["polite", "natural", "casual"].includes(store.get(STYLE_KEY)) ? store.get(STYLE_KEY) : "natural", situation: "food", busy: false, err: null,
    res: null, src: "", malay: "", edited: false, check: null, confirmed: false, audio: "idle", audioErr: null, big: false },
};
let prefillChat = () => {};
// Speak for me voice input (R42): a dictation fills the request box; Make it local / TTS are never started automatically.
const SAY_MAX_MS = 20000;   // about 300 characters of speech at most
const SAY_MAX_CHARS = 300;  // the /api/voice/speak input limit: longer text is never cut silently, the user shortens it
let sayDict = null;
const sayTooLong = () => S.P.text.trim().length > SAY_MAX_CHARS;
const dlg = () => $("#voiceDlg");

// ---------------------------------------------------------------- network
async function human() {
  if (!needsHuman()) return;
  const d = dlg(), wasOpen = d.open;
  if (wasOpen) { S.suspended = true; d.close(); } // the Turnstile box lives in the composer, behind this modal
  // the dialog's "close" event is queued, so the flag is cleared only after it has surely been handled
  try { await ensureHuman(); } finally { if (wasOpen) { d.showModal(); setTimeout(() => { S.suspended = false; }, 0); } }
}

function failure(code, detail, status) {
  const e = new Error(VERR[code] ? t(VERR[code]) : errText(code, detail, status));
  e.code = code || (status ? "http_" + status : "network"); e.status = status || 0;
  return e;
}

async function post(path, body, { form = false, blob = false } = {}) {
  await human();
  const go = () => fetch(path, {
    method: "POST", credentials: "same-origin",
    headers: form ? { "x-requested-with": "cuti2u" } : { "x-requested-with": "cuti2u", "content-type": "application/json" },
    body: form ? body : JSON.stringify(body),
  });
  let res;
  try { res = await go(); } catch { throw failure("network"); }
  if (res.status === 403) { // the human pass expired between checks: get a new one and try once more
    let d = null; try { d = await res.clone().json(); } catch { /* not JSON */ }
    if (d?.code === "human_check_required") { resetHuman(); await human(); try { res = await go(); } catch { throw failure("network"); } }
  }
  if (!res.ok) { let d = null; try { d = await res.json(); } catch { /* empty body */ } throw failure(d?.code, d?.detail, res.status); }
  return blob ? res.blob() : res.json();
}

// ---------------------------------------------------------------- small builders
const fmtClock = (ms) => { const s = Math.min(60, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
function button(cls, label, onClick, attrs = {}, ico = null) {
  const b = el("button", cls, null, { type: "button", ...attrs });
  if (ico) b.append(icon(ico, 18));
  if (label) b.append(el("span", null, label));
  if (onClick) b.onclick = onClick;
  return b;
}
function chips(groupLabel, options, current, onPick, testid) {
  const wrap = el("div", "vh-chips", null, { role: "group", "aria-label": groupLabel, "data-testid": testid });
  for (const [value, label] of options) {
    const b = button("vh-chip", t(label), () => onPick(value), { "aria-pressed": String(value === current) });
    wrap.append(b);
  }
  return wrap;
}
function field(labelText, control) {
  const w = el("div", "vh-field");
  if (/^(TEXTAREA|INPUT|SELECT)$/.test(control.tagName)) {
    control.id ||= "vf" + Math.random().toString(36).slice(2, 8);
    w.append(el("label", "vh-label", labelText, { for: control.id }), control);
  } else w.append(el("p", "vh-label", labelText, { "aria-hidden": "true" }), control); // the chip group carries its own aria-label
  return w;
}
function errBox(msg, actions = []) {
  const b = el("div", "err-box", null, { role: "alert" });
  b.append(el("span", null, msg), ...actions);
  return b;
}
function status(text) { const p = el("p", "vh-status", null, { role: "status" }); p.append(el("span", "vh-spin", null, { "aria-hidden": "true" }), el("span", null, text)); return p; }

// transcript with the explained expressions highlighted
function marked(text, terms) {
  const low = text.toLowerCase(), ranges = [];
  for (const term of terms) {
    const tl = term.toLowerCase(); if (!tl) continue;
    let i = low.indexOf(tl);
    while (i >= 0) { ranges.push([i, i + tl.length]); i = low.indexOf(tl, i + tl.length); }
  }
  ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const p = el("p", "vh-transcript");
  let pos = 0;
  for (const [a, b] of ranges) {
    if (a < pos) continue;
    if (a > pos) p.append(document.createTextNode(text.slice(pos, a)));
    p.append(el("mark", null, text.slice(a, b)));
    pos = b;
  }
  if (pos < text.length) p.append(document.createTextNode(text.slice(pos)));
  return p;
}

// ---------------------------------------------------------------- render
function render() {
  const d = dlg();
  if (!d) return;
  const keepScroll = d.scrollTop;
  d.replaceChildren();
  const head = el("div", "vh-head");
  head.append(el("h2", null, t("Voice helper"), { id: "voiceTitle" }), button("icon vh-close", null, () => d.close(), { "aria-label": t("Close") }, "close"));
  const tabs = el("div", "vh-tabs", null, { role: "tablist", "aria-label": t("Voice helper") });
  for (const [k, label] of [["listen", N_("Listen to a local")], ["speak", N_("Speak for me")]]) {
    const b = button("vh-tab", t(label), () => { if (S.tab === k) return; sayDict?.cancel(); S.tab = k; render(); $(`#vtab-${k}`)?.focus(); }, { role: "tab", id: `vtab-${k}`, "aria-selected": String(S.tab === k), "aria-controls": "vpanel", "data-testid": "voice-tab-" + k });
    tabs.append(b);
  }
  const panel = el("div", "vh-panel", null, { id: "vpanel", role: "tabpanel", "aria-labelledby": `vtab-${S.tab}` });
  panel.append(...(S.tab === "listen" ? listenPanel() : speakPanel()));
  d.append(head, tabs, panel);
  if (S.P.big && S.tab === "speak") d.append(bigText());
  d.scrollTop = keepScroll;
}

function privacyNote() {
  const box = el("div", "vh-privacy");
  box.append(
    el("p", null, t("To transcribe, explain, translate or speak, your recording or text is sent to ILMU, an AI service by YTL AI Labs that processes data in Malaysia. cuti2u does not save your recordings, transcripts or Malay text; we keep only anonymous usage counts. Spoken phrases may be cached for up to 24 hours so that a repeat costs nothing.")),
    el("p", null, t("ILMU may keep request data for up to 30 days for operation and support. We ask it not to store the content, but we cannot guarantee how that applies to audio. ILMU says it does not use API requests to train its models.")),
  );
  return box;
}

// ---------- Listen to a local
function listenPanel() {
  const L = S.L, out = [];
  out.push(el("p", "mut vh-intro", t("Record what a local says to you. We write it down in the original languages and explain what they mean.")));
  if (!S.consent) {
    const c = el("section", "vh-consent", null, { "aria-labelledby": "vConsentH" });
    c.append(el("h3", null, t("Before you record"), { id: "vConsentH" }), privacyNote(), el("p", "vh-strong", t("Please ask people before you record them.")),
      button("btn primary", t("I understand"), () => { S.consent = true; store.set(CONSENT_KEY, "1"); render(); $("#vRec")?.focus(); }, { "data-testid": "voice-consent" }));
    out.push(c);
    return out;
  }
  const busy = ["starting", "recording", "stopping", "uploading"].includes(L.phase);
  out.push(field(t("Where are you?"), chips(t("Where are you?"), L_SITUATIONS, L.situation, (v) => { L.situation = v; render(); }, "voice-situation")));
  const hintWrap = chips(t("Language spoken"), HINTS, L.hint, (v) => { if (!busy) { L.hint = v; render(); } }, "voice-hint");
  out.push(field(t("Language spoken"), hintWrap));
  out.push(el("p", "mut vh-small", t("Keep \"Mixed\" when people switch languages. Pick one only if they speak just that language.")));

  // recorder
  const rec = el("section", "vh-rec-box", null, { "aria-label": t("Recorder") });
  if (!supported()) rec.append(errBox(t(MICERR[window.isSecureContext ? "unsupported" : "insecure"])));
  else if (L.phase === "recording" || L.phase === "starting" || L.phase === "stopping") {
    const stop = button("vh-rec on", t("Stop"), finishRec, { id: "vRec", "data-testid": "voice-stop", disabled: L.phase !== "recording" ? "" : null }, "stop");
    if (L.phase === "recording") stop.removeAttribute("disabled");
    const dot = el("span", "vh-dot", null, { "aria-hidden": "true", "data-on": String(L.phase === "recording") });
    const clock = el("p", "vh-clock", null, { id: "vClock", "aria-live": "off" });
    clock.append(dot, document.createTextNode(`${fmtClock(0)} / 1:00`));
    const msg = L.phase === "starting" ? t("Waiting for the microphone…") : L.phase === "stopping" ? t("Checking the recording…") : t("Recording… press Stop when they finish.");
    rec.append(stop, clock, el("p", "vh-status", msg, { role: "status" }));
  } else if (L.phase === "uploading") {
    rec.append(status(t("Transcribing…")));
  } else {
    rec.append(button("vh-rec", t("Record"), startRec, { id: "vRec", "data-testid": "voice-record" }, "mic"),
      el("p", "mut vh-small", t("Up to 1 minute. Press Stop when they finish.")));
  }
  if (L.phase === "dropout") {
    rec.append(el("div", "notice", t("Your microphone cut out for a moment during this recording, so some words may be missing. Please record again."), { role: "status", "data-testid": "voice-dropout" }),
      el("div", "vh-row", null));
    // Record again discards this recording (nothing is uploaded); Send anyway uploads it exactly once
    rec.lastChild.append(button("btn primary", t("Record again"), () => { L.take = null; L.phase = "idle"; startRec(); }, { "data-testid": "voice-dropout-again" }),
      button("btn", t("Send anyway"), () => { if (L.phase === "dropout") upload(); }, { "data-testid": "voice-dropout-send" }));
  }
  if (L.phase === "silent") {
    rec.append(el("div", "notice", t("We didn't hear any speech in this recording.")),
      el("div", "vh-row", null), );
    rec.lastChild.append(button("btn", t("Record again"), () => { L.take = null; L.phase = "idle"; startRec(); }), button("btn", t("Send anyway"), () => upload(), { "data-testid": "voice-send-anyway" }));
  }
  if (L.phase === "error" && L.err) {
    const acts = [];
    if (L.retryable && L.take) acts.push(button("btn", t("Try again"), () => upload(), { "data-testid": "voice-retry" }));
    acts.push(button("btn", t("Type it instead"), typeInstead));
    rec.append(errBox(L.err, acts));
  }
  out.push(rec);
  if (DEBUG) out.push(debugPanel());

  // transcript (editable): exactly what the speech-to-text service returned, kept apart from the AI explanation below
  if (L.phase === "done" || L.transcript) {
    if (L.partial && L.asr) out.push(el("div", "notice", t("The voice service only heard part of your recording ({heard} s of {sent} s). Record again, or correct the text before you press Explain.", { heard: L.asr.duration_s.toFixed(1), sent: L.asr.client_duration_s.toFixed(1) }), { role: "status", "data-testid": "voice-partial" }));
    const ta = el("textarea", "vh-text", null, { rows: "3", maxlength: "2000", id: "vTranscript", "data-testid": "voice-transcript", spellcheck: "false" });
    ta.value = L.transcript;
    ta.addEventListener("input", () => { L.transcript = ta.value; refreshExplainBtn(); });
    out.push(field(t("Speech-to-text: what the service heard (correct any mistakes)"), ta));
    const row = el("div", "vh-row");
    row.append(button("btn primary", L.ex ? t("Explain again") : t("Explain"), explainNow, { id: "vExplain", "data-testid": "voice-explain" }));
    out.push(row);
    queueMicrotask(refreshExplainBtn);
  }
  if (L.exBusy) out.push(status(t("Working out what they mean…")));
  if (L.exErr) out.push(errBox(L.exErr, [button("btn", t("Try again"), explainNow)]));
  if (L.ex && !L.exBusy) out.push(explanation(L.ex, L.exFor));
  return out;
}

function refreshExplainBtn() {
  const b = $("#vExplain"); if (!b) return;
  const text = S.L.transcript.trim();
  const same = S.L.ex && text === S.L.exFor && S.L.exLang === getLang();
  b.disabled = !text || S.L.exBusy || !!same; // no repeat call for the same text in the same language
}

function explanation(ex, text) {
  const sec = el("section", "vh-result", null, { "aria-labelledby": "vMeanH", "data-testid": "voice-explanation" });
  sec.append(el("h3", null, t("What they mean"), { id: "vMeanH", tabindex: "-1" }));
  if (ex.degraded?.includes("glossary_only")) sec.append(el("div", "notice", t("The AI explanation is unavailable right now, so only expressions from our checked list are explained.")));
  if (ex.degraded?.includes("quota")) sec.append(el("div", "notice", t("You have used today's AI explanations, so only expressions from our checked list are explained.")));
  if (ex.meaning) sec.append(el("p", "vh-meaning", ex.meaning));
  if (ex.translation) { sec.append(el("h4", null, t("Translation")), el("p", null, ex.translation)); }
  if (ex.unclear || ex.note) sec.append(el("div", "notice", ex.note || t("Some of this is unclear. A word may have been misheard: correct the text above and explain again.")));
  if (ex.expressions?.length) {
    sec.append(el("h4", null, t("Local words and expressions")), marked(text, ex.expressions.map((x) => x.term)));
    const list = el("ul", "vh-terms");
    for (const x of ex.expressions) list.append(termCard(x));
    sec.append(list);
  } else if (!ex.meaning) {
    sec.append(el("p", "mut", t("No local expressions from our checked list were found.")));
  }
  if (ex.ai_interpretation) sec.append(el("p", "mut vh-small", t("Parts of this are an AI interpretation. Check anything important with the person.")));
  const ask = el("div", "vh-row");
  ask.append(button("btn", t("Ask cuti2u about this"), () => {
    const q = t("A local told me: \"{text}\"", { text: text.slice(0, 600) });
    dlg().close();
    prefillChat(`${q}\n`);
  }, { "data-testid": "voice-ask" }));
  sec.append(ask, el("p", "mut vh-small", t("This copies the text into your chat box. If you send it, it is saved like any other chat message.")));
  return sec;
}

function termCard(x) {
  const li = el("li", "vh-term", null, { "data-basis": x.basis });
  const top = el("div", "vh-term-head");
  top.append(el("strong", null, x.term), el("span", "vh-badge", t(BASIS[x.basis] || BASIS.unclear)));
  li.append(top);
  if (x.basis === "checked") {
    if (x.literal) li.append(el("p", "mut", t("Literally: {text}", { text: x.literal })));
    li.append(el("p", null, x.meaning));
    if (x.here) li.append(el("p", null, t("Here: {text}", { text: x.here })));
    if (x.usage) li.append(el("p", "vh-usage", x.usage));
  } else if (x.basis === "ai") {
    li.append(el("p", null, x.meaning), el("p", "mut vh-small", t("AI interpretation, not from our checked list.")));
  } else {
    if (x.maybe) li.append(el("p", null, t("This word may have been misheard. It could be \"{word}\", but that was not what the speech-to-text service heard.", { word: x.maybe })));
    else li.append(el("p", null, t("Not enough context to be sure.")));
    if (x.possible?.length) { const ul = el("ul", "vh-possible"); for (const p of x.possible) ul.append(el("li", null, t("Possibly: {text}", { text: p }))); li.append(ul); }
  }
  return li;
}

async function startRec() {
  const L = S.L;
  if (!S.consent || ["starting", "recording", "stopping", "uploading"].includes(L.phase)) return;
  L.err = null; L.take = null; L.partial = false; L.asr = null; L.debugReason = null; L.history = []; dropPreview();
  const rec = new Recorder({
    audioOverrides: debugAudioOverrides(),
    onTick: (ms) => { const c = $("#vClock"); if (c?.lastChild) c.lastChild.textContent = `${fmtClock(ms)} / 1:00`; },
    onAutoStop: (why) => { if (why === "limit") toast(t("Stopped at the 1-minute limit.")); finishRec(); },
  });
  L.rec = rec; L.phase = "starting"; render();
  let ok;
  try { ok = await rec.start(); }
  catch (e) { L.rec = null; L.phase = "error"; L.err = t(MICERR[e.code] || MICERR.failed); L.retryable = false; render(); return; }
  if (!ok || L.rec !== rec) return; // the dialog was closed meanwhile
  L.phase = "recording"; render(); $("#vRec")?.focus();
}

async function finishRec() {
  const L = S.L, rec = L.rec;
  if (!rec || L.phase === "stopping") return;
  L.phase = "stopping"; render();
  const take = await rec.stop();
  L.rec = null;
  // a recording that could not be finalised is never uploaded: it might be incomplete
  if (!take || take.error) { L.phase = "error"; L.err = t(VERR.capture_failed); L.retryable = false; L.debugReason = take?.reason || "no_result"; render(); return; }
  if (!take.blob.size || take.ms < MIN_MS) { L.phase = "error"; L.err = t(VERR.too_short); L.retryable = false; render(); return; }
  if (take.blob.size > MAX_BYTES) { L.phase = "error"; L.err = t(VERR.audio_too_large); L.retryable = false; render(); return; }
  L.take = take;
  if (DEBUG) L.preview = { url: URL.createObjectURL(take.blob), size: take.blob.size, ms: take.ms, mime: take.mime, peak: take.peak, settings: take.settings, label: take.label,
    analysis: take.analysis, levels: take.levels, dropouts: take.dropouts, interruptions: take.interruptions, take };
  if (take.silent) { L.phase = "silent"; render(); return; } // no upload, no cost, unless the user insists
  // a gap inside the speech (local analysis) or a microphone interruption reported by the browser: words may be missing,
  // so it is NOT uploaded automatically. If the analysis was unavailable (dropouts === null) nothing is blocked.
  if (take.dropouts?.length || take.interruptions?.length) { L.phase = "dropout"; render(); return; }
  if (DEBUG) { L.phase = "review"; render(); return; } // debug: listen first, then send by hand
  upload();
}

function dropPreview() {
  if (S.L.preview) { try { URL.revokeObjectURL(S.L.preview.url); } catch { /* ignore */ } }
  S.L.preview = null;
}

// ?voicedebug=1 only (English only on purpose). Everything shown here is local: playing or downloading the recording costs nothing.
// The only buttons that reach ILMU are labelled "(1 ASR call)", and each press sends exactly once.
function debugPanel() {
  const L = S.L, box = el("section", "vh-debug", null, { "aria-label": "Voice debug", "data-testid": "voice-debug" });
  box.append(el("h4", null, "Debug: recording (local, free)"));
  if (L.preview) {
    const p = L.preview;
    box.append(el("audio", null, null, { controls: "", src: p.url, preload: "metadata" }));
    box.append(el("p", null, `Device: ${p.label || "?"} · Format: ${p.mime} · Size: ${(p.size / 1024).toFixed(1)} KB · Browser duration: ${(p.ms / 1000).toFixed(2)} s`));
    box.append(el("p", null, `Local analysis: ${p.analysis}${p.peak == null ? "" : ` · Peak RMS: ${p.peak.toFixed(3)}`}`));
    if (p.levels) box.append(el("p", null, `Loudness every 0.25 s (_ silent, . quiet, o speech, O loud): ${p.levels}`));
    box.append(el("p", null, `Dropouts (near-digital-zero gaps inside speech): ${p.dropouts == null ? "not analysed" : p.dropouts.length ? p.dropouts.map((d) => `${(d.at / 1000).toFixed(2)} s for ${d.ms} ms`).join(", ") : "none"}`));
    box.append(el("p", null, `Track interruptions (mute events): ${p.interruptions?.length ? p.interruptions.map((m) => `${(m.at / 1000).toFixed(2)} s for ${m.ms} ms`).join(", ") : "none"}`));
    if (p.settings) box.append(el("p", null, `Mic processing applied by the browser: echoCancellation=${p.settings.echoCancellation} · noiseSuppression=${p.settings.noiseSuppression} · autoGainControl=${p.settings.autoGainControl} · sampleRate=${p.settings.sampleRate ?? "?"} · channels=${p.settings.channelCount ?? "?"}`));
    const dl = el("a", "act", "Download recording", { href: p.url, download: `cuti2u-voice-${new Date().toISOString().replace(/[:.]/g, "-")}.${extFor(p.mime)}`, "data-testid": "voice-debug-download" });
    box.append(dl);
  } else box.append(el("p", "mut", "No recording in memory yet."));
  box.append(el("p", "mut", "Mic overrides for the next recording (URL): &ns=0 noise suppression off · &agc=0 auto gain off · &ec=1 echo cancellation on."));

  if (serverDebug) {
    box.append(el("h4", null, "ASR prompt mode (debug only; production always uses default)"));
    box.append(chips("ASR prompt mode", PROMPT_MODES.map((m) => [m, m]), L.promptMode, (v) => { L.promptMode = v; render(); }, "voice-debug-prompt"));
  } else box.append(el("p", "mut", "Prompt comparison is off: start the server with VOICE_DEBUG=1 to enable it."));

  const busy = L.phase === "uploading";
  if (L.phase === "review" && L.take) {
    const row = el("div", "vh-row");
    row.append(button("btn primary", `Send to transcribe with prompt "${serverDebug ? L.promptMode : "default"}" (1 ASR call)`, () => upload(), { "data-testid": "voice-debug-send" }));
    box.append(row);
  } else if (serverDebug && L.preview?.take && L.history.length && !busy) {
    const row = el("div", "vh-row");
    row.append(button("btn", `Re-send this SAME recording with prompt "${L.promptMode}" (1 ASR call)`, () => upload({ resend: true }), { "data-testid": "voice-debug-resend" }));
    box.append(row);
  }
  if (L.history.length) {
    box.append(el("h4", null, "Sends of this recording"));
    const ul = el("ul", "vh-debug-list");
    for (const h of L.history) {
      ul.append(el("li", null, `#${h.n} prompt=${h.prompt_mode} · hint=${h.hint_sent ?? "none"} · ILMU duration=${h.duration_s == null ? "not reported" : h.duration_s.toFixed(2) + " s"} (browser ${h.client_duration_s ?? "-"} s, ${h.duration_check}) · language echo=${h.language_echo ?? "null"} · segments=${h.segments ?? "?"}${h.seg_start != null ? ` [${h.seg_start}–${h.seg_end} s]` : ""} · text: "${h.text}"`));
    }
    box.append(ul);
  }
  if (L.debugReason) box.append(el("p", null, `Capture failure reason: ${L.debugReason}`));
  return box;
}

const extFor = (mime) => (/mp4|m4a|aac/.test(mime) ? "m4a" : /ogg/.test(mime) ? "ogg" : "webm");
async function upload(opts) {
  const L = S.L;
  const resend = opts?.resend === true && DEBUG && serverDebug; // only from the explicit debug button
  const take = resend ? L.preview?.take : L.take;
  if (!take || L.phase === "uploading") return;
  L.phase = "uploading"; L.err = null; render();
  const fd = new FormData();
  fd.append("audio", take.blob, "recording." + extFor(take.mime));
  fd.append("hint", L.hint);
  fd.append("duration_ms", String(Math.round(take.ms)));
  fd.append("lang", getLang());
  if (DEBUG && serverDebug) fd.append("prompt_mode", L.promptMode); // ignored by the server unless VOICE_DEBUG=1
  try {
    const r = await post("/api/voice/transcribe", fd, { form: true });
    L.asr = { duration_s: r.duration_s ?? null, client_duration_s: r.client_duration_s ?? null, partial: !!r.partial, duration_check: r.duration_check || "unavailable", format: r.format || null };
    if (DEBUG) L.history.push({ n: L.history.length + 1, text: r.text || "", ...L.asr, prompt_mode: r.debug?.prompt_mode || "default", hint_sent: r.debug?.hint_sent ?? (L.hint === "auto" ? null : L.hint), language_echo: r.debug?.language_echo ?? null, segments: r.debug?.segments ?? null, seg_start: r.debug?.seg_start ?? null, seg_end: r.debug?.seg_end ?? null });
    if (r.empty || !r.text) { L.phase = "error"; L.err = t("We couldn't hear any speech. Try again closer to the speaker."); L.retryable = false; L.take = null; render(); return; }
    L.take = null; // the audio is not kept once it has been transcribed (the debug preview keeps its own copy)
    L.transcript = r.text; L.ex = null; L.exErr = null; L.phase = "done";
    L.partial = !!r.partial && r.duration_s != null && r.client_duration_s != null;
    render();
    // the expected flow is stop -> transcript -> explanation with no extra tap; but an incomplete transcript is NOT explained
    // automatically (that would spend a model call on half a sentence): the user records again or corrects the text first
    if (!L.partial && !DEBUG) explainNow(); // in debug mode press Explain yourself, so comparing sends spends no model calls
  } catch (e) {
    L.phase = "error"; L.err = e.message;
    L.retryable = ["network", "asr_unavailable", "provider_busy", "rate_limited", "voice_unavailable"].includes(e.code) || e.status >= 500;
    render();
  }
}

function typeInstead() {
  const L = S.L;
  L.phase = "done"; L.err = null; L.take = null;
  render(); $("#vTranscript")?.focus();
}

async function explainNow() {
  const L = S.L, text = L.transcript.trim();
  if (!text || L.exBusy) return;
  L.exBusy = true; L.exErr = null; render();
  try {
    L.ex = await post("/api/voice/explain", { transcript: text, lang: getLang(), situation: L.situation });
    L.exFor = text; L.exLang = getLang();
  } catch (e) { L.exErr = e.message; }
  L.exBusy = false; render();
  $("#vMeanH")?.focus();
}

// ---------- Speak for me
function speakPanel() {
  const P = S.P, out = [];
  out.push(el("p", "mut vh-intro", t("Type what you want to say in English, Chinese or Malay. We turn it into natural Malaysian Malay that you can show or play to a local.")));
  const ta = el("textarea", "vh-text", null, { rows: "2", maxlength: "300", id: "vSay", "data-testid": "voice-say", placeholder: t("e.g. Two iced coffees, one with less sugar and one with no sugar, takeaway.") });
  ta.value = P.text;
  ta.addEventListener("input", () => {
    P.text = ta.value;
    const b = $("#vMake"); if (b) b.disabled = !P.text.trim() || P.busy || sayTooLong();
    const n = $("#vChanged"); if (n) n.hidden = !P.res || P.text.trim() === P.src;
    refreshSayLength();
  });
  out.push(field(t("What do you want to say?"), ta));
  out.push(el("div", "notice", null, { id: "vSayLong", role: "status", hidden: "" }));
  queueMicrotask(refreshSayLength);
  out.push(sayDictRow());
  if (P.fromVoice) out.push(el("p", "mut vh-small", t("From your voice: check the text before you continue.")));
  out.push(field(t("Situation"), chips(t("Situation"), P_SITUATIONS, P.situation, (v) => { P.situation = v; render(); }, "voice-speak-situation")));
  const styles = chips(t("Style"), STYLES, P.style, (v) => { P.style = v; store.set(STYLE_KEY, v); render(); }, "voice-style");
  out.push(field(t("Style"), styles), el("p", "mut vh-small", t(STYLES.find((s) => s[0] === P.style)[2])));
  const row = el("div", "vh-row");
  const make = button("btn primary", P.res ? t("Make it again") : t("Make it local"), makeLocal, { id: "vMake", "data-testid": "voice-make" });
  make.disabled = !P.text.trim() || P.busy || sayTooLong(); // over 300 characters: shorten first (never cut silently)
  row.append(make);
  out.push(row);
  if (P.busy) out.push(status(t("Writing it in Malay…")));
  if (P.err) out.push(errBox(P.err));
  if (P.res && !P.busy) out.push(speakResult());
  const priv = el("details", "vh-details");
  priv.append(el("summary", null, t("How your data is used")), privacyNote());
  out.push(priv);
  return out;
}

function refreshSayLength() {
  const n = $("#vSayLong"); if (!n) return;
  const len = S.P.text.trim().length;
  n.hidden = len <= SAY_MAX_CHARS;
  n.textContent = len > SAY_MAX_CHARS ? t("This is {n} characters. Please shorten it to 300 or fewer before you press Make it local.", { n: len }) : "";
}

// The microphone row under "What do you want to say?". Drawn from the dictation's state on every render (the controller holds no DOM).
function sayDictRow() {
  const row = el("div", "vh-row vh-dict", null, { "data-testid": "voice-say-dict" });
  if (!sayDict) return row;
  const D = sayDict.state, p = D.phase;
  const listenBusy = !!S.L.rec; // Listen to a local is recording: only one recording at a time
  if (p === "recording") {
    const clock = el("span", "vh-clock vh-dict-clock", null, { id: "vDictClock" });
    clock.append(el("span", "vh-dot", null, { "aria-hidden": "true", "data-on": "true" }), document.createTextNode(`${fmtClock(D.ms)} / ${fmtClock(SAY_MAX_MS)}`));
    row.append(button("btn vh-dict-on", t("Stop recording"), () => sayDict.stop(), { id: "vDict", "aria-pressed": "true", "data-testid": "voice-say-stop" }, "stop"), clock,
      el("span", "sr", t("Recording… press the button again when you finish."), { role: "status" }));
  } else if (p === "starting" || p === "stopping" || p === "uploading") {
    row.append(status(p === "starting" ? t("Waiting for the microphone…") : p === "stopping" ? t("Checking the recording…") : t("Transcribing…")));
  } else if (p === "confirm") {
    row.append(el("div", "notice", D.confirm === "silent" ? t("We didn't hear any speech in this recording.") : t("Your microphone cut out for a moment during this recording, so some words may be missing. Please record again."), { role: "status" }));
    // Record again: this recording is thrown away, nothing uploaded. Send anyway: exactly one upload.
    row.append(button("btn primary", t("Record again"), () => { sayDict.discard(); startSayDict(); }, { "data-testid": "voice-say-again" }),
      button("btn", t("Send anyway"), () => { if (sayDict.state.phase === "confirm") sayDict.send(); }, { "data-testid": "voice-say-send" }));
  } else {
    const mic = button("btn", t("Speak instead"), startSayDict, { id: "vDict", "aria-pressed": "false", "data-testid": "voice-say-mic" }, "mic");
    mic.disabled = listenBusy || S.P.busy || !navigator.onLine;
    row.append(mic);
    if (listenBusy) row.append(el("span", "mut vh-small", t("Stop the recording in Listen to a local first.")));
    if (p === "error" && D.message) {
      const acts = [];
      if (D.retry) acts.push(button("btn", t("Try again"), () => sayDict.send(), { "data-testid": "voice-say-retry" })); // the SAME recording, on tap only
      row.append(errBox(D.message, acts));
    }
  }
  return row;
}

function startSayDict() {
  if (!sayDict || S.L.rec) return;
  if (!S.consent) { S.consent = true; store.set(CONSENT_KEY, "1"); } // the privacy note is shown on this tab ("How your data is used")
  sayDict.start();
}

function onSayText(text) {
  const P = S.P;
  const cur = P.text;
  P.text = cur && !/\s$/.test(cur) ? cur + " " + text : cur + text; // added after anything already typed, never replacing it
  P.fromVoice = true;
  if (dlg()?.open && S.tab === "speak") {
    render();
    const ta = $("#vSay"); if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
  }
}

function intentRows(intent) {
  const rows = [];
  for (const it of intent.items) {
    const name = it.src || it.ms;
    const subs = it.mods.filter((m) => m.level !== "normal").map((m) => (m.attr ? t(LEVEL[m.level], { attr: ATTR[m.attr] ? t(ATTR[m.attr]) : m.attr }) : m.ms));
    rows.push({ head: it.qty != null ? t("{qty} × {item}", { qty: it.qty, item: name }) : name, subs });
  }
  if (intent.takeaway === true) rows.push({ head: t("Takeaway") });
  if (intent.takeaway === false) rows.push({ head: t("Eat here") });
  if (intent.destination) rows.push({ head: t("Go to: {place}", { place: intent.destination.src || intent.destination.ms }) });
  if (intent.directions.length) rows.push({ head: t("Directions: {list}", { list: intent.directions.map((d) => t(DIR[d])).join(", ") }) });
  if (intent.price) rows.push({ head: t("Price: RM{amount}", { amount: intent.price.amount.toFixed(2) }) });
  if (intent.datetime) rows.push({ head: t("When: {text}", { text: intent.datetime.src || intent.datetime.ms }) });
  for (const n of intent.negations) rows.push({ head: n.src || n.ms });
  for (const o of intent.other) rows.push({ head: o.src || o.ms });
  return rows;
}

function speakResult() {
  const P = S.P, sec = el("section", "vh-result", null, { "aria-labelledby": "vCheckH", "data-testid": "voice-speak-result" });
  const changed = el("div", "notice", t("Your request has changed. Press Make it again to update the Malay."), { id: "vChanged" });
  changed.hidden = P.text.trim() === P.src;
  sec.append(changed);
  // 1) the Malay to say, first and large; the tourist's original request is kept next to it (both stay as they are until edited)
  const say = el("div", "vh-say");
  say.append(el("h3", null, t("Say this in Malay"), { id: "vCheckH", tabindex: "-1" }), el("p", "mut vh-small vh-src", t("Your request: \"{text}\"", { text: P.src })));
  const ta = el("textarea", "vh-text vh-malay", null, { rows: "2", maxlength: "400", id: "vMalay", lang: "ms", "data-testid": "voice-malay", spellcheck: "false" });
  ta.value = P.malay;
  ta.addEventListener("input", () => { P.malay = ta.value; P.edited = true; P.confirmed = false; recheck(); renderCheck(); renderActions(); });
  say.append(field(t("In Malay (you can edit it)"), ta));
  sec.append(say, el("div", null, null, { id: "vCheckBox" }));
  // 2) what the tourist asked for, built by code from the extracted intent (not by the model's wording)
  const card = el("div", "vh-intent");
  card.append(el("h4", null, t("Check before you play it")), el("p", "mut vh-small", t("This is what we understood from your request:")));
  const rows = intentRows(P.res.intent);
  if (rows.length) {
    const ul = el("ul", "vh-intent-list");
    for (const r of rows) { const li = el("li", null, r.head); if (r.subs?.length) { const sub = el("ul"); for (const s of r.subs) sub.append(el("li", null, s)); li.append(sub); } ul.append(li); }
    card.append(ul);
  } else card.append(el("p", "mut", t("We could not break your request into parts, so please read the Malay carefully.")));
  if (P.res.intent.ambiguous?.length) { const ul = el("ul", "vh-ambig"); for (const q of P.res.intent.ambiguous) ul.append(el("li", null, q)); card.append(el("p", "vh-strong", t("Please check:")), ul); }
  sec.append(card);
  // 3) confirm -> Play / Replay audio / Show text (audio only ever on an explicit tap)
  sec.append(el("div", null, null, { id: "vActions" }));
  queueMicrotask(() => { renderCheck(); renderActions(); });
  return sec;
}

function recheck() {
  const P = S.P, intent = P.res.intent;
  const c1 = P.res.check?.c1 || [];
  const c2 = checkMalay(intent, P.malay, P.src);
  const issues = [...c1, ...c2.filter((b) => !c1.some((a) => a.code === b.code && a.value === b.value))];
  P.check = { status: verdict(issues, intent), issues, c1 };
}

function renderCheck() {
  const box = $("#vCheckBox"); if (!box) return;
  const P = S.P, st = P.check?.status || "review";
  const msg = { ok: N_("Checked: everything we understood from your request is in the Malay."), review: N_("Please check: some parts can't be checked automatically."), mismatch: N_("This Malay doesn't fully match your request:") }[st];
  const b = el("div", "vh-check", null, { "data-status": st, role: "status" });
  b.append(el("p", "vh-strong", t(msg)));
  const shown = P.check?.issues?.filter((i) => st === "mismatch" ? i.sev === "mismatch" : true) || [];
  if (shown.length) { const ul = el("ul"); for (const i of shown) ul.append(el("li", null, issueText(i))); b.append(ul); }
  if (P.edited) b.append(el("p", "mut vh-small", t("Edited by you.")));
  box.replaceChildren(b);
}

function renderActions() {
  const box = $("#vActions"); if (!box) return;
  const P = S.P, st = P.check?.status || "review";
  const blocked = st === "mismatch" && !P.edited;
  const wrap = el("div", "vh-actions");
  if (!P.confirmed) {
    const c = button("btn primary", t("Yes, that's what I mean"), () => { P.confirmed = true; renderActions(); $("#vPlay")?.focus(); }, { "data-testid": "voice-confirm" });
    c.disabled = blocked || !P.malay.trim();
    wrap.append(c);
    if (blocked) wrap.append(el("p", "mut vh-small", t("Fix the Malay or your request first, or press Make it again.")));
    box.replaceChildren(wrap);
    return;
  }
  const playing = P.audio === "playing", loading = P.audio === "loading";
  const play = button("btn primary", loading ? t("Loading audio…") : playing ? t("Playing…") : P.audio === "played" ? t("Replay audio") : t("Play"), playAudio, { id: "vPlay", "data-testid": "voice-play" }, "play");
  play.disabled = loading || playing;
  const show = button("btn", t("Show text"), () => { P.big = true; render(); $("#vBigClose")?.focus(); }, { "data-testid": "voice-show" }, "expand");
  wrap.append(play, show);
  if (P.audio === "error" && P.audioErr) wrap.append(errBox(P.audioErr));
  box.replaceChildren(wrap);
}

async function makeLocal() {
  const P = S.P, text = P.text.trim();
  if (!text || P.busy || text.length > SAY_MAX_CHARS) return;
  P.fromVoice = false;
  P.busy = true; P.err = null; render();
  try {
    const r = await post("/api/voice/speak", { text, style: P.style, lang: getLang(), situation: P.situation });
    Object.assign(P, { res: r, src: text, malay: r.malay, edited: false, check: r.check, confirmed: false, audio: "idle", audioErr: null });
  } catch (e) { P.err = e.message; }
  P.busy = false; render();
  $("#vCheckH")?.focus();
}

// audio: made once per exact text, replayed from memory
const audioUrls = new Map();
let player = null;
async function playAudio() {
  const P = S.P, text = P.malay.replace(/\s+/g, " ").trim();
  if (!text || !P.confirmed) return;
  let url = audioUrls.get(text);
  if (!url) {
    P.audio = "loading"; P.audioErr = null; renderActions(); renderBigActions();
    try {
      const blob = await post("/api/voice/tts", { text }, { blob: true });
      url = URL.createObjectURL(blob);
      audioUrls.set(text, url);
      if (audioUrls.size > 12) { const [k, u] = audioUrls.entries().next().value; URL.revokeObjectURL(u); audioUrls.delete(k); }
    } catch (e) { P.audio = "error"; P.audioErr = e.message; renderActions(); renderBigActions(); return; }
  }
  player ||= new Audio();
  player.onended = () => { P.audio = "played"; renderActions(); renderBigActions(); };
  player.onerror = () => { P.audio = "error"; P.audioErr = t(VERR.tts_unavailable); renderActions(); renderBigActions(); };
  player.src = url;
  P.audio = "playing"; renderActions(); renderBigActions();
  try { await player.play(); } catch { P.audio = "error"; P.audioErr = t("The audio could not start. Tap Play again, or use Show text."); renderActions(); renderBigActions(); }
}

// big, high-contrast text to show the screen to the local person; works with or without audio
function bigText() {
  const P = S.P, o = el("div", "vh-big", null, { role: "region", "aria-label": t("Show text"), "data-testid": "voice-big" });
  o.append(el("p", "vh-big-text", P.malay, { lang: "ms" }));
  o.append(el("div", "vh-row", null, { id: "vBigActions" }));
  queueMicrotask(renderBigActions);
  return o;
}
function renderBigActions() {
  const box = $("#vBigActions"); if (!box) return;
  const P = S.P;
  const play = button("btn", P.audio === "loading" ? t("Loading audio…") : P.audio === "playing" ? t("Playing…") : P.audio === "played" ? t("Replay audio") : t("Play"), playAudio, { "data-testid": "voice-big-play" }, "play");
  play.disabled = P.audio === "loading" || P.audio === "playing";
  box.replaceChildren(play, button("btn primary", t("Close"), () => { P.big = false; render(); $("#vPlay")?.focus(); }, { id: "vBigClose" }));
}

// ---------------------------------------------------------------- wiring
function onClose() {
  if (S.suspended) return; // closed only for the human check; it reopens by itself
  if (S.L.rec) { S.L.rec.cancel(); S.L.rec = null; }
  if (["starting", "recording", "stopping"].includes(S.L.phase)) S.L.phase = "idle";
  if (S.L.phase === "silent" || S.L.phase === "review" || S.L.phase === "dropout") { S.L.phase = "idle"; S.L.take = null; }
  dropPreview();
  try { player?.pause(); } catch { /* ignore */ }
  if (S.P.audio === "playing") S.P.audio = "played";
  S.P.big = false;
  sayDict?.cancel(); // a Speak dictation never continues (or uploads) after the dialog is closed
  $("#voiceBtn")?.focus();
}

export function openVoice(tab) {
  const d = dlg(); if (!d) return;
  if (tab) S.tab = tab;
  if (!d.open) cancelAllDictation(); // e.g. a chat-composer dictation: only one recording at a time
  render();
  if (!d.open) d.showModal();
  $(`#vtab-${S.tab}`)?.focus();
}

export function initVoice({ prefill } = {}) {
  const d = dlg(), btn = $("#voiceBtn");
  if (!d || !btn) return;
  if (prefill) prefillChat = prefill;
  setExternalBusy(() => !!S.L.rec); // Listen to a local holds the microphone: no dictation may start
  sayDict = createDictation({
    maxMs: SAY_MAX_MS, lang: getLang,
    transport: (fd) => post("/api/voice/transcribe", fd, { form: true }), // the dialog-aware request (Turnstile closes/reopens the dialog)
    onChange: () => { if (d.open && S.tab === "speak") render(); },
    onTick: (ms) => { const c = $("#vDictClock"); if (c?.lastChild) c.lastChild.textContent = `${fmtClock(ms)} / ${fmtClock(SAY_MAX_MS)}`; },
    onText: onSayText,
  });
  btn.onclick = () => openVoice();
  d.addEventListener("close", onClose);
  d.addEventListener("cancel", (e) => { if (S.P.big) { e.preventDefault(); S.P.big = false; render(); } }); // Esc first leaves Show text
  onLangChange(() => { if (d.open) render(); });
  if (DEBUG) fetch("/api/voice/config", { credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)).then((c) => { serverDebug = c?.debug === true; if (d.open) render(); }).catch(() => {});
  // leaving the page or hiding it stops the microphone (keeps what was recorded)
  const stopMic = () => { if (S.L.phase === "recording") finishRec(); };
  window.addEventListener("pagehide", stopMic);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") stopMic(); });
}
