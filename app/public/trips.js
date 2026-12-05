// Trips UI (R17-R25): "Save" on cards with a smart default, the trip chip in the composer, and the My trips dialog.
import { $, el, icon, actBtn, toast, copyText, confirmBox, closeMenus, label, placeMenu, skeleton, googleSignInLink } from "/ui.js";
import { renderPlanEditor } from "/tripedit.js";
import { bookingUrl } from "/booking.js";
import { loadPhotos, photosFor, openViewer, MASCOT_FALLBACK_SRC } from "/photos.js";
import { loadTripWeather, paintWeather, fillWeatherBox } from "/weatherui.js";
let wxCache = null; // the last forecast of the open trip, so a reorder does not blank the chips while the trip reloads
import { validDate } from "/tripviz.js";
import { renderTimeline, renderRouteMap, renderMix, renderChecklist, renderExport, renderPrintSheet, openSwapMenu } from "/tripviews.js";
import { api } from "/api.js";
import { acct, signInUrl } from "/account.js";
import { t, N_ } from "/i18n.js";

const KEY = "cuti2u.trip";
let trips = [];
let activeId = null;
try { activeId = localStorage.getItem(KEY) || null; } catch { /* storage blocked: chip just resets on reload */ }

export const activeTripId = () => activeId;
const tripById = (id) => trips.find((x) => x.id === id);
const places = (n) => (n === 1 ? t("{n} place", { n }) : t("{n} places", { n }));
function setActive(id) {
  activeId = id || null;
  try { if (activeId) localStorage.setItem(KEY, activeId); else localStorage.removeItem(KEY); } catch { /* ignore */ }
  renderChip();
}

export async function refreshTrips() {
  if (!acct.signedIn) { trips = []; activeId = null; renderChip(); return; }
  try { trips = (await api("GET", "/api/trips")).trips; } catch { /* keep the old list */ }
  if (activeId && !tripById(activeId)) setActive(null); else renderChip();
}

// ---------------------------------------------------------------- chip in the composer
function renderChip() {
  const b = $("#tripBtn");
  if (!b) return;
  b.hidden = !acct.signedIn;
  const cur = tripById(activeId);
  $("#tripLabel").textContent = cur ? cur.name : t("No trip");
  b.setAttribute("aria-label", cur ? t("Active trip: {name}. Press to change", { name: cur.name }) : t("No active trip. Press to choose one"));
  b.dataset.on = cur ? "1" : "0";
  b.title = cur ? t("Chat answers use this trip's saved places") : t("Choose a trip so answers know what you saved");
}
function closeTripMenu() { const m = $("#tripMenu"); if (m) m.hidden = true; $("#tripBtn")?.setAttribute("aria-expanded", "false"); }
function openTripMenu() {
  const menu = $("#tripMenu");
  menu.replaceChildren();
  const item = (name, sub, on, fn) => {
    const b = el("button", "mi", null, { type: "button", role: "menuitemradio", "aria-checked": String(on) });
    b.append(el("b", null, name)); if (sub) b.append(el("small", null, sub));
    b.onclick = () => { closeTripMenu(); fn(); $("#q").focus(); };
    return b;
  };
  menu.append(item(t("No trip"), t("Answers ignore your saved places"), !activeId, () => setActive(null)));
  for (const tr of trips) menu.append(item(tr.name, places(tr.places), tr.id === activeId, () => setActive(tr.id)));
  const manage = el("button", "mi", null, { type: "button", role: "menuitem" });
  manage.append(el("b", null, t("Manage trips…")));
  manage.onclick = () => { closeTripMenu(); openTripsDialog(); };
  menu.append(manage);
  menu.hidden = false; $("#tripBtn").setAttribute("aria-expanded", "true");
  (menu.querySelector("[aria-checked=true]") || menu.querySelector(".mi")).focus();
}

// ---------------------------------------------------------------- "Save" on a result card (R17)
export function saveButton(item) {
  const wrap = el("div", "tripwrap");
  const btn = actBtn("bookmark", t("Save"), { type: "button", "aria-expanded": "false", "aria-pressed": "false", "data-testid": "save-place" });
  btn.onclick = (e) => { e.stopPropagation(); const had = wrap.querySelector(".menu"); closeMenus(); if (!had) openAddMenu(wrap, btn, item); };
  wrap.append(btn);
  return wrap;
}
function markSaved(btn, name) {
  btn.setAttribute("aria-pressed", "true");
  btn.replaceChildren(icon("check", 16), document.createTextNode(t("Saved")));
  btn.title = t("Saved to {name}", { name });
  document.dispatchEvent(new CustomEvent("cuti2u:mascot-happy"));
}
async function openAddMenu(wrap, btn, item) {
  const menu = el("div", "menu", null, { role: "group", "aria-label": t("Save to a trip"), "data-testid": "add-menu" });
  wrap.append(menu); placeMenu(menu, btn);
  if (!acct.signedIn) {
    menu.append(el("div", "menu-note", t("Sign in to save places into a trip and keep them on every device.")));
    menu.append(googleSignInLink(signInUrl("/")));
    return;
  }
  menu.append(el("div", "menu-note sr", t("Loading your trips…")), skeleton(3));
  let s;
  try { s = await api("GET", `/api/trips/suggest?type=${encodeURIComponent(item.type)}&id=${encodeURIComponent(item.id)}`); }
  catch (e) { menu.replaceChildren(el("div", "menu-note", e.message)); return; }
  menu.replaceChildren(el("div", "menu-note", t("Add to which trip?")));
  const already = new Set(s.already_in_trip_ids);
  const ordered = [...s.trips].sort((a, b) => (b.id === s.suggested_trip_id) - (a.id === s.suggested_trip_id));
  for (const tr of ordered) {
    const isIn = already.has(tr.id);
    const b = el("button", null, tr.name + (tr.id === s.suggested_trip_id ? "  " + t("(suggested)") : "") + (isIn ? "  " + t("(already added)") : ""), { type: "button", "data-testid": "add-to-trip" });
    b.disabled = isIn;
    b.onclick = () => addTo(item, tr, btn);
    menu.append(b);
  }
  const row = el("div", "linkrow");
  row.append(el("span", null, ordered.length ? t("Or start a new trip:") : t("Start your first trip:")));
  const input = el("input", null, null, { type: "text", maxlength: "60", "aria-label": t("New trip name"), "data-testid": "new-trip-name" });
  input.value = s.new_trip_name;
  const create = el("button", "btn primary", t("Create and add"), { type: "button", "data-testid": "create-trip-add" });
  create.onclick = async () => {
    const name = input.value.trim();
    if (!name) { toast(t("Please name the trip.")); return; }
    create.disabled = true;
    try {
      const d = await api("POST", "/api/trips", { name, region: s.region });
      await addTo(item, { id: d.trip.id, name }, btn);
    } catch (e) { create.disabled = false; toast(e.message); }
  };
  row.append(input, create);
  menu.append(row);
}
async function addTo(item, trip, btn) {
  try {
    await api("POST", `/api/trips/${trip.id}/places`, { type: item.type, place_id: item.id });
    closeMenus(); markSaved(btn, trip.name);
    toast(t("Added to {name}", { name: trip.name }));
    await refreshTrips();
    if (!activeId) setActive(trip.id); // the first trip you save into becomes the active one, so chat knows about it
  } catch (e) {
    closeMenus();
    toast(e.code === "duplicate" ? t("That place is already in {name}", { name: trip.name }) : e.message);
  }
}

// ---------------------------------------------------------------- My trips dialog (R19-R23, R25)
const REASON = { visited: N_("already visited"), no_coordinates: N_("no map position in our data"), unavailable: N_("no longer in our data") };
// The server sends English badge texts; they are chosen by code here so they follow the UI language.
const BADGE = { unavailable: N_("No longer in our data"), non_halal: N_("Not halal"), halal_uncertified: N_("Pork-free, not certified halal"), halal_unverified: N_("Halal not verified"), allergens_unknown: N_("Allergens not known") };
const badgeText = (x) => (x.code?.startsWith("allergen_") && x.code !== "allergens_unknown" ? t("Contains {allergen}", { allergen: label("allergen", x.code.slice(9)) }) : BADGE[x.code] ? t(BADGE[x.code]) : x.text);
const SERVER_NOTES = [N_("Order is by nearest next stop (straight-line distance), not by traffic or opening hours.")];
const dlg = () => $("#tripsDlg");
const body = () => $("#tripsBody");
const rm = (n) => "RM" + n;
let view = null; // what the dialog shows, so a language switch can redraw it

// Save a whole answer as one trip: every place in the order shown, with its day, and an optional start date.
// spec = { name, start (YYYY-MM-DD or ""), places: [{type, place_id, day}] }. Opens the new trip afterwards so it can be managed.
export function openSaveTripMenu(host, anchor, spec) {
  const menu = el("div", "menu savetrip", null, { role: "group", "aria-label": t("Save as a trip"), "data-testid": "savetrip-menu" });
  host.append(menu); placeMenu(menu, anchor);
  if (!acct.signedIn) {
    menu.append(el("div", "menu-note", t("Sign in to save this answer as a trip and keep it on every device.")));
    menu.append(googleSignInLink(signInUrl("/")));
    return;
  }
  const form = el("form", "savetrip-form");
  const name = el("input", "pl-input", null, { id: "stName", type: "text", maxlength: "60", required: "", "data-testid": "savetrip-name" }); name.value = spec.name;
  const date = el("input", "pl-input", null, { id: "stDate", type: "date", "data-testid": "savetrip-date" }); if (spec.start) date.value = spec.start;
  const err = el("p", "pl-err", null, { "aria-live": "polite", "data-testid": "savetrip-err" });
  const go = el("button", "btn primary", t("Save trip"), { type: "submit", "data-testid": "savetrip-submit" });
  form.append(
    el("p", "menu-note", spec.places.length === 1 ? t("1 place, in the order shown.") : t("{n} places, in the order shown, with their days.", { n: spec.places.length })),
    el("label", null, t("Trip name"), { for: "stName" }), name,
    el("label", null, t("Start date (optional)"), { for: "stDate" }), date,
    err, go);
  form.onsubmit = async (ev) => {
    ev.preventDefault(); err.textContent = "";
    const nm = name.value.trim();
    if (!nm) { err.textContent = t("Please give the trip a name."); name.focus(); return; }
    if (date.value && !validDate(date.value)) { err.textContent = t("Choose a real date."); date.focus(); return; }
    go.disabled = true;
    try {
      const d = await api("POST", "/api/trips", { name: nm, start_date: date.value || undefined, places: spec.places });
      closeMenus(); await refreshTrips();
      toast(d.skipped ? t("Saved as a trip with {n} places ({k} skipped).", { n: d.saved, k: d.skipped }) : t("Saved as a trip with {n} places.", { n: d.saved }));
      await openTripsDialog(d.trip.id);
    } catch (e) { err.textContent = e.message; go.disabled = false; }
  };
  menu.append(form);
  name.focus();
}

export async function openTripsDialog(openId) {
  if (!acct.signedIn) { toast(t("Sign in to see your trips.")); return; }
  if (!dlg().open) dlg().showModal();
  if (openId) await showTrip(openId); else await showList();
}
export function relocalizeTrips() {
  renderChip();
  if (dlg()?.open && view) (view.id ? showTrip(view.id) : showList());
}
function head(title, onBack) {
  const h = el("header", "dlg-head trips-page-head");
  if (onBack) {
    const b = el("button", "icon", null, { type: "button", "aria-label": t("Back"), title: t("Back"), "data-testid": "trips-back" });
    b.append(icon("back", 18));
    b.onclick = onBack;
    h.append(b);
  }
  h.append(el("h2", null, title, { id: "tripsTitle" }));
  const x = el("button", "btn trips-page-close", null, { type: "button", "aria-label": t("Close trips"), "data-testid": "trips-close" });
  x.append(icon("close", 16), el("span", null, t("Back to chat")));
  x.onclick = () => dlg().close();
  h.append(x);
  return h;
}

async function showList() {
  view = { id: null };
  body().replaceChildren(head(t("My trips")), el("span", "sr", t("Loading…")), skeleton(4, "card"));
  await refreshTrips();
  const b = body(); b.replaceChildren(head(t("My trips")));
  const form = el("form", "inline-form");
  const input = el("input", null, null, { type: "text", maxlength: "60", placeholder: t("New trip name, e.g. Penang long weekend"), "aria-label": t("New trip name"), "data-testid": "trip-name-input" });
  const add = el("button", "btn primary", t("Create trip"), { type: "submit" });
  const formErr = el("p", "pl-err", null, { role: "alert", "aria-live": "polite" });
  form.append(input, add);
  form.onsubmit = async (e) => {
    e.preventDefault();
    formErr.textContent = "";
    const name = input.value.trim();
    if (!name) { formErr.textContent = t("Please give the trip a name."); input.focus(); return; }
    add.disabled = true;
    try {
      const d = await api("POST", "/api/trips", { name });
      document.dispatchEvent(new CustomEvent("cuti2u:mascot-happy"));
      await refreshTrips();
      await showTrip(d.trip.id);
    } catch (err) {
      add.disabled = false;
      formErr.textContent = err.message || t("Could not create trip.");
      toast(err.message);
    }
  };
  b.append(form, formErr);
  if (!trips.length) { b.append(el("p", "mut", t("No trips yet. Press Save on any place in an answer to start one."))); return; }
  const ul = el("ul", "tlist");
  for (const tr of trips) {
    const li = el("li");
    const o = el("button", "trow", null, { type: "button", "data-testid": "trip-row" });
    const meta = el("span", "trow-meta", places(tr.places) + (tr.id === activeId ? " · " + t("active in chat") : ""));
    const right = el("span", "trow-right");
    right.append(meta, icon("right", 16));
    o.append(el("strong", "trow-name", tr.name), right);
    o.onclick = () => showTrip(tr.id);
    li.append(o); ul.append(li);
  }
  b.append(ul);
}

function budgetText(bud) {
  if (!bud.priced) return t("No prices in our data for these places yet.");
  const v = { min: bud.min, max: bud.max, priced: bud.priced, unknown: bud.unknown };
  return bud.unknown ? t("Rough cost per person: RM{min}–RM{max} ({priced} priced, {unknown} with no price in our data).", v) : t("Rough cost per person: RM{min}–RM{max} ({priced} priced).", v);
}

async function showTrip(id) {
  view = { id, tab: view?.id === id ? view.tab : "places" };
  body().replaceChildren(head(t("Trip"), showList), el("span", "sr", t("Loading…")), skeleton(5));
  let v;
  try { [v] = await Promise.all([api("GET", "/api/trips/" + id), loadPhotos()]); } catch (e) { toast(e.message); await showList(); return; }
  const b = body(); b.replaceChildren(head(v.trip.name, showList));
  const reload = () => showTrip(id);

  const bar = el("div", "trip-actions");
  const useB = actBtn("trip", activeId === id ? t("Active in chat") : t("Use in chat"), { type: "button", "aria-pressed": String(activeId === id), "data-testid": "use-trip" });
  useB.onclick = () => { setActive(activeId === id ? null : id); reload(); };
  const ren = actBtn("pencil", t("Rename"), { type: "button" });
  ren.onclick = () => renameTrip(v.trip, reload);
  const sh = actBtn("share", t("Share link"), { type: "button", "data-testid": "share-trip" });
  const del = actBtn("trash", t("Delete"), { type: "button", "data-testid": "delete-trip" }); del.classList.add("danger");
  del.onclick = async () => {
    if (!(await confirmBox(t("Delete this trip?"), t('"{name}" and its saved places will be removed.', { name: v.trip.name })))) return;
    try { await api("DELETE", "/api/trips/" + id); if (activeId === id) setActive(null); toast(t("Trip deleted")); await showList(); } catch (e) { toast(e.message); }
  };
  const cal = actBtn("calendar", t("Add to calendar"), { type: "button", "aria-expanded": "false", "data-testid": "calendar-trip" });
  const prn = actBtn("print", t("Print"), { type: "button", "data-testid": "print-trip" });
  prn.onclick = () => window.print();
  bar.append(useB, ren, sh, cal, prn, del);
  b.append(bar);
  const shareHost = el("div", "share-host"); b.append(shareHost);
  cal.onclick = () => { const open = cal.getAttribute("aria-expanded") === "true"; cal.setAttribute("aria-expanded", String(!open)); shareHost.replaceChildren(...(open ? [] : [renderExport(v.trip, v.places)])); };
  sh.onclick = async () => {
    sh.disabled = true;
    try {
      const d = await api("POST", `/api/trips/${id}/share`, {});
      shareHost.replaceChildren();
      const row = el("div", "linkrow");
      const input = el("input", null, null, { type: "text", readonly: "", "aria-label": t("Trip link"), "data-testid": "trip-share-url" }); input.value = d.url;
      const cp = el("button", "btn primary", t("Copy link"), { type: "button" });
      cp.onclick = async () => toast((await copyText(d.url)) ? t("Link copied") : t("Couldn't copy"));
      row.append(el("span", "mut", t("Anyone with this link can see this trip (places, tiers, budget) for 30 days. It never shows your name or your halal/allergy profile.") + " " + t("You can delete it in Settings > Shared links.")), input, cp);
      shareHost.append(row); input.select();
    } catch (e) { toast(e.message); }
    sh.disabled = false;
  };

  // start date (optional): dates the days in the editor, the timeline and the calendar file
  const startRow = el("div", "trip-start");
  const sIn = el("input", "pl-input", null, { id: "tripStart", type: "date", "data-testid": "trip-start" }); sIn.value = v.trip.start_date || "";
  const sClear = el("button", "act", t("Clear"), { type: "button", "data-testid": "trip-start-clear" }); sClear.hidden = !v.trip.start_date;
  const setStart = async (val) => { try { await api("PATCH", `/api/trips/${id}`, { start_date: val }); } catch (err) { toast(err.message); } await reload(); };
  sIn.onchange = () => { if (!sIn.value) setStart(null); else if (validDate(sIn.value)) setStart(sIn.value); else toast(t("Choose a real date.")); };
  sClear.onclick = () => setStart(null);
  startRow.append(el("label", null, t("Start date (optional)"), { for: "tripStart" }), sIn, sClear);
  b.append(startRow);

  // budget (R23): a range, with unknowns stated instead of counted as zero
  b.append(el("p", "budget", budgetText(v.budget), { "data-testid": "budget" }));

  if (!v.places.length) { b.append(el("p", "mut", t("This trip is empty. Press Save on places in an answer."))); return; }

  // views of the same trip: places (edit), checklist, timeline, route map, chart
  const TABS = [["places", t("Places")], ["checklist", t("Checklist")], ["timeline", t("Timeline")], ["map", t("Route map")], ["mix", t("Chart")]];
  const tabs = el("div", "tabs", null, { role: "tablist", "aria-label": t("Trip views") });
  const panel = el("div", "tabpanel", null, { role: "tabpanel", "data-testid": "trip-panel" });
  const byDay = {}; for (const e of v.places) if (e.day && e.place) (byDay[e.day] ||= []).push(e.place);
  const draw = (name, focus) => {
    view.tab = name;
    for (const x of tabs.children) { const on = x.dataset.tab === name; x.setAttribute("aria-selected", String(on)); x.tabIndex = on ? 0 : -1; if (on && focus) x.focus(); }
    panel.setAttribute("aria-labelledby", "tab-" + name);
    panel.replaceChildren(name === "checklist" ? renderChecklist(v.places, { onRemove: async (list) => { try { for (const e of list) await api("DELETE", `/api/trips/${id}/places/${e.id}`); toast(t("Removed")); } catch (err) { toast(err.message); } await reload(); } })
      : name === "timeline" ? renderTimeline(v.places, v.trip.start_date) : name === "map" ? renderRouteMap(v.places) : name === "mix" ? renderMix(v.places) : placesPanel(id, v, reload));
  };
  const afterDraw = () => { if (v.wx) paintWeather(panel, v.wx, byDay); };
  new MutationObserver(afterDraw).observe(panel, { childList: true }); // every redraw of the panel (tab change, move) gets its chips
  TABS.forEach(([name, text], i) => {
    const tb = el("button", "tab", text, { type: "button", role: "tab", id: "tab-" + name, "data-tab": name, "data-testid": "tab-" + name });
    tb.onclick = () => draw(name);
    tb.onkeydown = (ev) => { const k = { ArrowRight: 1, ArrowLeft: -1 }[ev.key]; if (k) { ev.preventDefault(); draw(TABS[(i + k + TABS.length) % TABS.length][0], true); } else if (ev.key === "Home") { ev.preventDefault(); draw(TABS[0][0], true); } else if (ev.key === "End") { ev.preventDefault(); draw(TABS.at(-1)[0], true); } };
    tabs.append(tb);
  });
  // weather: shown after the page so it never delays it; no forecast simply means no chips
  const wxBox = el("div", "wx-box", null, { "data-testid": "wx-box", "aria-live": "polite" });
  startRow.after(wxBox);
  b.append(tabs, panel);
  draw(TABS.some(([n]) => n === view.tab) ? view.tab : "places");
  if (v.trip.start_date && v.places.some((e) => e.day)) {
    if (wxCache && wxCache.id === id && wxCache.start === v.trip.start_date) { v.wx = wxCache.wx; fillWeatherBox(wxBox, v.wx, v.trip, v.places.filter((e) => e.place).map((e) => e.place)); afterDraw(); }
    loadTripWeather(v.places.filter((e) => e.place).map((e) => ({ day: e.day, lat: e.place.lat, lng: e.place.lng })), v.trip.start_date).then((wx) => {
      if (!view || view.id !== id || !panel.isConnected) return;
      v.wx = wx; wxCache = { id, start: v.trip.start_date, wx }; fillWeatherBox(wxBox, wx, v.trip, v.places.filter((e) => e.place).map((e) => e.place)); afterDraw();
    });
  }
  b.append(renderPrintSheet(v.trip, v.places, budgetText(v.budget)));
}

function placesPanel(id, v, reload) {
  const box = el("div", "places-panel");
  box.append(renderPlanEditor(v.places, {
    start: v.trip.start_date,
    makeRow: (e) => placeRow(id, e, reload),
    save: async (items) => { try { await api("PUT", `/api/trips/${id}/order`, { items }); } catch (err) { toast(err.message); } await reload(); },
  }));
  box.append(routeBox(id));
  return box;
}

// route planner (R22)
function routeBox(id) {
  const rt = el("section", "route-box", null, { "aria-label": t("Plan a route") });
  rt.append(el("h3", null, t("Plan a route")));
  const form = el("form", "inline-form");
  const sel = el("select", null, null, { "aria-label": t("Number of days"), "data-testid": "route-days" });
  for (let i = 1; i <= 7; i++) sel.append(new Option(i === 1 ? t("{n} day", { n: i }) : t("{n} days", { n: i }), String(i)));
  const go = el("button", "btn primary", t("Plan route"), { type: "submit", "data-testid": "plan-route" });
  const inc = el("label", "chk"); const cb = el("input", null, null, { type: "checkbox" }); cb.checked = true; inc.append(cb, document.createTextNode(" " + t("Include Maybe places")));
  form.append(sel, go, inc);
  const out = el("div", "route-out", null, { "aria-live": "polite" });
  form.onsubmit = async (ev) => {
    ev.preventDefault(); go.disabled = true;
    try { renderRoute(out, await api("POST", `/api/trips/${id}/route`, { days: Number(sel.value), include_maybe: cb.checked })); }
    catch (e) { toast(e.message); }
    go.disabled = false;
  };
  rt.append(form, out);
  return rt;
}

function placeRow(tripId, e, reload) {
  const li = el("li", "prow", null, { "data-testid": "place-row" });
  const p = e.place;
  const top = el("div", "prow-top");
  const pics = p && p.type !== "restaurant" ? photosFor(p.id) : [];
  if (pics.length) { // a small photo of a sight; opens the full-screen viewer
    const th = el("button", "prow-ph", null, { type: "button", "aria-label": t("Open photo {n} of {total} full screen", { n: 1, total: pics.length }) + ": " + p.name, "data-testid": "trip-photo" });
    const im = el("img", null, null, { src: pics[0].sm, width: "400", height: "225", alt: "", loading: "lazy", decoding: "async" });
    im.addEventListener("error", () => { th.classList.add("prow-ph-fallback"); im.src = MASCOT_FALLBACK_SRC; }, { once: true });
    th.append(im);
    th.onclick = () => openViewer(p.id, p.name, 0);
    top.append(th);
  } else if (p) {
    const th = el("div", "prow-ph prow-ph-fallback", null, { "data-testid": "trip-photo-fallback" });
    const im = el("img", null, null, { src: MASCOT_FALLBACK_SRC, width: "400", height: "225", alt: "", loading: "lazy", decoding: "async" });
    th.append(im);
    top.append(th);
  }
  top.append(el("b", null, p ? p.name : t("Place no longer in our data")));
  if (p) top.append(el("span", "mut", [p.type === "restaurant" ? t("Food") : t("Sight"), p.city, p.price ? (p.price.max > 0 ? `${rm(p.price.min)}–${rm(p.price.max)}` : t("Free")) : ""].filter(Boolean).join(" · ")));
  li.append(top);
  if (e.badges.length) { const bw = el("div", "kv"); for (const x of e.badges) bw.append(el("span", "badge warn", badgeText(x), { "data-testid": "safety-badge" })); li.append(bw); }
  const ctl = el("div", "prow-ctl");
  const tier = el("select", null, null, { "aria-label": t("Priority") });
  tier.append(new Option(t("Must-go"), "must"), new Option(t("Maybe"), "maybe")); tier.value = e.tier;
  const day = el("select", null, null, { "aria-label": t("Day") });
  day.append(new Option(t("No day"), ""));
  for (let i = 1; i <= 14; i++) day.append(new Option(t("Day {n}", { n: i }), String(i)));
  day.value = e.day ? String(e.day) : "";
  const vis = el("label", "chk"); const vc = el("input", null, null, { type: "checkbox", "data-testid": "visited" }); vc.checked = e.visited; vis.append(vc, document.createTextNode(" " + t("Visited")));
  const rem = el("button", "act danger", null, { type: "button", "aria-label": t("Remove {name}", { name: p ? p.name : t("place") }) }); rem.append(icon("trash", 16));
  const patch = async (b) => { try { await api("PATCH", `/api/trips/${tripId}/places/${e.id}`, b); await reload(); } catch (err) { toast(err.message); } };
  tier.onchange = () => patch({ tier: tier.value });
  day.onchange = () => patch({ day: day.value ? Number(day.value) : null });
  vc.onchange = () => patch({ visited: vc.checked });
  rem.onclick = async () => { try { await api("DELETE", `/api/trips/${tripId}/places/${e.id}`); toast(t("Removed")); await reload(); } catch (err) { toast(err.message); } };
  const swp = actBtn("swap", t("Swap"), { type: "button", "aria-haspopup": "menu", "data-testid": "swap-place", "aria-label": t("Swap {name}", { name: p ? p.name : t("place") }) });
  swp.onclick = (ev) => { ev.stopPropagation(); const had = swp.parentElement.querySelector(".menu"); closeMenus(); if (!had) openSwapMenu(tripId, e, swp, reload); };
  const bu = p ? bookingUrl(p.id) : null;
  if (bu) { const bk = el("a", "act book-link", null, { href: bu, target: "_blank", rel: "noopener noreferrer", "data-testid": "book-link", "aria-label": t("Book / buy tickets") + ": " + p.name }); bk.append(icon("ticket", 16), el("span", null, t("Book / buy tickets"))); ctl.append(bk); }
  if (p) ctl.append(tier, day, vis, swp, rem); else ctl.append(tier, day, vis, rem);
  li.append(ctl);
  return li;
}

function renderRoute(out, r) {
  out.replaceChildren();
  if (!r.days.length) out.append(el("p", "mut", t("Nothing to route yet: no unvisited places with a map position.")));
  for (const d of r.days) {
    const sec = el("div", "route-day", null, { "data-testid": "route-day" });
    sec.append(el("h4", null, d.stops.length > 1 ? t("Day {n} · about {km} km between stops", { n: d.day, km: d.distance_km }) : t("Day {n}", { n: d.day })));
    const ol = el("ol");
    d.stops.forEach((s) => ol.append(el("li", null, s.name)));
    sec.append(ol);
    if (d.maps_url) sec.append(el("a", "act", t("Open day {n} in Google Maps", { n: d.day }), { href: d.maps_url, target: "_blank", rel: "noopener noreferrer" }));
    if (d.maps_truncated) sec.append(el("div", "mut", t("Google Maps accepts at most 9 middle stops, so the link skips some.")));
    out.append(sec);
  }
  if (r.skipped.length) out.append(el("p", "mut", t("Not routed: {list}.", { list: r.skipped.map((s) => (s.name || t("a place")) + " (" + t(REASON[s.reason] || s.reason) + ")").join(", ") })));
  out.append(el("p", "mut", t(r.note)));
}

// Inline rename (window.prompt is blocked in some embedded browsers and unfriendly on mobile)
function renameTrip(trip, reload) {
  const h = body().querySelector(".dlg-head h2");
  const input = el("input", "rename-input", null, { type: "text", maxlength: "60", "aria-label": t("Trip name"), "data-testid": "rename-trip" });
  input.value = trip.name;
  h.replaceWith(input); input.focus(); input.select();
  let done = false;
  const finish = async (ok) => {
    if (done) return; done = true;
    const name = input.value.trim();
    if (ok && name && name !== trip.name) { try { await api("PATCH", "/api/trips/" + trip.id, { name }); await refreshTrips(); } catch (e) { toast(e.message); } }
    await reload();
  };
  input.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); finish(true); } else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(false); } };
  input.onblur = () => finish(true);
}

export function initTrips() {
  $("#tripBtn").onclick = (e) => { e.stopPropagation(); if ($("#tripMenu").hidden) { $("#modeMenu").hidden = true; openTripMenu(); } else closeTripMenu(); };
  document.addEventListener("click", (e) => { if (!e.target.closest("#tripMenu") && !e.target.closest("#tripBtn")) closeTripMenu(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#tripMenu").hidden) { closeTripMenu(); $("#tripBtn").focus(); } });
  $("#tripMenu").addEventListener("keydown", (e) => {
    const items = [...$("#tripMenu").querySelectorAll(".mi")]; const i = items.indexOf(document.activeElement);
    if (e.key === "ArrowDown") { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
    else if (e.key === "Tab") closeTripMenu();
  });
  $("#tripsBtn").onclick = () => { if ($("#prof")?.open) $("#prof").close(); openTripsDialog(); };
  renderChip();
}
