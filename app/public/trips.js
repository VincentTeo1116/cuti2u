// Trips UI (R17-R25): "Save" on cards with a smart default, the trip chip in the composer, and the My trips dialog.
import { $, el, icon, actBtn, toast, copyText, confirmBox, closeMenus } from "/ui.js";
import { api } from "/api.js";
import { acct, signInUrl } from "/account.js";

const KEY = "cuti2u.trip";
let trips = [];
let activeId = null;
try { activeId = localStorage.getItem(KEY) || null; } catch { /* storage blocked: chip just resets on reload */ }

export const activeTripId = () => activeId;
const tripById = (id) => trips.find((t) => t.id === id);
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
  const t = tripById(activeId);
  $("#tripLabel").textContent = t ? t.name : "No trip";
  b.setAttribute("aria-label", t ? `Active trip: ${t.name}. Press to change` : "No active trip. Press to choose one");
  b.dataset.on = t ? "1" : "0";
  b.title = t ? "Chat answers use this trip's saved places" : "Choose a trip so answers know what you saved";
}
function closeTripMenu() { const m = $("#tripMenu"); if (m) m.hidden = true; $("#tripBtn")?.setAttribute("aria-expanded", "false"); }
function openTripMenu() {
  const menu = $("#tripMenu");
  menu.replaceChildren();
  const item = (label, sub, on, fn) => {
    const b = el("button", "mi", null, { type: "button", role: "menuitemradio", "aria-checked": String(on) });
    b.append(el("b", null, label)); if (sub) b.append(el("small", null, sub));
    b.onclick = () => { closeTripMenu(); fn(); $("#q").focus(); };
    return b;
  };
  menu.append(item("No trip", "Answers ignore your saved places", !activeId, () => setActive(null)));
  for (const t of trips) menu.append(item(t.name, `${t.places} place${t.places === 1 ? "" : "s"}`, t.id === activeId, () => setActive(t.id)));
  const manage = el("button", "mi", null, { type: "button", role: "menuitem" });
  manage.append(el("b", null, "Manage trips…"));
  manage.onclick = () => { closeTripMenu(); openTripsDialog(); };
  menu.append(manage);
  menu.hidden = false; $("#tripBtn").setAttribute("aria-expanded", "true");
  (menu.querySelector("[aria-checked=true]") || menu.querySelector(".mi")).focus();
}

// ---------------------------------------------------------------- "Save" on a result card (R17)
export function saveButton(item) {
  const wrap = el("div", "tripwrap");
  const btn = actBtn("bookmark", "Save", { type: "button", "aria-expanded": "false", "aria-pressed": "false", "data-testid": "save-place" });
  btn.onclick = (e) => { e.stopPropagation(); const had = wrap.querySelector(".menu"); closeMenus(); if (!had) openAddMenu(wrap, btn, item); };
  wrap.append(btn);
  return wrap;
}
function markSaved(btn, name) {
  btn.setAttribute("aria-pressed", "true");
  btn.replaceChildren(icon("check", 16), document.createTextNode("Saved"));
  btn.title = "Saved to " + name;
}
async function openAddMenu(wrap, btn, item) {
  const menu = el("div", "menu", null, { role: "group", "aria-label": "Save to a trip", "data-testid": "add-menu" });
  wrap.append(menu);
  if (!acct.signedIn) {
    menu.append(el("div", "menu-note", "Sign in to save places into a trip and keep them on every device."));
    menu.append(el("a", "btn primary", "Sign in with Google", { href: signInUrl("/") }));
    return;
  }
  menu.append(el("div", "menu-note", "Loading your trips…"));
  let s;
  try { s = await api("GET", `/api/trips/suggest?type=${encodeURIComponent(item.type)}&id=${encodeURIComponent(item.id)}`); }
  catch (e) { menu.replaceChildren(el("div", "menu-note", e.message)); return; }
  menu.replaceChildren(el("div", "menu-note", "Add to which trip?"));
  const already = new Set(s.already_in_trip_ids);
  const ordered = [...s.trips].sort((a, b) => (b.id === s.suggested_trip_id) - (a.id === s.suggested_trip_id));
  for (const t of ordered) {
    const isIn = already.has(t.id);
    const b = el("button", null, t.name + (t.id === s.suggested_trip_id ? "  (suggested)" : "") + (isIn ? "  (already added)" : ""), { type: "button", "data-testid": "add-to-trip" });
    b.disabled = isIn;
    b.onclick = () => addTo(item, t, btn);
    menu.append(b);
  }
  const row = el("div", "linkrow");
  row.append(el("span", null, ordered.length ? "Or start a new trip:" : "Start your first trip:"));
  const input = el("input", null, null, { type: "text", maxlength: "60", "aria-label": "New trip name", "data-testid": "new-trip-name" });
  input.value = s.new_trip_name;
  const create = el("button", "btn primary", "Create and add", { type: "button", "data-testid": "create-trip-add" });
  create.onclick = async () => {
    const name = input.value.trim();
    if (!name) { toast("Please name the trip."); return; }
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
    toast("Added to " + trip.name);
    await refreshTrips();
    if (!activeId) setActive(trip.id); // the first trip you save into becomes the active one, so chat knows about it
  } catch (e) {
    closeMenus();
    toast(e.code === "duplicate" ? "That place is already in " + trip.name : e.message);
  }
}

// ---------------------------------------------------------------- My trips dialog (R19-R23, R25)
const REASON = { visited: "already visited", no_coordinates: "no map position in our data", unavailable: "no longer in our data" };
const dlg = () => $("#tripsDlg");
const body = () => $("#tripsBody");
const rm = (n) => "RM" + n;

export async function openTripsDialog(openId) {
  if (!acct.signedIn) { toast("Sign in to see your trips."); return; }
  if (!dlg().open) dlg().showModal();
  if (openId) await showTrip(openId); else await showList();
}
function head(title, onBack) {
  const h = el("header", "dlg-head");
  if (onBack) { const b = actBtn("back", "Back", { type: "button", "data-testid": "trips-back" }); b.onclick = onBack; h.append(b); }
  h.append(el("h2", null, title, { id: "tripsTitle" }));
  const x = el("button", "icon", null, { type: "button", "aria-label": "Close trips", "data-testid": "trips-close" }); x.append(icon("close", 20));
  x.onclick = () => dlg().close();
  h.append(x);
  return h;
}

async function showList() {
  body().replaceChildren(head("My trips"), el("p", "mut", "Loading…"));
  await refreshTrips();
  const b = body(); b.replaceChildren(head("My trips"));
  const form = el("form", "inline-form");
  const input = el("input", null, null, { type: "text", maxlength: "60", placeholder: "New trip name, e.g. Penang long weekend", "aria-label": "New trip name", "data-testid": "trip-name-input" });
  const add = el("button", "btn primary", "Create trip", { type: "submit" });
  form.append(input, add);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const name = input.value.trim(); if (!name) return;
    add.disabled = true;
    try { const d = await api("POST", "/api/trips", { name }); await refreshTrips(); await showTrip(d.trip.id); }
    catch (err) { add.disabled = false; toast(err.message); }
  };
  b.append(form);
  if (!trips.length) { b.append(el("p", "mut", "No trips yet. Press Save on any place in an answer to start one.")); return; }
  const ul = el("ul", "tlist");
  for (const t of trips) {
    const li = el("li");
    const o = el("button", "trow", null, { type: "button", "data-testid": "trip-row" });
    o.append(el("span", null, t.name), el("small", "mut", `${t.places} place${t.places === 1 ? "" : "s"}${t.id === activeId ? " · active in chat" : ""}`));
    o.onclick = () => showTrip(t.id);
    li.append(o); ul.append(li);
  }
  b.append(ul);
}

async function showTrip(id) {
  body().replaceChildren(head("Trip", showList), el("p", "mut", "Loading…"));
  let v;
  try { v = await api("GET", "/api/trips/" + id); } catch (e) { toast(e.message); await showList(); return; }
  const b = body(); b.replaceChildren(head(v.trip.name, showList));
  const reload = () => showTrip(id);

  const bar = el("div", "trip-actions");
  const useB = actBtn("trip", activeId === id ? "Active in chat" : "Use in chat", { type: "button", "aria-pressed": String(activeId === id), "data-testid": "use-trip" });
  useB.onclick = () => { setActive(activeId === id ? null : id); reload(); };
  const ren = actBtn("pencil", "Rename", { type: "button" });
  ren.onclick = () => renameTrip(v.trip, reload);
  const sh = actBtn("share", "Share link", { type: "button", "data-testid": "share-trip" });
  const del = actBtn("trash", "Delete", { type: "button", "data-testid": "delete-trip" });
  del.onclick = async () => {
    if (!(await confirmBox("Delete this trip?", `"${v.trip.name}" and its saved places will be removed.`))) return;
    try { await api("DELETE", "/api/trips/" + id); if (activeId === id) setActive(null); toast("Trip deleted"); await showList(); } catch (e) { toast(e.message); }
  };
  bar.append(useB, ren, sh, del);
  b.append(bar);
  const shareHost = el("div", "share-host"); b.append(shareHost);
  sh.onclick = async () => {
    sh.disabled = true;
    try {
      const d = await api("POST", `/api/trips/${id}/share`, {});
      shareHost.replaceChildren();
      const row = el("div", "linkrow");
      const input = el("input", null, null, { type: "text", readonly: "", "aria-label": "Trip link", "data-testid": "trip-share-url" }); input.value = d.url;
      const cp = el("button", "btn primary", "Copy link", { type: "button" });
      cp.onclick = async () => toast((await copyText(d.url)) ? "Link copied" : "Couldn't copy");
      row.append(el("span", "mut", "Anyone with this link can see this trip (places, tiers, budget) for 30 days. It never shows your name or your halal/allergy profile."), input, cp);
      shareHost.append(row); input.select();
    } catch (e) { toast(e.message); }
    sh.disabled = false;
  };

  // budget (R23): a range, with unknowns stated instead of counted as zero
  const bud = v.budget;
  b.append(el("p", "budget", bud.priced ? `Rough cost per person: ${rm(bud.min)}–${rm(bud.max)} (${bud.priced} priced${bud.unknown ? `, ${bud.unknown} with no price in our data` : ""}).` : "No prices in our data for these places yet.", { "data-testid": "budget" }));
  if (v.warnings) b.append(el("div", "notice", `${v.warnings} place${v.warnings === 1 ? "" : "s"} may not suit your halal/allergy profile. Look for the labels below.`, { role: "status" }));

  if (!v.places.length) { b.append(el("p", "mut", "This trip is empty. Press Save on places in an answer.")); return; }

  // places, grouped by day
  const groups = new Map();
  for (const e of v.places) { const k = e.day || 0; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); }
  for (const k of [...groups.keys()].sort((a, c) => (a || 99) - (c || 99))) {
    b.append(el("h3", "daylabel", k ? "Day " + k : "Not scheduled yet"));
    const ul = el("ul", "plist");
    for (const e of groups.get(k)) ul.append(placeRow(id, e, reload));
    b.append(ul);
  }

  // route planner (R22)
  const rt = el("section", "route-box", null, { "aria-label": "Plan a route" });
  rt.append(el("h3", null, "Plan a route"));
  const form = el("form", "inline-form");
  const sel = el("select", null, null, { "aria-label": "Number of days", "data-testid": "route-days" });
  for (let i = 1; i <= 7; i++) sel.append(new Option(i + (i === 1 ? " day" : " days"), String(i)));
  const go = el("button", "btn primary", "Plan route", { type: "submit", "data-testid": "plan-route" });
  const inc = el("label", "chk"); const cb = el("input", null, null, { type: "checkbox" }); cb.checked = true; inc.append(cb, document.createTextNode(" Include Maybe places"));
  form.append(sel, go, inc);
  const out = el("div", "route-out", null, { "aria-live": "polite" });
  form.onsubmit = async (ev) => {
    ev.preventDefault(); go.disabled = true;
    try { renderRoute(out, await api("POST", `/api/trips/${id}/route`, { days: Number(sel.value), include_maybe: cb.checked })); }
    catch (e) { toast(e.message); }
    go.disabled = false;
  };
  rt.append(form, out);
  b.append(rt);
}

function placeRow(tripId, e, reload) {
  const li = el("li", "prow", null, { "data-testid": "place-row" });
  const p = e.place;
  const top = el("div", "prow-top");
  top.append(el("b", null, p ? p.name : "Place no longer in our data"));
  if (p) top.append(el("span", "mut", [p.type === "restaurant" ? "Food" : "Sight", p.city, p.price ? (p.price.max > 0 ? `${rm(p.price.min)}–${rm(p.price.max)}` : "Free") : ""].filter(Boolean).join(" · ")));
  li.append(top);
  if (e.badges.length) { const bw = el("div", "kv"); for (const x of e.badges) bw.append(el("span", "badge warn", x.text, { "data-testid": "safety-badge" })); li.append(bw); }
  const ctl = el("div", "prow-ctl");
  const tier = el("select", null, null, { "aria-label": "Priority" });
  tier.append(new Option("Must-go", "must"), new Option("Maybe", "maybe")); tier.value = e.tier;
  const day = el("select", null, null, { "aria-label": "Day" });
  day.append(new Option("No day", ""));
  for (let i = 1; i <= 14; i++) day.append(new Option("Day " + i, String(i)));
  day.value = e.day ? String(e.day) : "";
  const vis = el("label", "chk"); const vc = el("input", null, null, { type: "checkbox", "data-testid": "visited" }); vc.checked = e.visited; vis.append(vc, document.createTextNode(" Visited"));
  const rem = el("button", "act", null, { type: "button", "aria-label": "Remove " + (p ? p.name : "place") }); rem.append(icon("trash", 16));
  const patch = async (b) => { try { await api("PATCH", `/api/trips/${tripId}/places/${e.id}`, b); await reload(); } catch (err) { toast(err.message); } };
  tier.onchange = () => patch({ tier: tier.value });
  day.onchange = () => patch({ day: day.value ? Number(day.value) : null });
  vc.onchange = () => patch({ visited: vc.checked });
  rem.onclick = async () => { try { await api("DELETE", `/api/trips/${tripId}/places/${e.id}`); toast("Removed"); await reload(); } catch (err) { toast(err.message); } };
  ctl.append(tier, day, vis, rem);
  li.append(ctl);
  return li;
}

function renderRoute(out, r) {
  out.replaceChildren();
  if (!r.days.length) out.append(el("p", "mut", "Nothing to route yet: no unvisited places with a map position."));
  for (const d of r.days) {
    const sec = el("div", "route-day", null, { "data-testid": "route-day" });
    sec.append(el("h4", null, d.stops.length > 1 ? `Day ${d.day} · about ${d.distance_km} km between stops` : `Day ${d.day}`));
    const ol = el("ol");
    d.stops.forEach((s) => ol.append(el("li", null, s.name)));
    sec.append(ol);
    if (d.maps_url) sec.append(el("a", "act", "Open day " + d.day + " in Google Maps", { href: d.maps_url, target: "_blank", rel: "noopener noreferrer" }));
    if (d.maps_truncated) sec.append(el("div", "mut", "Google Maps accepts at most 9 middle stops, so the link skips some."));
    out.append(sec);
  }
  if (r.skipped.length) out.append(el("p", "mut", "Not routed: " + r.skipped.map((s) => (s.name || "a place") + " (" + (REASON[s.reason] || s.reason) + ")").join(", ") + "."));
  out.append(el("p", "mut", r.note));
}

// Inline rename (window.prompt is blocked in some embedded browsers and unfriendly on mobile)
function renameTrip(trip, reload) {
  const h = body().querySelector(".dlg-head h2");
  const input = el("input", "rename-input", null, { type: "text", maxlength: "60", "aria-label": "Trip name", "data-testid": "rename-trip" });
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
  $("#tripsBtn").onclick = () => openTripsDialog();
  renderChip();
}
