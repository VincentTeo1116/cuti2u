// cuti2u chat UI v2. Requirements R1-R13 (see docs/REQUIREMENTS.md). No framework, no build step.
import { renderMd, toPlain, enhanceStopsFlow } from "/md.js";
import { $, el, icon, actBtn, toast, copyText, closeMenus, confirmBox, label, placeMenu, googleSignInLink } from "/ui.js";
import { t, N_, setLang, getLang, savedLang, onLangChange, LANGS } from "/i18n.js";
import { blankProfile, normProfile, profileIsBlank, chatProfile } from "/profile.js";
import { openSetup } from "/setup.js";
import { placeUrl } from "/maps.js";
import { bookingUrl } from "/booking.js";
import { weatherCredit, weatherChip, windowNote, fmtTime, forecastStrip } from "/weatherui.js";
import { headline, hasStyle } from "/quizcore.js";
import { openPlanner } from "/planner.js";
import { orderStates, planSentence } from "/plan.js";
import { REGIONS } from "/regions.js";
import { GATEWAY } from "/gateways.js";
import { errKey, errText } from "/api.js";
import { acct, loadMe, signInUrl, signOut, deleteAccount, pushProfile, pushChat, deleteRemoteChat, mergeChats, flushChats, flushDeletes, pendingDeletes, clearPendingDeletes } from "/account.js";
import { ensureHuman, resetHuman } from "/human.js";
import { initShares, rememberShare, forgetShares } from "/shares.js";
import { initTrips, saveButton, refreshTrips, activeTripId, relocalizeTrips, openSaveTripMenu } from "/trips.js";
import { initVoice } from "/voice.js";
import { initTour } from "/tour.js";
import { initMascot, setMascot } from "/mascot.js";
import { createDictation, cancelAllDictation, fmtClock } from "/voiceinput.js";
import { transcribeForm } from "/voiceapi.js";
import { openWaiterCard, relocalizeWaiter } from "/waiter.js";
import { cardNeeds, hasNeeds } from "/waiter-text.js";
import { loadPhotos, photosFor, photoStrip, photoFallback, relocalizeViewer } from "/photos.js";
import { openLongWeekends, stateOptions, nextLongWeekend, breakDates, breakName } from "/longweekend.js";
import { holidayName } from "/holidays.js";

// ---------------------------------------------------------------- storage (R8): browser only, in-memory if blocked
const LS = { chats: "cuti2u.chats.v2", profile: "cuti2u.profile.v1", sid: "cuti2u.sid", owner: "cuti2u.owner", theme: "cuti2u.theme.v1" };
const mem = {};
let storageBlocked = false;
const store = {
  get(k) { try { return localStorage.getItem(k) ?? mem[k] ?? null; } catch { storageBlocked = true; return mem[k] ?? null; } },
  set(k, v) { mem[k] = v; try { localStorage.setItem(k, v); } catch { storageBlocked = true; } },
  del(k) { delete mem[k]; try { localStorage.removeItem(k); } catch { /* blocked */ } },
};
function setTheme(theme) {
  const dark = theme === "dark";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  // The label says what pressing does, like the icon (moon -> "Dark mode", sun -> "Light mode"). A label that changes replaces
  // aria-pressed (a pressed "Light mode" would read as the opposite). The keys go into tSrc so a language switch keeps the right words.
  const key = dark ? "Light mode" : "Dark mode";
  document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
    button.removeAttribute("aria-pressed");
    button.dataset.tSrcAriaLabel = key; button.dataset.tSrcTitle = key;
    button.setAttribute("aria-label", t(key)); button.title = t(key);
    const span = button.querySelector("[data-t]");
    if (span) { span.dataset.tSrc = key; span.textContent = t(key); }
  });
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0B4F47" : "#F7F5F0");
}
// No choice saved yet: follow the phone or computer (and keep following it). Once Dark mode is pressed, that choice wins.
const osDark = window.matchMedia ? matchMedia("(prefers-color-scheme: dark)") : null;
const savedTheme = () => { const s = store.get(LS.theme); return s === "dark" || s === "light" ? s : null; };
setTheme(savedTheme() || (osDark?.matches ? "dark" : "light"));
osDark?.addEventListener?.("change", (e) => { if (!savedTheme()) setTheme(e.matches ? "dark" : "light"); });
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
const session = store.get(LS.sid) || (() => { const s = uid(); store.set(LS.sid, s); return s; })();

const ALLERGENS = ["peanut", "shellfish", "fish", "egg", "dairy", "gluten", "soy", "tree_nut", "sesame"];
const SAMPLES = [
  "3-day heritage trip in Penang",
  "Halal lunch in Melaka, no peanuts",
  "Apa makanan wajib cuba di Pulau Pinang?",
  "吉隆坡一日游，喜欢美食和历史",
  "2 days in Kuching for nature lovers",
  "Vegetarian dinner in Kuala Lumpur",
];
// English texts only: each one is translated with t() where it is drawn (module-level code runs before the language is known).
const STEPS = [
  { key: "understand", title: N_("Understand your question") },
  { key: "search", title: N_("Search the knowledge base") },
  { key: "rerank", title: N_("Rerank the candidates") },
  { key: "generate", title: N_("Generate the answer") },
];
// Fixed English sentences the server puts into the pipeline trace; registered here so they can be translated (unknown ones are shown as they are).
const SERVER_NOTES = [
  N_("Verified-halal places are moved to the top after reranking."),
  N_("Greeting recognised, so a fixed reply is used. No AI call was needed."),
  N_("The AI was unavailable, so deterministic rules extracted the constraints instead."),
  N_("Your saved profile (halal, allergies) is always merged in as a safety constraint."),
  N_("This is not a Malaysia travel or food question, so no search was run."),
  N_("No state or city was found, so I ask instead of guessing places."),
  N_("Nothing matched the filters, so no answer was generated."),
  N_("The AI was unavailable, so a template answer was built directly from the retrieved places."),
];
const STATUS_LABEL = { done: N_("done"), failed: N_("failed"), skipped: N_("skipped"), pending: N_("pending"), running: N_("running") };

let chats = [];
let activeId = null;
let profile = blankProfile();
let mode = "auto";
let loc = null;
let busy = false;
let gated = false;
let ctrl = null;
let live = null; // refs of the message currently streaming
const mounted = []; // refs of every bot message in the log, so a language switch can redraw their texts (the answer text itself is never touched)

function loadState() {
  try { const c = JSON.parse(store.get(LS.chats) || "[]"); if (Array.isArray(c)) chats = c.filter((x) => x && x.id && Array.isArray(x.messages)); } catch { chats = []; }
  // an answer that was still streaming when the tab closed can never finish: mark it interrupted instead of showing a spinner forever
  for (const c of chats) for (const m of c.messages) if (m.role === "assistant" && !m.finished) { m.finished = true; (m.notices = m.notices || []).push(N_("This answer was interrupted when the page closed.")); }
  try { const p = JSON.parse(store.get(LS.profile) || "null"); if (p) profile = normProfile(p, ALLERGENS); } catch { /* default */ }
}

// Persisted traces keep prompts only for the newest answers, so storage stays small.
function compactForStorage() {
  const bots = [];
  for (const c of chats) for (const m of c.messages) if (m.role === "assistant" && m.trace) bots.push(m);
  bots.sort((a, b) => (b.ts || 0) - (a.ts || 0));
  bots.slice(4).forEach((m) => { for (const s of Object.values(m.trace.steps || {})) { delete s.system; delete s.prompt; delete s.raw; delete s.top; } });
}
function save() {
  compactForStorage();
  let json = JSON.stringify(chats);
  while (json.length > 3_500_000 && chats.length > 1) { chats.pop(); json = JSON.stringify(chats); }
  store.set(LS.chats, json);
  if (storageBlocked) showBanner(t("Your browser blocks saving, so chats will be lost when you close this tab."));
}

const activeChat = () => chats.find((c) => c.id === activeId);

// ---------------------------------------------------------------- account data on this browser
// Push one chat and remember that it is on the server (chat.synced), so a failed push is retried later.
function syncChat(c) {
  const was = c.tooLargeAt;
  pushChat(c).then((ok) => { if (ok) save(); else if (c.tooLargeAt && !was) { save(); toast(t("This chat is too long to save to your account. It stays in this browser; start a new chat to keep syncing.")); } });
}
// Retry everything that never reached the server (after being offline, a failed request, or a closed tab).
let syncing = false;
async function syncAll() {
  if (syncing || !acct.signedIn || busy) return;
  syncing = true;
  try { await flushDeletes(); const r = await flushChats(chats); if (r.pushed) save(); } finally { syncing = false; }
}
// Sign-out and "someone else signed in" must not leave an account's chats or profile behind on a shared computer.
// Everything is still on the server and comes back at the next sign-in.
function wipeLocalAccountData() {
  chats = []; activeId = null;
  profile = blankProfile();
  store.del(LS.chats); store.del(LS.profile); store.del(LS.owner); clearPendingDeletes(); forgetShares();
}

// ---------------------------------------------------------------- small helpers
function showBanner(msg) { const b = $("#banner"); b.textContent = msg; b.hidden = !msg; }
const fmtMs = (ms) => (ms == null ? "" : ms >= 1000 ? (ms / 1000).toFixed(1) + " s" : Math.round(ms) + " ms");
// A new chat is stored with the English title "New chat" (sync and tests rely on it); only the display is translated.
const titleOf = (c) => (c && c.title !== "New chat" ? c.title : t("New chat"));
const nearBottom = (n) => n.scrollHeight - n.scrollTop - n.clientHeight < 140;
function updateToBottom() {
  const b = $("#toBottomBtn"), l = $("#log");
  if (!b || !l) return;
  b.hidden = l.scrollHeight <= l.clientHeight + 40 || nearBottom(l);
}

// ---------------------------------------------------------------- sidebar (R8)
function renderSidebar() {
  const ul = $("#chatList");
  ul.replaceChildren();
  if (!chats.length) { ul.append(el("li", "empty-list", t("No chats yet."))); return; }
  for (const c of chats) {
    const li = el("li", "chat-item");
    if (c.id === activeId) li.setAttribute("aria-current", "true");
    const open = el("button", "chat-open", null, { type: "button", "data-testid": "chat-item" });
    const n = Math.ceil(c.messages.length / 2);
    open.append(el("span", null, titleOf(c)), el("small", null, c.messages.length ? (c.messages.length > 2 ? t("{n} messages", { n }) : t("{n} message", { n })) : t("Empty")));
    open.onclick = () => { selectChat(c.id); closeDrawer(); };
    const ren = el("button", "mini", null, { type: "button", "aria-label": t("Rename chat {name}", { name: titleOf(c) }) });
    ren.append(icon("pencil", 20)); ren.onclick = () => startRename(c, li);
    const del = el("button", "mini danger", null, { type: "button", "aria-label": t("Delete chat {name}", { name: titleOf(c) }) });
    del.append(icon("trash", 20)); del.onclick = () => askDelete(c);
    li.append(open, ren, del);
    ul.append(li);
  }
}
function startRename(c, li) {
  const input = el("input", "rename-input", null, { type: "text", maxlength: "60", "aria-label": t("Chat name") });
  input.value = c.title;
  li.replaceChildren(input);
  input.focus(); input.select();
  let done = false;
  const finish = (ok) => { if (done) return; done = true; if (ok && input.value.trim()) { c.title = input.value.trim().slice(0, 60); c.updated = Date.now(); save(); syncChat(c); } renderSidebar(); if (c.id === activeId) $("#chatTitle").textContent = titleOf(c); };
  input.onkeydown = (e) => { if (e.key === "Enter") finish(true); if (e.key === "Escape") finish(false); };
  input.onblur = () => finish(true);
}
function askDelete(c) {
  const d = $("#confirm");
  $("#confText").textContent = t('"{name}" will be removed from this browser.', { name: titleOf(c) });
  d.returnValue = "";
  d.onclose = () => {
    if (d.returnValue !== "ok") return;
    chats = chats.filter((x) => x.id !== c.id); deleteRemoteChat(c.id);
    if (!chats.length) newChat(); else if (activeId === c.id) activeId = chats[0].id;
    save(); renderSidebar(); renderChat();
    toast(t("Chat deleted"));
  };
  d.showModal();
}
function newChat() {
  const cur = activeChat();
  if (cur && !cur.messages.length) { renderChat(); $("#q").focus(); return cur; } // reuse an empty chat instead of piling up blanks
  const c = { id: uid(), title: "New chat", created: Date.now(), updated: Date.now(), messages: [] };
  chats.unshift(c);
  if (chats.length > 30) chats.length = 30;
  activeId = c.id;
  save(); renderSidebar(); renderChat();
  return c;
}
function selectChat(id) { cancelAllDictation(); activeId = id; renderSidebar(); renderChat(); }

const drawerOpen = () => $("#sidebar").classList.contains("open");
function openDrawer() { $("#sidebar").classList.add("open"); $("#scrim").hidden = false; $("#menuBtn").setAttribute("aria-expanded", "true"); $("#newChat").focus(); }
function closeDrawer() { $("#sidebar").classList.remove("open"); $("#scrim").hidden = true; $("#menuBtn").setAttribute("aria-expanded", "false"); }

// ---------------------------------------------------------------- cards (R10)
const HALAL_LABEL = {
  jakim_certified: [N_("JAKIM certified"), ""], muslim_owned: [N_("Muslim-owned"), ""],
  pork_free: [N_("Pork-free, not certified"), "warn"], non_halal: [N_("Non-halal"), "bad"], unknown: [N_("Halal unverified"), "warn"],
};
// Safety net: the prompt forbids printing halal codes; if the model still does, the user sees the words (screen, copy, share).
const HALAL_CODES = /\b(jakim_certified|muslim_owned|pork_free|non_halal)\b/g;
const readable = (text) => String(text || "").replace(HALAL_CODES, (c) => t(HALAL_LABEL[c][0]));
const pinUrl = (x) => `https://www.google.com/maps/search/?api=1&query=${x.lat},${x.lng}`; // the user's own position: a pin is right here
// "Book / buy tickets": only for places with a checked official page. It opens the venue's own site; cuti2u takes no booking or payment.
function bookLink(x) {
  const u = bookingUrl(x.id); if (!u) return null;
  const a = el("a", "act book-link", null, { href: u, target: "_blank", rel: "noopener noreferrer", "data-testid": "book-link" });
  a.append(icon("ticket", 16), el("span", null, t("Book / buy tickets"))); return a;
}
function mapLink(x) { const a = el("a", "act map-link", null, { href: placeUrl(x), target: "_blank", rel: "noopener noreferrer", "data-testid": "map-link" }); a.append(icon("pin", 16), el("span", null, t("Open in Maps"))); return a; }
function restCard(r) {
  const c = el("article", "card");
  const ph = photoStrip(r.id, r.name) || photoFallback(r.name);
  c.classList.add("has-ph"); c.append(ph);
  c.append(el("h3", null, r.name));
  const row = el("div");
  const h = HALAL_LABEL[r.halal_status] || HALAL_LABEL.unknown;
  row.append(el("span", "badge " + h[1], t(h[0])));
  if (r.confidence !== "high") row.append(el("span", "badge warn", t("Details unverified")));
  if (r.vegetarian_options) row.append(el("span", "badge", t("Vegetarian options"), { "data-testid": "veg-options", title: t("Has some vegetarian dishes; not a vegetarian restaurant. Ask the staff.") }));
  if (r.far) row.append(el("span", "badge warn", t("Far from this day's stops"), { "data-testid": "meal-far" }));
  c.append(row);
  c.append(el("div", "mut", [r.city, (r.cuisine || []).map((x) => label("cuisine", x)).join(", "), r.price_myr?.[0] != null ? `RM${r.price_myr[0]}–${r.price_myr[1]}` : ""].filter(Boolean).join(" · ")));
  if (r.dist_km != null) c.append(el("div", "mut", t("{km} km away", { km: r.dist_km })));
  if (r.menu?.length) c.append(el("div", null, r.menu.slice(0, 3).join(", ")));
  if (r.transit) c.append(el("div", "mut", t("Transit: {text}", { text: r.transit })));
  if (r.allergens_present?.length) c.append(el("div", "mut", t("Contains: {list}", { list: r.allergens_present.map((x) => label("allergen", x)).join(", ") })));
  if (r.allergens_unknown) c.append(el("div", "mut", t("Allergens not checked: ask the staff")));
  const acts = el("div", "card-acts"); acts.append(mapLink(r), saveButton(r));
  if (hasNeeds(cardNeeds(profile))) { const w = actBtn("food", t("Ask the waiter"), { type: "button", "data-testid": "ask-waiter" }); w.onclick = () => showWaiter(); acts.append(w); }
  c.append(acts);
  return c;
}
function attCard(s) {
  const c = el("article", "card");
  const ph = photoStrip(s.id, s.name) || photoFallback(s.name);
  c.classList.add("has-ph"); c.append(ph);
  c.append(el("h3", null, s.name));
  const row = el("div");
  (s.categories || []).slice(0, 3).forEach((cat) => row.append(el("span", "badge", label("category", cat))));
  if (s.confidence === "low") row.append(el("span", "badge warn", t("Details unverified")));
  c.append(row);
  c.append(el("div", "mut", [s.city, s.hours, s.fee_myr?.[1] > 0 ? `RM${s.fee_myr[0]}–${s.fee_myr[1]}` : t("Free")].filter(Boolean).join(" · ")));
  if (s.access) c.append(el("div", "mut car-free", accessText(s.access), { "data-testid": "stop-access" }));
  else if (s.transit) c.append(el("div", "mut", t("Transit: {text}", { text: s.transit })));
  if (s.etiquette) c.append(el("div", "mut", t("Note: {text}", { text: s.etiquette })));
  const acts = el("div", "card-acts"); acts.append(mapLink(s), ...[bookLink(s)].filter(Boolean), saveButton(s)); c.append(acts);
  return c;
}
function stopsCredit() {
  const box = el("div", "mut small wx-credit", null, { "data-testid": "stops-source" });
  const label = t("Bus stops:"); box.append(label.endsWith("：") ? label : label + " ", el("a", null, "© OpenStreetMap contributors", { href: "https://www.openstreetmap.org/copyright", target: "_blank", rel: "noopener" }));
  return box;
}

function renderCards(host, cards) {
  host.replaceChildren();
  shownWaiter = hasNeeds(cardNeeds(profile)); // what the cards now show, so a profile sync that changes nothing does not redraw them
  if (!cards) return;
  if (cards.note === "few_verified_halal") host.append(el("div", "notice", t("Few verified-halal places matched, so unverified ones are included and clearly labelled.")));
  if (cards.plan) host.append(planSummary(cards.plan));
  const wxc = cards.weather;
  if (wxc && wxc.state === "ok" && cards.days) { const s = forecastStrip(cards.days.map((d) => ({ day: d.day, date: d.date, w: d.weather })), host); if (s) host.append(s); }
  if (wxc) weatherNotices(host, wxc, cards);
  if (cards.days) {
    let prev = null;
    for (const d of cards.days) {
      if (cards.plan && prev && REGIONS[prev] && REGIONS[d.region] && REGIONS[prev].east !== REGIONS[d.region].east) host.append(el("div", "notice", t("A flight is needed here, between Peninsular Malaysia and Borneo.")));
      prev = d.region;
      const dl = el("div", "daylabel", null, { "data-testid": "day-label", "data-jump-day": String(d.day) });
      dl.append(el("span", null, [t("Day {n}", { n: d.day }), d.date ? shortDate(d.date) : "", cards.plan && REGIONS[d.region] ? t(REGIONS[d.region].name) : ""].filter(Boolean).join(" · ")));
      // public / school holidays on this day (official lists, added by the server)
      if (d.holidays?.length) dl.append(el("span", "badge hol-badge", d.holidays.map((h) => holidayName(h, getLang()) + (h.expected ? " · " + t("expected") : "")).join(", "), { "data-testid": "day-holiday", title: t("Public holiday: expect crowds; some places may close or change hours.") }));
      if (d.school) dl.append(el("span", "badge", t("School holidays"), { "data-testid": "day-school", title: t("Schools are on holiday, so places may be busier.") }));
      const chip = weatherChip(d.weather); if (chip) { dl.append(chip); const wn = windowNote(d.weather); if (wn) dl.append(el("span", "mut wx-note", wn)); }
      if (d.reordered) dl.append(el("span", "badge", t("Moved for the weather"), { "data-testid": "wx-moved" }));
      host.append(dl);
      const g = el("div", "cards");
      d.stops.forEach((s) => g.append(attCard(s)));
      (d.meals || []).forEach((m) => g.append(restCard(m)));
      host.append(g);
    }
  } else if (cards.items?.length) {
    const g = el("div", "cards");
    cards.items.forEach((r) => g.append(restCard(r)));
    host.append(g);
  }
  // bus-stop names come from OpenStreetMap (ODbL): credit it under any plan or list that shows one
  const shown = [...(cards.days || []).flatMap((d) => [...(d.stops || []), ...(d.meals || [])]), ...(cards.items || [])];
  if (shown.some((x) => x.transit || x.access?.stop)) host.append(stopsCredit());
  const hasAlert = (cards.days || []).some((d) => (d.meals || []).some((m) => m.allergens_present?.length || (profile.halal && m.halal_status === "non_halal")))
    || (cards.items || []).some((r) => r.allergens_present?.length || (profile.halal && r.halal_status === "non_halal"));
  if (hasAlert) setMascot("alert", 4500);
}

// Notices above an answer that has dates: what the forecast covers, what was rearranged, why there is none. Wording is plain and hedged.
function weatherNotices(host, wx, cards) {
  if (wx.state === "unavailable") host.append(el("div", "notice", t("The weather forecast is not available right now. Please check the forecast before you go."), { "data-testid": "wx-unavailable" }));
  if (wx.state === "beyond") host.append(el("div", "notice", t("These dates are more than 16 days away, so there is no forecast yet. Check again closer to the trip."), { "data-testid": "wx-beyond" }));
  if (wx.moved?.length) host.append(el("div", "notice", t("To keep outdoor places for the driest days, we moved some plans between days: {days}.", { days: wx.moved.map((n) => t("Day {n}", { n })).join(", ") }), { "data-testid": "wx-rearranged" }));
  if (wx.state === "ok" && wx.updated) host.append(weatherCredit());
  if (wx.state === "ok" && wx.single) { const row = el("div", "daylabel", null, { "data-testid": "wx-single" }); row.append(el("span", null, shortDate(wx.single.date)), weatherChip(wx.single) || ""); const wn = windowNote(wx.single); if (wn) row.append(el("span", "mut wx-note", wn)); host.append(row); }
  for (const s of wx.season || []) host.append(el("div", "notice", t(s), { "data-testid": "wx-season" }));
}

// ---------------------------------------------------------------- trip planner (R36)
const shortDate = (iso) => new Date(iso + "T00:00:00Z").toLocaleDateString({ en: "en-MY", ms: "ms-MY", zh: "zh-CN" }[getLang()] || "en-MY", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const gwShort = (id) => t(GATEWAY[id].name).replace(/\s*[(（].*[)）]\s*$/, "");
function planSummary(p) {
  const box = el("div", "plan-sum", null, { "data-testid": "plan-summary" });
  box.append(el("div", "plan-route", [gwShort(p.from.id), ...p.order.map((o) => t(o.name)), gwShort(p.to.id)].join("  →  ")));
  const lines = [];
  if (p.start) lines.push(shortDate(p.start) + (p.end && p.end !== p.start ? " – " + shortDate(p.end) : ""));
  lines.push(t("{n} days", { n: p.days }) + (p.days_defaulted ? " (" + t("suggested") + ")" : ""));
  box.append(el("div", "mut", lines.join(" · ")));
  if (p.days_planned < p.days) box.append(el("div", "notice", t("We found places for {a} of your {b} days.", { a: p.days_planned, b: p.days })));
  if (p.flights) box.append(el("div", "notice", t("This route includes a flight between Peninsular Malaysia and Borneo, which is not included in the plan.")));
  const c = p.budget || p.cost;
  if (c) {
    const mn = p.budget ? p.budget.est_min : c.min, mx = p.budget ? p.budget.est_max : c.max;
    const row = el("div", "plan-budget", t("Estimated food and attraction fees: RM{min}-{max} per person.", { min: mn, max: mx }), { "data-testid": "plan-budget" });
    if (p.budget) {
      const msg = { within: N_("That is within your RM{budget} budget."), tight: N_("That is close to your RM{budget} budget."), over: N_("That is above your RM{budget} budget.") }[p.budget.status];
      row.append(" ", el("strong", p.budget.status === "over" ? "bad" : null, t(msg, { budget: p.budget.rm })));
    }
    box.append(row, el("div", "mut", t("Hotels, flights and transport are not included.") + (c.unknown_prices || c.unknown ? " " + t("{n} prices are unknown and not counted.", { n: c.unknown_prices || c.unknown }) : "")));
  }
  return box;
}
// What the user sees as their own message (in their language); the English sentence is what the server reads.
function planText(plan) {
  const { order } = orderStates(plan);
  const parts = [t("Plan a trip") + ": " + order.map((c) => t(REGIONS[c].name)).join(", "), t("{n} days", { n: plan.days }), t("Arrive: {name}", { name: gwShort(plan.from) })];
  if (plan.to !== plan.from) parts.push(t("Leave: {name}", { name: gwShort(plan.to) }));
  if (plan.start) parts.push(shortDate(plan.start) + (plan.end && plan.end !== plan.start ? " – " + shortDate(plan.end) : ""));
  if (plan.budget) parts.push("RM" + plan.budget);
  return parts.join(" · ");
}
let lastPlan = null;
// initial: dates from the long-weekend list ({start, end, days}); otherwise the last plan is offered again
async function startPlan(initial) {
  if (busy) return;
  const plan = await openPlanner({ initial: initial ? { ...(lastPlan || {}), ...initial } : lastPlan || {} });
  if (!plan) return;
  lastPlan = plan;
  const { order } = orderStates(plan);
  const title = t("Trip: {states}", { states: order.map((c) => t(REGIONS[c].name)).join(", ") });
  const api = { states: plan.states, from: plan.from, to: plan.to, start: plan.start || undefined, end: plan.end || undefined, days: plan.days, budget: plan.budget ?? undefined };
  await send(planText(plan), { wire: planSentence(plan, order), plan: api, title });
}

// ---------------------------------------------------------------- pipeline panel (R4, R5)
function kv(pairs) {
  const d = el("div", "kv");
  for (const [k, v] of pairs) if (v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && !v.length)) d.append(el("span", "badge", `${k}: ${Array.isArray(v) ? v.join(", ") : v}`));
  return d;
}
function scoreTable(rows, cols) {
  const wrap = el("div", "tbl-wrap");
  const tbl = el("table", "tbl");
  const head = el("tr");
  cols.forEach((c) => head.append(el("th", null, c.h)));
  tbl.append(head);
  const max = Math.max(0.0001, ...rows.map((r) => Number(r.score ?? r.relevance ?? 0)));
  rows.forEach((r, i) => {
    const tr = el("tr");
    for (const c of cols) {
      const td = el("td", c.num ? "num" : null);
      if (c.bar) { const b = el("div", "bar"); const s = el("span"); s.style.width = Math.max(2, Math.round((Number(c.v(r, i)) / max) * 100)) + "%"; b.append(s); td.append(b); }
      else td.textContent = c.v(r, i);
      tr.append(td);
    }
    tbl.append(tr);
  });
  wrap.append(tbl);
  return wrap;
}

function stepBody(key, s, trace) {
  const frag = document.createDocumentFragment();
  if (key === "understand") {
    frag.append(kv([[t("method"), s.method === "ai" ? t("AI ({model})", { model: s.model || "" }) : t("rules (AI unavailable)")], [t("intent"), s.result?.intent], [t("region"), s.result?.region], [t("language"), s.result?.language],
      [t("halal"), s.result?.halal_required ? t("required") : null], [t("avoid"), (s.result?.avoid_allergens || []).map((x) => label("allergen", x))], [t("days"), s.result?.days], [t("near me"), s.result?.near_me ? t("yes") : null]]));
    if (s.note) frag.append(el("div", "step-sum", t(s.note)));
    if (s.reason) frag.append(el("div", "notice", t("Why rules were used: {reason}", { reason: s.reason })));
  } else if (key === "search") {
    frag.append(kv([[t("searching"), s.kind], [t("method"), s.method === "semantic" ? t("semantic (bge-m3 embeddings)") : s.method === "keyword" ? t("keyword (embeddings unavailable)") : null], [t("rows after SQL filters"), s.sql_rows], [t("candidates scored"), s.candidates]]));
    if (s.filters?.length) { const f = el("div", "kv"); s.filters.forEach((x) => f.append(el("span", "badge", x))); frag.append(el("div", "step-sum", t("Hard filters applied before any AI ranking:")), f); }
    if (s.halal_fallback) frag.append(el("div", "notice", t("Few verified-halal places existed, so unverified ones were allowed and labelled.")));
    if (s.top?.length) {
      const d = el("details");
      d.append(el("summary", null, t("Top {n} by similarity", { n: s.top.length })));
      d.append(scoreTable(s.top, [{ h: "#", v: (r, i) => i + 1, num: true }, { h: t("Place"), v: (r) => r.name }, { h: t("Score"), v: (r) => r.score, num: true }, { h: "", v: (r) => r.score, bar: true }]));
      frag.append(d);
    }
  } else if (key === "rerank") {
    frag.append(kv([[t("method"), s.method === "ai" ? t("AI reranker ({model})", { model: s.model || "" }) : s.method === "skipped" ? t("skipped (one candidate)") : t("similarity order (reranker unavailable)")], [t("inputs"), s.inputs]]));
    if (s.note) frag.append(el("div", "step-sum", t(s.note)));
    if (s.results?.length) {
      const d = el("details");
      d.append(el("summary", null, t("Show the new ranking")));
      d.append(scoreTable(s.results, [{ h: t("New"), v: (r, i) => i + 1, num: true }, { h: t("Place"), v: (r) => r.name }, { h: t("Relevance"), v: (r) => (r.relevance == null ? "–" : r.relevance), num: true },
        { h: t("Was"), v: (r) => "#" + r.before, num: true }]));
      frag.append(d);
    }
  } else if (key === "generate") {
    frag.append(kv([[t("method"), s.method === "ai" ? t("AI ({model})", { model: s.model || "" }) : s.method === "template" ? t("template (AI unavailable)") : s.method], [t("first word"), s.ttft_ms != null ? fmtMs(s.ttft_ms) : null], [t("characters"), s.chars], [t("places in prompt"), s.context_items]]));
    if (s.note && (s.method === "template" || s.chars)) frag.append(el("div", "step-sum", t(s.note))); // otherwise the summary line already is this note
    if (s.reason) frag.append(el("div", "notice", t("Why: {reason}", { reason: s.reason })));
  }
  return frag;
}

function stepSummary(key, s) {
  if (!s) return "";
  if (s.status === "running") return t("Working…");
  if (key === "understand" && s.result) return `${s.result.intent || ""}${s.result.region ? " · " + s.result.region : ""}${s.result.halal_required ? " · " + t("halal") : ""}${s.result.avoid_allergens?.length ? " · " + t("no {list}", { list: s.result.avoid_allergens.map((x) => label("allergen", x)).join("/") }) : ""}`;
  if (key === "search" && s.candidates != null) return t("{rows} rows after filters → {n} candidates", { rows: s.sql_rows, n: s.candidates });
  if (key === "rerank" && s.results) return t("{n} kept from {inputs}", { n: s.results.length, inputs: s.inputs });
  if (key === "generate") return s.method === "template" ? t("template answer") : s.chars ? t("{n} characters", { n: s.chars }) : t(s.note || "");
  return t(s.note || "");
}

function renderPipeline(m, ol, finished) {
  const steps = m.trace?.steps || {};
  const list = steps.shortcut ? [{ key: "shortcut", title: N_("Instant reply") }] : STEPS;
  ol.replaceChildren();
  for (const def of list) {
    let s = steps[def.key];
    let status = s ? (s.status === "start" ? "running" : s.status) : (finished ? "skipped" : "pending");
    if (s && s.status === "start" && finished) status = "failed";
    if (steps.clarify && ["search", "rerank", "generate"].includes(def.key) && !s) status = "skipped";
    const li = el("li", "step"); li.dataset.status = status; li.dataset.step = def.key;
    const dot = el("span", "dot", status === "done" ? "" : status === "failed" ? "!" : status === "skipped" ? "–" : status === "running" ? "…" : String(list.indexOf(def) + 1), { "aria-hidden": "true" });
    if (status === "done") dot.append(icon("check", 14));
    const body = el("div");
    const h = el("div", "step-h");
    h.append(el("b", null, t(def.title)), el("span", "badge " + (status === "failed" ? "bad" : status === "skipped" ? "warn" : ""), t(STATUS_LABEL[status])));
    if (s?.ms != null) h.append(el("span", "ms", fmtMs(s.ms)));
    body.append(h);
    const sum = stepSummary(def.key, s && { ...s, status });
    if (sum) body.append(el("div", "step-sum", sum));
    if (s && s.status !== "start" && def.key !== "shortcut") body.append(stepBody(def.key, s, m.trace)); // an instant reply's only detail is its note, already the summary line
    if (status === "skipped" && steps.clarify && def.key === "search") body.append(el("div", "step-sum", t(steps.clarify.note || "")));
    li.append(dot, body);
    ol.append(li);
  }
}

// One quiet status line above the answer: a live label while generating, "Completed N steps in T" when done.
// Clicking it opens the step details IN PLACE, directly underneath (never off-screen below a long answer).
const STRIP_LABEL = { understand: N_("Understand"), search: N_("Search"), rerank: N_("Rerank"), generate: N_("Answer"), shortcut: N_("Instant reply") };
const LIVE_LABEL = { understand: N_("Understanding your question…"), search: N_("Searching the knowledge base…"), rerank: N_("Ranking the best matches…"), generate: N_("Writing the answer…"), shortcut: N_("Replying…") };
function stepStatus(m, key, finished) {
  const steps = m.trace?.steps || {};
  const s = steps[key];
  if (s) return s.status === "start" ? (finished ? "failed" : "running") : s.status;
  if (steps.clarify && ["search", "rerank", "generate"].includes(key)) return "skipped";
  return finished ? "skipped" : "pending";
}
function stripText(m, finished) {
  const steps = m.trace?.steps || {};
  const keys = steps.shortcut ? ["shortcut"] : STEPS.map((x) => x.key);
  const sts = keys.map((k) => stepStatus(m, k, finished));
  const failed = keys.find((k, i) => sts[i] === "failed");
  const running = keys.find((k, i) => sts[i] === "running");
  const total = m.trace?.total;
  if (failed) return { state: "failed", text: t("Stopped at: {step}", { step: t(STRIP_LABEL[failed]) }) };
  if (!finished) return { state: "running", text: running ? t(LIVE_LABEL[running]) : t("Working…") };
  if (steps.shortcut) return { state: "done", text: t("Instant reply, no search needed") };
  if (steps.clarify) return { state: "done", text: t("Asked a follow-up question") };
  const done = sts.filter((x) => x === "done").length;
  const vars = { n: done, time: total ? fmtMs(total) : "" };
  const text = total ? (done === 1 ? t("Completed {n} step in {time}", vars) : t("Completed {n} steps in {time}", vars)) : (done === 1 ? t("Completed {n} step", vars) : t("Completed {n} steps", vars));
  return { state: "done", text };
}
function renderStrip(m, strip, finished, open) {
  const { state, text } = stripText(m, finished);
  strip.replaceChildren();
  const ind = el("span", "ind", null, { "aria-hidden": "true" }); ind.dataset.state = state;
  if (state === "done") ind.append(icon("check", 12)); else if (state === "failed") ind.textContent = "!";
  const chev = el("span", "chev"); chev.append(icon("chevron", 14));
  strip.append(ind, el("span", "strip-text", text), chev);
  strip.dataset.state = state;
  strip.setAttribute("aria-label", open ? t("{text}. Hide details", { text }) : t("{text}. Show details", { text }));
}

// ---------------------------------------------------------------- message DOM
function mountUser(m) {
  const row = el("div", "msg user"); row.dataset.id = m.id;
  const b = el("div", "bubble", m.content);
  row.append(b);
  $("#log").append(row);
}
function lastBotId() { const c = activeChat(); for (let i = c.messages.length - 1; i >= 0; i--) if (c.messages[i].role === "assistant") return c.messages[i].id; return null; }

function mountBot(m, streaming) {
  const row = el("div", "msg bot"); row.dataset.id = m.id; row.dataset.testid = "bot-message"; row.setAttribute("data-testid", "bot-message");
  const body = el("div", "body");
  const bubble = el("div", "bubble"); bubble.setAttribute("data-testid", "bot-text");
  const errHost = el("div");
  const cardsHost = el("div");
  const notes = el("div");
  const actions = el("div", "actions");
  // Pipeline (R4): a slim progress strip ABOVE the answer; the full details sit BELOW it, closed until asked for,
  // so the answer stays the focus.
  const pipe = el("div", "pipe"); pipe.setAttribute("data-testid", "pipeline");
  const detailsId = "pd-" + m.id;
  const strip = el("button", "strip", null, { type: "button", "aria-expanded": "false", "aria-controls": detailsId, "data-testid": "pipeline-toggle" });
  const details = el("section", "pipe-details", null, { id: detailsId, "aria-label": t("How this answer was made"), "data-testid": "pipeline-details" });
  details.hidden = true;
  const ol = el("ol", "steps");
  details.append(ol);
  pipe.append(strip, details);
  body.append(pipe, bubble, errHost, cardsHost, notes, actions);
  row.append(body);
  $("#log").append(row);
  strip.onclick = () => {
    details.hidden = !details.hidden;
    strip.setAttribute("aria-expanded", String(!details.hidden));
    refs.setPipe();
    if (!details.hidden) details.scrollIntoView({ block: "nearest", behavior: "smooth" }); // never leave the opened panel off-screen
  };

  const refs = { row, bubble, errHost, cardsHost, notes, actions, pipe, ol, details, strip, m };
  mounted.push(refs);
  refs.setText = () => {
    bubble.innerHTML = renderMd(readable(m.content));
    enhanceStopsFlow(bubble);
    bubble.classList.toggle("typing", !m.finished && !!streaming);
    if (m.finished && bubble.querySelector(".stop-tag.bad")) setMascot("alert", 4500);
  };
  refs.setPipe = () => { renderStrip(m, strip, !!m.finished, !details.hidden); renderPipeline(m, ol, !!m.finished); };
  refs.setCards = () => renderCards(cardsHost, m.cards);
  refs.setNotes = () => {
    notes.replaceChildren();
    if (m.degraded?.length && !m.error) notes.append(el("div", "notice", t("Simplified mode: some AI features were busy, but your halal and allergy filters were still applied.")));
    for (const n of m.notices || []) if (n) notes.append(el("div", "notice", t(n)));
  };
  refs.setError = () => {
    errHost.replaceChildren();
    if (!m.error) return;
    const box = el("div", "err-box", null, { role: "alert" });
    const e = m.error; // e.detail is an English key (or text that is already in the user's language): it is translated here so a language switch updates it
    box.append(el("span", null, t(e.detail, { status: e.status }) + (e.wait ? " " + t("Try again in {n}s.", { n: e.wait }) : "") + (e.ref ? "  " + t("(ref: {id})", { id: e.ref }) : "")));
    if (e.signin) box.append(googleSignInLink(signInUrl("/"), "signin-error"));
    else {
      const retry = el("button", "btn", t("Try again"), { type: "button", "data-testid": "retry" });
      retry.onclick = () => regenerate(m.id);
      box.append(retry);
    }
    errHost.append(box);
  };
  refs.setActions = () => buildActions(refs);
  refs.setText(); refs.setCards(); refs.setNotes(); refs.setError(); refs.setPipe(); refs.setActions();
  if (!m.trace || !Object.keys(m.trace.steps || {}).length) pipe.hidden = true;
  return refs;
}

document.addEventListener("click", (e) => { if (!e.target.closest(".menu") && !e.target.closest("[data-share]")) closeMenus(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeMenus(); if (drawerOpen()) closeDrawer(); } });

// A whole answer as one trip: every place in the order shown, with its day when the answer is a day-by-day plan.
function tripSpecFor(cards) {
  if (!cards) return null;
  const places = [];
  if (cards.days) for (const d of cards.days) { for (const s of d.stops || []) places.push({ type: "attraction", place_id: s.id, day: d.day }); for (const r of d.meals || []) places.push({ type: "restaurant", place_id: r.id, day: d.day }); }
  else for (const r of cards.items || []) places.push({ type: r.type === "attraction" ? "attraction" : "restaurant", place_id: r.id, day: null });
  const real = places.filter((p) => p.place_id);
  if (!real.length) return null;
  const first = (cards.days ? cards.days[0]?.stops?.[0] || cards.days[0]?.meals?.[0] : cards.items?.[0]) || {};
  const states = cards.plan ? cards.plan.order.map((o) => t(o.name)) : [REGIONS[first.region] ? t(REGIONS[first.region].name) : ""].filter(Boolean);
  const name = (states.length ? t("{name} trip", { name: states.slice(0, 3).join(" + ") }) : t("My trip")).slice(0, 60);
  return { name, start: cards.plan?.start || "", places: real };
}

function buildActions(refs) {
  const { m, actions } = refs;
  actions.replaceChildren();
  if (!m.finished || (!m.content && !m.cards)) return;
  const copy = actBtn("copy", t("Copy"), { type: "button", "data-testid": "copy" });
  copy.onclick = async () => { const ok = await copyText(toPlain(readable(m.content))); toast(ok ? t("Answer copied") : t("Couldn't copy. Select the text and copy it manually.")); };
  const share = actBtn("share", t("Share"), { type: "button", "aria-haspopup": "menu", "data-share": "1", "data-testid": "share" });
  share.onclick = (e) => { e.stopPropagation(); const had = actions.querySelector(".menu"); closeMenus(); if (!had) openShareMenu(refs, share); };
  const up = actBtn("up", "", { type: "button", "aria-label": t("Good answer"), "aria-pressed": String(m.feedback === "up"), "data-testid": "thumb-up" });
  const down = actBtn("down", "", { type: "button", "aria-label": t("Bad answer"), "aria-pressed": String(m.feedback === "down"), "data-testid": "thumb-down" });
  const rate = async (r) => {
    if (m.feedback === r) return;
    m.feedback = r; up.setAttribute("aria-pressed", String(r === "up")); down.setAttribute("aria-pressed", String(r === "down")); save();
    if (m.request_id) { try { await fetch("/api/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ request_id: m.request_id, rating: r }) }); } catch { /* best effort */ } }
    toast(t("Thanks for the feedback"));
  };
  up.onclick = () => rate("up"); down.onclick = () => rate("down");
  actions.append(copy, share);
  const tripSpec = tripSpecFor(m.cards);
  if (tripSpec) {
    const st = actBtn("trip", t("Save as trip"), { type: "button", "aria-haspopup": "menu", "data-share": "1", "data-testid": "save-trip" });
    st.onclick = (e) => { e.stopPropagation(); const had = actions.querySelector(".menu"); closeMenus(); if (!had) openSaveTripMenu(actions, st, tripSpec); };
    actions.append(st);
  }
  actions.append(up, down);
  if (m.id === lastBotId()) {
    const re = actBtn("refresh", t("Regenerate"), { type: "button", "data-testid": "regenerate" });
    re.onclick = () => regenerate(m.id);
    actions.append(re);
  }
}

// ---------------------------------------------------------------- share (R7)
function conversationUpTo(m) {
  const c = activeChat(); const out = [];
  for (const x of c.messages) { out.push({ role: x.role, content: x.role === "assistant" ? toPlain(readable(x.content)) : x.content }); if (x.id === m.id) break; }
  return out.filter((x) => x.content).slice(-20); // the server accepts at most 20 messages
}
function shareTextFor(m) {
  const c = activeChat(); const i = c.messages.findIndex((x) => x.id === m.id);
  const q = i > 0 ? c.messages[i - 1].content : "";
  return `${q ? q + "\n\n" : ""}${toPlain(readable(m.content))}\n\n— cuti2u ${location.origin}`;
}
function openShareMenu(refs, anchor) {
  const { m, actions } = refs;
  const menu = el("div", "menu", null, { role: "menu" });
  const tx = el("button", null, t("Share text…"), { type: "button", role: "menuitem", "data-testid": "share-text" });
  tx.onclick = async () => {
    const text = shareTextFor(m);
    closeMenus();
    if (navigator.share) { try { await navigator.share({ title: "cuti2u", text }); return; } catch (e) { if (e.name === "AbortError") return; } }
    toast((await copyText(text)) ? t("Copied. Paste it into any chat.") : t("Couldn't copy"));
  };
  const l = el("button", null, t("Create a link (valid 30 days)"), { type: "button", role: "menuitem", "data-testid": "share-link" });
  l.onclick = async () => {
    l.disabled = true; l.textContent = t("Creating link…");
    try {
      // guests need the human pass to create a link, as for the chat; asked again once if it has expired
      const post = () => fetch("/api/share", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: activeChat().title, messages: conversationUpTo(m) }) });
      await ensureHuman();
      let res = await post(), d = await res.json().catch(() => ({}));
      if (d.code === "human_check_required") { resetHuman(); await ensureHuman(); res = await post(); d = await res.json().catch(() => ({})); }
      if (!res.ok) throw new Error(d.code || d.detail ? errText(d.code, d.detail) : t("Could not create the link."));
      rememberShare({ id: d.id, key: d.delete_key, title: activeChat().title }); // listed under Settings > Shared links, where it can be deleted
      menu.replaceChildren();
      const row = el("div", "linkrow");
      const input = el("input", null, null, { type: "text", readonly: "", "aria-label": t("Share link"), "data-testid": "share-url" });
      input.value = d.url;
      const cp = el("button", "btn primary", t("Copy link"), { type: "button" });
      cp.onclick = async () => { toast((await copyText(d.url)) ? t("Link copied") : t("Couldn't copy")); };
      row.append(el("span", null, t("Anyone with this link can read this conversation for 30 days. Don't share anything private.") + " " + t("You can delete it in Settings > Shared links.")), input, cp);
      menu.append(row);
      input.select(); input.focus();
    } catch (e) { l.disabled = false; l.textContent = t("Create a link (valid 30 days)"); toast(e.message || t("Could not create the link.")); }
  };
  menu.append(tx, l);
  actions.append(menu); placeMenu(menu, anchor);
  tx.focus();
}

// ---------------------------------------------------------------- chat render
function renderChat() {
  const c = activeChat();
  $("#chatTitle").textContent = titleOf(c);
  const log = $("#log");
  log.replaceChildren();
  live = null; mounted.length = 0;
  if (!c || !c.messages.length) {
    const hero = el("div", "hero");
    hero.append(el("h2", null, profile.name ? t("Hi {name}, where to in Malaysia?", { name: profile.name }) : t("Where to in Malaysia?")), el("p", "mut", t("Plan a trip or find food that fits your halal and allergy needs. Try one of these:")));
    const go = el("button", "btn primary hero-plan", null, { type: "button", "data-testid": "plan-trip" });
    go.append(icon("trip", 18), el("span", null, t("Plan a trip")));
    go.onclick = () => startPlan();
    hero.append(go, el("p", "mut", t("Pick states, airports, dates and budget on a map. Or just ask your question below.")));
    // the next long weekend where the user lives (only when a home state is set)
    const lw = profile.home ? nextLongWeekend(profile.home) : null;
    if (lw) {
      const box = el("div", "next-lw", null, { "data-testid": "next-lw" });
      const txt = el("p", "next-lw-text");
      txt.append(el("b", null, t("Next long weekend in {state}", { state: t(REGIONS[profile.home].name) })), el("span", null, `${breakDates(lw)} · ${t("{n} days", { n: lw.days })} · ${breakName(lw)}`));
      const plan = el("button", "act", null, { type: "button", "data-testid": "next-lw-plan" });
      plan.append(icon("trip", 16), document.createTextNode(t("Plan it")));
      plan.onclick = () => startPlan({ start: lw.start, end: lw.end, days: Math.min(lw.days, 14) });
      const all = el("button", "act", null, { type: "button", "data-testid": "next-lw-all" });
      all.append(icon("calendar", 16), document.createTextNode(t("All long weekends")));
      all.onclick = showLongWeekends;
      const acts = el("div", "next-lw-acts"); acts.append(plan, all);
      box.append(txt, acts);
      hero.append(box);
    }
    const chips = el("div", "chips");
    SAMPLES.forEach((s) => { const b = el("button", "chip", null, { type: "button", "data-testid": "sample" }); b.append(el("span", null, s), icon("arrow", 16)); b.onclick = () => send(s); chips.append(b); });
    hero.append(chips);
    if (gated) { hero.replaceChildren(el("h2", null, t("Sign in to start")), el("p", "mut", t("cuti2u asks you to sign in with Google before chatting. Your chats and saved trips then follow you across devices.")), googleSignInLink(signInUrl("/"), "gate-signin")); }
    log.append(hero);
    return;
  }
  for (const m of c.messages) { if (m.role === "user") mountUser(m); else mountBot(m, false); }
  log.scrollTop = log.scrollHeight;
  updateToBottom();
}

// ---------------------------------------------------------------- sending (R1)
async function readSSE(res, onEvent) {
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const block = buf.slice(0, i); buf = buf.slice(i + 2);
      const ev = /^event: (\w+)/.exec(block)?.[1];
      const raw = block.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("");
      let d = {}; try { d = JSON.parse(raw || "{}"); } catch { continue; }
      onEvent(ev, d);
    }
  }
}

// Send is disabled while generating (the Stop button takes its place), when offline, and when the box is empty.
function refreshSend() { $("#send").disabled = busy || !navigator.onLine || !$("#q").value.trim(); }
function setBusy(v) {
  busy = v;
  $("#send").hidden = v; $("#stop").hidden = !v;
  setMascot(v ? "thinking" : "idle");
  document.querySelectorAll(".chip").forEach((b) => { b.disabled = v; }); // sample chips too; typing stays enabled to draft the next question
  refreshSend();
}

function historyFor(chat, beforeIdx) {
  return chat.messages.slice(0, beforeIdx).filter((m) => m.content && !m.error).slice(-8).map((m) => ({ role: m.role, content: toPlain(m.content).slice(0, 1500) }));
}

async function send(text, extra = null) {
  text = String(text ?? "").trim();
  if (!text || busy) return;
  if (!navigator.onLine) { toast(t("You're offline. Please reconnect and try again.")); return; }
  if (text.length > 1000) { toast(t("Please keep your message under 1000 characters.")); return; }
  let chat = activeChat() || newChat();
  const user = { id: uid(), role: "user", content: text, ts: Date.now(), ...(extra?.plan ? { wire: extra.wire, plan: extra.plan } : {}) };
  chat.messages.push(user);
  if (chat.title === "New chat") chat.title = extra?.title || text.replace(/\s+/g, " ").slice(0, 40);
  chat.updated = Date.now();
  const q = $("#q"); q.value = ""; autosize(); updateCount();
  renderSidebar(); renderChat(); // shows the user's message; the bot message is mounted by run()
  const bot = { id: uid(), role: "assistant", content: "", cards: null, trace: { steps: {} }, notices: [], ts: Date.now(), finished: false };
  chat.messages.push(bot);
  await run(chat, user, bot);
}

async function run(chat, user, bot) {
  setBusy(true);
  const idx = chat.messages.indexOf(bot);
  const refs = live = mountBotInLog(bot);
  const log = $("#log");
  ctrl = new AbortController();
  const t0 = Date.now();
  refs.pipe.hidden = false; refs.setPipe(); // the strip shows live progress; details stay closed so the answer keeps the focus
  let raf = 0;
  const paint = () => { raf = 0; refs.setText(); if (nearBottom(log)) log.scrollTop = log.scrollHeight; };
  try {
    const payload = JSON.stringify({ message: user.wire || user.content, history: historyFor(chat, idx - 1), profile: user.plan ? { ...chatProfile(profile), lang: getLang() } : chatProfile(profile) /* a plan is sent as a fixed English sentence: reply in the language on screen */, mode, location: loc, session, trip_id: activeTripId() || undefined, ...(user.plan ? { plan: user.plan } : {}) });
    const post = () => fetch("/api/chat", { method: "POST", signal: ctrl.signal, headers: { "content-type": "application/json" }, body: payload });
    const human = () => ensureHuman().catch((e) => { throw Object.assign(e, { human: true }); }); // Turnstile for guests (R30)
    await human();
    let res = await post();
    if (res.status === 403) { // the pass may have expired server-side: check once more and retry once
      const j = await res.clone().json().catch(() => ({}));
      if (j.code === "human_check_required") { // also when the question was sent before the account status had loaded
        acct.humanRequired = true; resetHuman();
        if (!acct.sitekey) await loadMe().catch(() => {});
        await human(); res = await post();
      }
    }
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      const wait = res.headers.get("retry-after");
      bot.error = { detail: errKey(err.code, err.detail, res.status), status: res.status, wait: res.status === 429 && wait ? wait : null, ref: err.request_id, signin: res.status === 401 };
    } else {
      await readSSE(res, (ev, d) => {
        if (ev === "trace") {
          const prev = bot.trace.steps[d.step] || {};
          bot.trace.steps[d.step] = { ...prev, ...d };
          refs.setPipe();
        } else if (ev === "meta") {
          bot.cards = d.cards; bot.request_id = d.request_id; bot.degraded = d.degraded; bot.query = d.query;
          refs.setCards(); refs.setNotes();
        } else if (ev === "delta") {
          bot.content += d.text;
          if (!raf) raf = requestAnimationFrame(paint);
        } else if (ev === "notice") {
          if (d.code === "interrupted") bot.notices.push(N_("The answer was interrupted. Please try again."));
          else if (d.detail) bot.notices.push(d.detail);
          if (d.code === "fallback_answer") (bot.degraded = bot.degraded || []).includes("template_answer") || bot.degraded.push("template_answer");
          refs.setNotes();
        } else if (ev === "error") {
          bot.error = { detail: errKey(d.code, d.detail), ref: d.request_id };
        }
      });
    }
  } catch (e) {
    if (e.name === "AbortError") { bot.notices.push(N_("Stopped.")); }
    else if (e.human) bot.error = { detail: e.message, ref: null };
    else bot.error = { detail: navigator.onLine ? N_("The connection was interrupted.") : N_("You're offline. Please reconnect and try again."), ref: null };
  } finally {
    if (raf) cancelAnimationFrame(raf);
    bot.finished = true;
    bot.trace.total = Date.now() - t0;
    refs.setText(); refs.setCards(); refs.setNotes(); refs.setError(); refs.setPipe(); refs.setActions();
    if (!Object.keys(bot.trace.steps).length) { refs.pipe.hidden = true; refs.details.hidden = true; }
    chat.updated = Date.now();
    save(); renderSidebar(); syncChat(chat);
    setBusy(false); ctrl = null;
    log.scrollTop = log.scrollHeight;
    $("#q").focus();
  }
}
function mountBotInLog(bot) { return mountBot(bot, true); }

function regenerate(botId) {
  if (busy) return;
  const chat = activeChat();
  const i = chat.messages.findIndex((m) => m.id === botId);
  if (i < 1 || chat.messages[i - 1].role !== "user") return;
  const user = chat.messages[i - 1];
  chat.messages.splice(i);
  renderChat();
  const bot = { id: uid(), role: "assistant", content: "", cards: null, trace: { steps: {} }, notices: [], ts: Date.now(), finished: false };
  chat.messages.push(bot);
  run(chat, user, bot);
}


// ---------------------------------------------------------------- location (R12)
// Icon state is shown by colour AND a dot AND the accessible name, never colour alone.
const LOC_LABEL = { off: N_("off. Press to turn on"), loading: N_("finding your position"), on: N_("on"), approx: N_("on, approximate"), outside: N_("outside Malaysia, not used"), error: N_("unavailable") };
let locView = null; // redraws the location button and panel from the saved facts, so a language switch can re-translate them
const showLoc = (fn) => { locView = fn; fn(); };
function setLocState(state, acc) {
  const b = $("#locBtn");
  b.dataset.state = state;
  const status = t(LOC_LABEL[state]);
  b.setAttribute("aria-label", t("Location: {status}", { status }) + (acc ? ", " + t("accuracy ±{value}", { value: acc }) : ""));
  b.title = t("Location: {status}", { status });
}
function showLocPop(v) { $("#locPanel").hidden = !v; $("#locBtn").setAttribute("aria-expanded", String(v)); }
function locOff() {
  loc = null;
  showLoc(() => setLocState("off"));
  showLocPop(false);
  toast(t("Location off"));
}
function locPanel(head, body, warn) {
  showLocPop(true);
  $("#locHead").textContent = head;
  $("#locBody").textContent = body || "";
  const w = $("#locWarn"); w.hidden = !warn; w.textContent = warn || "";
}
const GEO_ERR = {
  1: N_("Permission denied. Allow location for this site in your browser settings, then press Refresh."),
  2: N_("Your device could not work out its position. Check that location services are on."),
  3: N_("Timed out waiting for a position. Try again, ideally with a clear view of the sky or Wi-Fi on."),
};
// The nearest-place sentence and the warning are rebuilt from facts (info), never stored as text, so they follow the language.
function locPlace(info) {
  if (info.failed) return t("Couldn't match your position to a place right now.");
  if (info.outside || !info.nearest?.length) return "";
  const where = info.city ? info.city + (info.region ? " (" + info.region + ")" : "") + "." : t("Not near any place in our data.");
  return where + " " + t("Nearest in our data: {list}", { list: info.nearest.map((n) => n.name + " " + n.dist_km + " km").join(" · ") });
}
function locWarn(approx, info) {
  if (info.outside) return t('This position is outside Malaysia, so it will NOT be used for "near me" answers. (If you are in Malaysia, your device or VPN is reporting the wrong place.)');
  if (approx) return t('This is only an approximate position (likely from your network, not GPS), so "near me" results may be off.');
  if (info.nearest?.length && !info.city) return t("You are far from any place in our dataset, so results may be sparse.");
  return "";
}
async function whereami(lat, lng) {
  try {
    const res = await fetch("/api/whereami", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lat, lng }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error("lookup failed");
    return { outside: !d.in_malaysia_box, city: d.city, region: d.region, nearest: d.nearest };
  } catch { return { failed: true }; }
}
async function onPosition(p) {
  const { latitude: lat, longitude: lng, accuracy } = p.coords;
  const when = new Date(p.timestamp).toLocaleTimeString();
  const coords = lat.toFixed(5) + ", " + lng.toFixed(5);
  $("#locMap").href = pinUrl({ lat, lng });
  const acc = Math.round(accuracy), approx = acc > 1000;
  const accVal = acc >= 1000 ? (acc / 1000).toFixed(1) + " km" : acc + " m";
  const info = await whereami(lat, lng);
  loc = info.outside ? null : { lat, lng }; // outside Malaysia: server would ignore it, so don't pretend it is on
  showLoc(() => {
    setLocState(!loc ? "outside" : approx ? "approx" : "on", accVal);
    locPanel(loc ? t("Location on: {coords}", { coords }) : coords, [t("Accuracy about ±{value}", { value: accVal }), t("updated {time}", { time: when }), locPlace(info)].filter(Boolean).join(" · "), locWarn(approx, info));
  });
}
function locStart() {
  if (!navigator.geolocation) { showLoc(() => { setLocState("error"); locPanel(t("Location not available"), "", t("This browser cannot share a location.")); }); return; }
  showLoc(() => { setLocState("loading"); locPanel(t("Locating…"), t("Waiting for your device. Your browser may ask for permission.")); });
  navigator.geolocation.getCurrentPosition(onPosition, (err) => {
    loc = null;
    showLoc(() => { setLocState("error"); locPanel(t("Couldn't get your location"), "", t(GEO_ERR[err.code] || N_("Unknown error."))); });
  }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
}

// ---------------------------------------------------------------- mode picker (pill + dropdown)
const MODE_DEFS = [
  { id: "auto", icon: "auto", label: N_("Auto"), desc: N_("I decide from your question") },
  { id: "food", icon: "food", label: N_("Food"), desc: N_("Restaurants and dishes, halal-aware") },
  { id: "trip", icon: "trip", label: N_("Trip"), desc: N_("Multi-day itineraries with meals") },
];
function closeModeMenu() { $("#modeMenu").hidden = true; $("#modeBtn").setAttribute("aria-expanded", "false"); }
function setMode(id) {
  const d = MODE_DEFS.find((x) => x.id === id) || MODE_DEFS[0];
  mode = d.id;
  $("#modeIcon").replaceChildren(icon(d.icon, 18)); $("#modeLabel").textContent = t(d.label);
  $("#modeBtn").setAttribute("aria-label", t("Answer mode: {mode}. Press to change", { mode: t(d.label) }));
  $("#modeMenu").querySelectorAll(".mi").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.mode === d.id)));
}
function buildModeMenu() {
  const menu = $("#modeMenu");
  menu.replaceChildren();
  for (const d of MODE_DEFS) {
    const b = el("button", "mi", null, { type: "button", role: "menuitemradio", "data-mode": d.id, "aria-checked": "false", "data-testid": "mode-" + d.id });
    const name = el("b"); name.append(icon(d.icon, 16), document.createTextNode(t(d.label))); b.append(name, el("small", null, t(d.desc)));
    b.onclick = () => { setMode(d.id); closeModeMenu(); $("#q").focus(); };
    menu.append(b);
  }
  setMode(mode);
}
function initModeMenu() {
  const menu = $("#modeMenu");
  buildModeMenu();
  const open = () => {
    showLocPop(false);
    menu.hidden = false; $("#modeBtn").setAttribute("aria-expanded", "true");
    (menu.querySelector("[aria-checked=true]") || menu.querySelector(".mi")).focus();
  };
  $("#modeBtn").onclick = (e) => { e.stopPropagation(); if (menu.hidden) open(); else closeModeMenu(); };
  menu.addEventListener("keydown", (e) => {
    const items = [...menu.querySelectorAll(".mi")]; const i = items.indexOf(document.activeElement);
    if (e.key === "ArrowDown") { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
    else if (e.key === "Tab") closeModeMenu();
  });
}

// ---------------------------------------------------------------- account (R26-R29)
const AUTH_ERR = { denied: N_("Sign-in was cancelled."), expired: N_("That sign-in expired. Please try again."), exchange: N_("Google did not accept the sign-in. Please try again."), invalid: N_("Sign-in could not be verified. Please try again."), unavailable: N_("Sign-in is temporarily unavailable."), email_unverified: N_("Your Google email address is not verified.") };
// Signed in: show the account name and Google avatar. Guests get only the Google sign-in link.
function avatarInitials(name) {
  const words = String(name || "").trim().split(/\s+/).filter(Boolean);
  return words.length > 1 ? (words[0][0] + words[words.length - 1][0]).toUpperCase() : (words[0] || "?").slice(0, 1).toUpperCase();
}
function setAvatar(img, fallback, url, name) {
  fallback.textContent = avatarInitials(name);
  img.hidden = !url;
  fallback.hidden = !!url;
  if (!url) return;
  img.onerror = () => { img.hidden = true; fallback.hidden = false; };
  img.src = url;
}
// car-free plans: how to reach a stop, from our transit data (walk from the stop, a short ride from it, or Grab)
function accessText(a) {
  if (a.kind === "walk") return t("No car: walk about {m} m from {stop}", { m: a.m, stop: a.stop });
  if (a.kind === "short_ride") return t("No car: short Grab or taxi ride from {stop} ({km} km)", { stop: a.stop, km: (a.m / 1000).toFixed(1) });
  return t("No car: needs Grab or a taxi");
}
function placeProfileButton(name) {
  const b = $("#profBtn");
  b.className = "btn acct-name account-trigger";
  const avatar = el("span", "acct-avatar", null, { "aria-hidden": "true" });
  const img = el("img", null, null, { alt: "", referrerpolicy: "no-referrer" });
  const fallback = el("span");
  setAvatar(img, fallback, acct.user?.picture, name);
  avatar.append(img, fallback);
  b.replaceChildren(avatar, el("span", "acct-label", name, { "data-testid": "acct-name" }));
  b.setAttribute("aria-label", t("Personalization") + ": " + name);
  b.title = t("Personalization");
  return b;
}
function renderAccount() {
  const a = $("#acct");
  const button = $("#profBtn");
  a.replaceChildren(button);
  button.hidden = true;
  $("#tripsBtn").hidden = !acct.signedIn;
  $("#signOutBtn").hidden = !acct.signedIn;
  $("#delAcct").hidden = !acct.signedIn;
  $("#accountIdentity").hidden = !acct.signedIn;
  $("#persOpen").hidden = acct.signedIn; // guests have no sidebar account button: a sidebar button and the gear in Settings open halal / allergy settings
  $("#persSettings").hidden = acct.signedIn;
  if (!acct.ready) return;
  if (acct.signedIn) {
    const name = profile.name || acct.user?.name || acct.user?.email || t("Signed in");
    const who = placeProfileButton(name);
    button.hidden = false;
    a.append(who);
    $("#profileName").textContent = name;
    $("#profileEmail").textContent = acct.user?.email || "";
    setAvatar($("#profileAvatar"), $("#profileAvatarFallback"), acct.user?.picture, name);
  } else {
    a.append(googleSignInLink(signInUrl("/"), "sign-in"));
  }
}
async function accountSync() {
  const q = new URLSearchParams(location.search);
  if (q.get("auth_error")) { toast(t(AUTH_ERR[q.get("auth_error")] || N_("Sign-in failed. Please try again."))); history.replaceState(null, "", location.pathname); }
  await loadMe();
  // Whose chats are in this browser? The owner is recorded at sign-in. A mismatch means the session ended (expired, or signed out elsewhere)
  // or another person signed in: those chats must not be shown to, or merged into, the wrong account. Offline = unknown, so keep everything.
  const owner = store.get(LS.owner);
  if (!acct.offline && owner && (!acct.signedIn || owner !== acct.user.id)) { wipeLocalAccountData(); newChat(); }
  if (acct.signedIn) store.set(LS.owner, acct.user.id);
  renderAccount();
  gated = acct.loginRequired && !acct.signedIn;
  $("#q").disabled = gated;
  if (gated) renderChat();
  if (!acct.signedIn) return;
  const sp = normProfile(acct.profile, ALLERGENS);
  if (profileIsBlank(sp)) { if (!profileIsBlank(profile)) pushProfile(profile).catch(() => {}); }
  else { profile = sp; store.set(LS.profile, JSON.stringify(profile)); if (profile.lang && profile.lang !== getLang()) setLang(profile.lang); renderAccount(); }
  const before = new Set(chats);
  const r = await mergeChats(chats, uid);
  const startedMeanwhile = chats.filter((c) => !before.has(c)); // a chat begun while the sync was running is kept
  chats = [...startedMeanwhile, ...r.chats.filter((c) => !startedMeanwhile.includes(c))];
  if (startedMeanwhile.length) r.changed = true;
  // redraw only when the sync changed what is shown: a redraw after a mere upload would close an open menu
  if (r.changed) { if (!chats.length) newChat(); save(); if (!busy && (r.redraw || !activeChat())) { if (!activeChat()) activeId = chats[0]?.id; renderChat(); } }
  renderSidebar();
  await refreshTrips();
}

// ---------------------------------------------------------------- first-time setup (R31, R32)
let setupOpen = false;
let setupPending = false;
function waitForSplash() {
  const splash = $("#splash");
  if (!splash) return Promise.resolve();
  const style = getComputedStyle(splash);
  if (style.display === "none" || style.visibility === "hidden") return Promise.resolve();
  return new Promise((resolve) => {
    let timer;
    const finish = () => {
      window.clearTimeout(timer);
      splash.removeEventListener("animationend", onAnimationEnd);
      resolve();
    };
    const onAnimationEnd = (event) => {
      if (event.target === splash && event.animationName === "splashOut") finish();
    };
    splash.addEventListener("animationend", onAnimationEnd);
    timer = window.setTimeout(finish, 1800);
  });
}
function persistProfile() {
  store.set(LS.profile, JSON.stringify(profile));
  if (acct.signedIn) pushProfile(profile).catch(() => toast(t("Saved here, but it could not sync to your account.")));
}
// Redraw what shows the nickname / language after the profile changed.
function profileChanged() {
  if (profile.lang && profile.lang !== getLang()) setLang(profile.lang);
  renderAccount();
  const c = activeChat(); if (c && !c.messages.length && !live) renderChat();
  // the "Ask the waiter" button depends on the saved needs: redraw cards only when that changes (a redraw would close an open menu)
  const waiter = hasNeeds(cardNeeds(profile));
  if (waiter !== shownWaiter) { shownWaiter = waiter; for (const r of mounted) r.setCards(); }
}
let shownWaiter = null;
// "Show the waiter" card: built here from the profile; needs picked inside the card are saved to the profile (they filter answers too).
// Long weekends for the home state; choosing a state there saves it to the profile; "Plan a trip" opens the planner on those dates.
function showLongWeekends() {
  closeDrawer();
  openLongWeekends({
    home: profile.home,
    onHome: (code) => { profile = normProfile({ ...profile, home: code || null }, ALLERGENS); persistProfile(); profileChanged(); }, // profileChanged: the home screen shows the next long weekend
    onPlan: ({ start, end, days }) => startPlan({ start, end, days }),
  });
}
function showWaiter() {
  closeDrawer();
  openWaiterCard({
    profile, allergens: ALLERGENS,
    onSaveNeeds: (n) => { profile = normProfile({ ...profile, ...n }, ALLERGENS); persistProfile(); profileChanged(); toast(t("Saved to My profile")); },
    onEdit: () => ($("#profBtn").hidden ? $("#persOpen") : $("#profBtn")).click(), // guests have no sidebar account button
  });
}
async function runSetup(startAt = "lang") {
  if (setupOpen) return;
  setupOpen = true;
  try {
    const r = await openSetup({ profile, signedInName: acct.user?.name || "", allergens: ALLERGENS, labelAllergen: (a) => label("allergen", a), startAt });
    const keepDone = profile.setup === "done";
    profile = normProfile({ ...profile, ...r.profile, setup: r.status === "done" || keepDone ? "done" : "skipped" }, ALLERGENS);
    persistProfile(); profileChanged();
    if (r.status === "done") { toast(t("Setup saved")); setMascot("happy", 3200); }
  } finally { setupOpen = false; }
}
// Guests and signed-in users who have never finished or skipped the setup are offered it once; skipping is remembered.
async function maybeSetup() {
  if (profile.setup || gated || setupOpen || setupPending) return;
  setupPending = true;
  try { await waitForSplash(); } finally { setupPending = false; }
  if (!profile.setup && !gated && !setupOpen) runSetup("lang");
}
async function startAccount() { try { await accountSync(); } finally { maybeSetup(); } }

// ---------------------------------------------------------------- composer + wiring
function autosize() { const q = $("#q"); q.style.height = "auto"; q.style.height = Math.min(q.scrollHeight, 160) + "px"; }
function updateCount() { const n = $("#q").value.length; $("#count").textContent = n > 800 ? `${n}/1000` : ""; refreshSend(); }

// ---------------------------------------------------------------- voice input in the composer (R42)
// Speak instead of typing: one recording -> one speech-to-text call -> the text is ADDED to the message box. It is never sent:
// the user reads/edits it and presses Send, so send(), run(), history and sessions are exactly the same as for typed text.
const DICT_MAX_MS = 30000;
let dict = null, dictAsking = false;
const VOICE_CONSENT = "cuti2u.voice.consent.v1"; // the same consent key as the voice helper
function dictAnnounce(msg) { const a = $("#dictAnnounce"); if (a) a.textContent = msg || ""; }
function renderDict(st) {
  const b = $("#dictateBtn"); if (!b) return;
  const p = st.phase, rec = p === "recording", busyNow = p === "starting" || p === "stopping" || p === "uploading";
  b.dataset.state = rec ? "rec" : busyNow ? "loading" : p === "error" ? "error" : "off";
  b.setAttribute("aria-pressed", String(rec));
  b.setAttribute("aria-label", rec ? t("Stop recording") : p === "uploading" ? t("Transcribing…") : p === "stopping" ? t("Checking the recording…") : t("Speak your message"));
  b.disabled = busyNow || (!navigator.onLine && !rec);
  if (rec || busyNow) setMascot("listening");
  else if (!busy) setMascot("idle");
  const s = $("#dictStatus");
  if (s) s.textContent = rec ? `${fmtClock(st.ms)} / ${fmtClock(DICT_MAX_MS)}` : p === "starting" ? t("Waiting for the microphone…") : p === "stopping" ? t("Checking the recording…") : p === "uploading" ? t("Transcribing…") : "";
  dictAnnounce(rec ? t("Recording… press the button again when you finish.") : p === "uploading" ? t("Transcribing…") : "");
  if (p === "confirm" && !dictAsking) askDictConfirm(st.confirm);
  if (p === "error" && !dictAsking) showDictError(st);
}
async function askDictConfirm(kind) {
  dictAsking = true;
  const title = kind === "silent" ? t("We didn't hear any speech in this recording.") : t("Your microphone cut out for a moment during this recording, so some words may be missing. Please record again.");
  const ok = await confirmBox(title, t("Send it anyway, or record again?"), t("Send anyway"));
  dictAsking = false;
  if (ok) dict.send(); else dict.discard(); // Send anyway = exactly one upload; Cancel = discarded, nothing uploaded
}
async function showDictError(st) {
  if (st.retry) { // connection or temporary service trouble: the SAME recording can be re-sent, but only with an explicit tap
    dictAsking = true;
    const again = await confirmBox(st.message, t("Try sending the same recording again?"), t("Try again"));
    dictAsking = false;
    if (again) dict.send(); else dict.discard();
    return;
  }
  toast(st.message);
  dict.discard();
}
function insertDictation(text) {
  const q = $("#q");
  const cur = q.value;
  q.value = cur && !/\s$/.test(cur) ? cur + " " + text : cur + text; // added after anything already typed, never replacing it
  autosize(); updateCount();
  q.focus(); q.setSelectionRange(q.value.length, q.value.length);
  if (q.value.length > 1000) toast(t("Your message is over 1000 characters. Please shorten it before sending."));
}
async function onDictateClick() {
  const p = dict.state.phase;
  if (p === "recording") { dict.stop(); return; }
  if (p !== "idle") return;
  if (store.get(VOICE_CONSENT) !== "1") { // first use: say where the audio goes
    const ok = await confirmBox(t("Speak instead of typing"), t("Your speech is sent to ILMU, an AI service by YTL AI Labs that processes data in Malaysia, to turn it into text. cuti2u does not save the recording. ILMU may keep request data for up to 30 days."), t("I understand"));
    if (!ok) return;
    store.set(VOICE_CONSENT, "1");
  }
  dict.start();
}
function initDictation() {
  dict = createDictation({
    maxMs: DICT_MAX_MS, transport: transcribeForm, lang: getLang,
    onChange: renderDict,
    onTick: (ms) => { const s = $("#dictStatus"); if (s && dict.state.phase === "recording") s.textContent = `${fmtClock(ms)} / ${fmtClock(DICT_MAX_MS)}`; },
    onText: insertDictation,
  });
  $("#dictateBtn").onclick = onDictateClick;
  const refresh = () => renderDict(dict.state);
  window.addEventListener("online", refresh);
  window.addEventListener("offline", () => { cancelAllDictation(); refresh(); });
  onLangChange(refresh);
  refresh();
}

// Everything that is drawn from JS (not marked with data-t in the HTML) is redrawn when the language changes. Chat message text is never touched.
const allergenTexts = [];
function relocalize() {
  const c = activeChat();
  renderSidebar();
  $("#chatTitle").textContent = titleOf(c);
  if (c && !c.messages.length && !live) renderChat(); // the hero (title, hint, sample button row) is rebuilt; real conversations are not
  for (const r of mounted) { r.setCards(); r.setNotes(); r.setError(); r.setPipe(); r.setActions(); r.details.setAttribute("aria-label", t("How this answer was made")); }
  renderAccount();
  buildModeMenu();
  relocalizeTrips();
  relocalizeWaiter(); relocalizeViewer();
  locView?.();
  for (const [a, node] of allergenTexts) node.textContent = " " + label("allergen", a);
  netBanner();
}
function netBanner() { const off = !navigator.onLine; showBanner(off ? t("You're offline. Messages can't be sent until you reconnect.") : (storageBlocked ? t("Your browser blocks saving, so chats will be lost when you close this tab.") : "")); refreshSend(); }

function init() {
  setLang(savedLang()); // before the first render, so nothing flashes in English
  loadState();
  // cards drawn before the photo list arrived get their photos; only those answers are redrawn (a redraw would close an open menu)
  loadPhotos().then((any) => { if (any) for (const r of mounted) if (r.m.cards?.days?.some((d) => d.stops?.some((x) => photosFor(x.id).length)) && !r.cardsHost.querySelector(".ph:not(.ph-fallback)")) r.setCards(); });
  if (!chats.length) newChat(); else { activeId = chats[0].id; renderSidebar(); renderChat(); }
  if (storageBlocked) showBanner(t("Your browser blocks saving, so chats will be lost when you close this tab."));

  $("#pAl").append(...ALLERGENS.map((a) => { const l = el("label"); const i = el("input", null, null, { type: "checkbox", value: a }); const txt = document.createTextNode(" " + label("allergen", a)); allergenTexts.push([a, txt]); l.append(i, txt); return l; }));
  $("#f").addEventListener("submit", (e) => { e.preventDefault(); send($("#q").value); });
  $("#q").addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    if (busy) { toast(t("Please wait for the answer to finish, or press Stop.")); return; }
    if (!$("#send").disabled) $("#f").requestSubmit();
  });
  $("#q").addEventListener("input", () => { autosize(); updateCount(); });
  $("#stop").onclick = () => ctrl?.abort();
  $("#newChat").onclick = () => { cancelAllDictation(); newChat(); closeDrawer(); $("#q").focus(); };
  $("#menuBtn").onclick = () => (drawerOpen() ? closeDrawer() : openDrawer());
  document.addEventListener("click", (event) => {
    if (!event.target.closest("[data-theme-toggle]")) return;
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    store.set(LS.theme, next);
    setTheme(next);
  });
  $("#scrim").onclick = closeDrawer;
  initModeMenu();
  // Location icon: off -> start; otherwise toggle the details popover.
  $("#locBtn").onclick = (e) => {
    e.stopPropagation(); closeModeMenu();
    const st = $("#locBtn").dataset.state;
    if (st === "off" || st === "error") locStart();
    else showLocPop($("#locPanel").hidden);
  };
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#locPanel") && !e.target.closest("#locBtn")) showLocPop(false);
    if (!e.target.closest("#modeMenu") && !e.target.closest("#modeBtn")) closeModeMenu();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!$("#locPanel").hidden) { showLocPop(false); $("#locBtn").focus(); }
    if (!$("#modeMenu").hidden) { closeModeMenu(); $("#modeBtn").focus(); }
  });
  $("#locRefresh").onclick = () => locStart();
  $("#locOff").onclick = () => locOff();
  const openProfile = () => {
    $("#pLang").value = profile.lang || getLang();
    $("#prof").returnValue = ""; $("#prof").showModal();
  };
  // fromSettings: opened from the Personalization button in Settings, so the top-left arrow goes back there instead of a close button
  const openPersonalization = (fromSettings = false) => {
    $("#persBack").hidden = !fromSettings; $("#persClose").hidden = fromSettings;
    $("#pHalal").checked = profile.halal; $("#pVeg").checked = profile.vegetarian;
    $("#pName").value = profile.name;
    $("#pHome").replaceChildren(el("option", null, t("Not set"), { value: "" }), ...stateOptions().map(([c, n]) => el("option", null, n, { value: c }))); // rebuilt each time: names follow the language
    $("#pHome").value = profile.home || "";
    $("#pUseStyle").checked = profile.use_style;
    $("#pStyle").textContent = hasStyle(profile.style) ? headline(profile.style).map((x) => t(x)).join(" · ") : t("Not set yet");
    $("#pAl").querySelectorAll("input").forEach((i) => { i.checked = profile.allergens.includes(i.value); });
    $("#pers").returnValue = ""; $("#pers").showModal();
  };
  $("#profBtn").onclick = () => openPersonalization(false);
  if ($("#persOpen")) {
    $("#persOpen").prepend(icon("sliders", 18));
    $("#persOpen").onclick = () => openPersonalization(false);
  }
  // the gear in Settings (guests): Personalization opens with a back arrow to Settings instead of a close button
  $("#persSettings").prepend(icon("gear", 18));
  $("#persSettings").onclick = () => { $("#prof").close(); openPersonalization(true); };
  if ($("#persBack")) {
    $("#persBack").append(icon("back", 20));
    $("#persBack").onclick = () => { $("#pers").close(); openProfile(); if (!$("#persSettings").hidden) $("#persSettings").focus(); }; // unsaved edits are dropped, as with Cancel
  }
  initShares(openProfile);
  $("#settingsBtn").append(icon("sliders", 20));
  $("#settingsBtn").onclick = openProfile;
  $("#profClose").onclick = () => $("#prof").close();
  $("#persClose").onclick = () => $("#pers").close();
  $("#signOutBtn").onclick = async () => {
    const out = $("#signOutBtn");
    out.disabled = true;
    // Save pending chat changes before ending the account session.
    await flushDeletes(); const r = await flushChats(chats);
    const left = r.failed + pendingDeletes();
    // chats too long for the account: not a connection problem, so say so plainly
    if (r.tooLarge && !(await confirmBox(t("Some chats are not saved yet"), r.tooLarge === 1 ? t("1 chat is too long to save to your account. If you sign out now, it will be lost from this browser.") : t("{n} chats are too long to save to your account. If you sign out now, they will be lost from this browser.", { n: r.tooLarge }), t("Sign out anyway")))) { out.disabled = false; return; }
    const warn = left === 1 ? t("{n} change could not be saved to your account (are you offline?). If you sign out now, it will be lost from this browser.", { n: left }) : t("{n} changes could not be saved to your account (are you offline?). If you sign out now, they will be lost from this browser.", { n: left });
    if (left && !(await confirmBox(t("Some chats are not saved yet"), warn, t("Sign out anyway")))) { out.disabled = false; return; }
    try { await signOut(); } catch (e) { toast(e.message); out.disabled = false; return; }
    wipeLocalAccountData();
    location.reload();
  };
  $("#delAcct").onclick = async () => {
    $("#prof").close();
    if (!(await confirmBox(t("Delete your account?"), t("Your account, trips, shared trip links and synced chats are removed for good. Chats stored in this browser stay here."), t("Delete everything")))) return;
    try { await deleteAccount(); chats.forEach((c) => { delete c.synced; }); store.del(LS.owner); clearPendingDeletes(); save(); /* kept here as plain guest chats */ toast(t("Account deleted")); setTimeout(() => location.reload(), 600); } catch (e) { toast(e.message); }
  };
  $("#pers").addEventListener("close", () => {
    if ($("#pers").returnValue !== "save") return;
    profile = normProfile({ ...profile, halal: $("#pHalal").checked, vegetarian: $("#pVeg").checked, allergens: [...$("#pAl").querySelectorAll("input:checked")].map((i) => i.value), name: $("#pName").value, home: $("#pHome").value || null, use_style: $("#pUseStyle").checked }, ALLERGENS);
    store.set(LS.profile, JSON.stringify(profile)); profileChanged();
    if (acct.signedIn) pushProfile(profile).then(() => { toast(t("Profile saved to your account")); setMascot("happy", 3200); }, () => toast(t("Saved here, but it could not sync to your account."))); else { toast(t("Profile saved")); setMascot("happy", 3200); }
  });
  $("#pLang").append(...LANGS.map((l) => el("option", null, l.label, { value: l.code })));
  $("#pLang").onchange = () => {
    profile = normProfile({ ...profile, lang: $("#pLang").value }, ALLERGENS);
    store.set(LS.profile, JSON.stringify(profile)); profileChanged();
    if (acct.signedIn) pushProfile(profile).catch(() => {});
  };
  $("#retake").onclick = () => { $("#pers").close(); runSetup("quiz"); };
  $("#lwBtn").onclick = showLongWeekends;
  $("#pWaiter").onclick = () => { $("#pers").close(); ($("#profBtn").hidden ? $("#persOpen") : $("#profBtn")).focus(); showWaiter(); }; // unsaved personalization edits are dropped, as with Cancel
  window.addEventListener("online", netBanner); window.addEventListener("offline", netBanner); netBanner();
  onLangChange(relocalize);
  showLoc(() => setLocState("off")); // replaces the static English label from the HTML
  autosize();
  initTrips();
  initDictation();
  initTour({ attCard, ask: (text) => send(text), getLoc: () => loc, startLoc: () => locStart() }); // R43 virtual tour guide
  initVoice({ prefill: (text) => { const q = $("#q"); q.value = text.slice(0, 1000); autosize(); updateCount(); q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }); // R37-R40 voice helper
  initMascot({ getHome: () => profile.home, getLocation: () => loc });
  $("#log").addEventListener("scroll", updateToBottom, { passive: true });
  $("#toBottomBtn").onclick = () => { const l = $("#log"); l.scrollTo({ top: l.scrollHeight, behavior: "smooth" }); };
  updateToBottom();
  startAccount();
  window.addEventListener("online", syncAll);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") syncAll(); });
}
init();
