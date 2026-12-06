// My trips views: timeline, route map, composition donut, keep/remove checklist, swap-a-stop menu and calendar export.
// Pure maths lives in tripviz.js (unit-tested); this file only draws it. No inline styles, no libraries, no map tiles.
import { el, icon, actBtn, toast, confirmBox, placeMenu, closeMenus, skeleton } from "/ui.js";
import { t, getLang } from "/i18n.js";
import { api } from "/api.js";
import { composition, donutArcs, timelineDays, routeStops, routeLegs, viewFor, declutter, humanize, buildIcs, validDate, dateLabel } from "/tripviz.js";
import { PATHS, DRAW_ORDER, VIEWBOX } from "/map-my.js";
import { REGIONS } from "/regions.js";

const NS = "http://www.w3.org/2000/svg";
const S = (tag, attrs = {}, cls) => { const n = document.createElementNS(NS, tag); if (cls) n.setAttribute("class", cls); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); return n; };

let leafletPromise = null;
function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (!leafletPromise) {
    leafletPromise = new Promise((resolve, reject) => {
      if (!document.querySelector('link[href="/vendor/leaflet/leaflet.css"]')) {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = "/vendor/leaflet/leaflet.css";
        document.head.append(link);
      }
      const s = document.createElement("script");
      s.src = "/vendor/leaflet/leaflet.js";
      s.onload = () => (window.L ? resolve(window.L) : reject(new Error("Leaflet unavailable")));
      s.onerror = () => reject(new Error("Leaflet load failed"));
      document.head.append(s);
    });
  }
  return leafletPromise;
}
const rm = (n) => "RM" + (Math.round(n * 100) / 100).toString();
const priceText = (p) => (p ? (p.max > 0 ? `${rm(p.min)}–${rm(p.max)}` : t("Free")) : "");
const typeText = (p) => (p.type === "restaurant" ? t("Food") : t("Sight"));
const kindText = (seg) => (seg.type === "other" ? t("Other") : (seg.type === "food" ? t("Food") : t("Sights")) + ": " + humanize(seg.kind));
const withPlace = (entries) => entries.filter((e) => e.place);

// ---- timeline: the order of the trip, day by day ----
const LOCALE = () => ({ en: "en-MY", ms: "ms-MY", zh: "zh-CN" }[getLang()] || "en-MY");
export function renderTimeline(entries, start = null) {
  const days = timelineDays(withPlace(entries));
  const root = el("div", "tl", null, { "data-testid": "timeline" });
  if (!days.length) { root.append(el("p", "mut", t("Nothing on the timeline yet."))); return root; }
  for (const d of days) {
    const sec = el("section", "tl-day", null, { "data-testid": "tl-day" });
    sec.append(el("h3", "daylabel", d.day ? [t("Day {n}", { n: d.day }), dateLabel(start, d.day, LOCALE())].filter(Boolean).join(" · ") : t("Not scheduled yet"), d.day ? { "data-wx-day": String(d.day) } : undefined));
    const ol = el("ol", "tl-list");
    d.items.forEach((e) => {
      const p = e.place;
      const li = el("li", "tl-item" + (e.visited ? " done" : ""), null, { "data-testid": "tl-item" });
      li.append(el("span", "tl-dot", null, { "aria-hidden": "true" }));
      const main = el("div", "tl-main");
      const top = el("div", "tl-top");
      top.append(el("b", null, p.name));
      if (e.visited) top.append(el("span", "badge", t("Visited")));
      if (e.tier === "maybe") top.append(el("span", "badge", t("Maybe")));
      main.append(top, el("div", "mut", [typeText(p), p.city, priceText(p.price)].filter(Boolean).join(" · ")));
      li.append(main); ol.append(li);
    });
    sec.append(ol); root.append(sec);
  }
  return root;
}

// ---- route map: the trip drawn on the Malaysia map, stops numbered in trip order, flights dashed ----
export function renderRouteMap(entries) {
  const root = el("div", "rmap", null, { "data-testid": "route-map" });
  const list = timelineDays(withPlace(entries)).flatMap((d) => d.items.map((e) => ({ e, day: d.day })));
  const codes = [...new Set(list.map((x) => x.e.place.region).filter((c) => PATHS[c]))];
  const pts = routeStops(list.filter((x) => Number.isFinite(x.e.place.lat) && Number.isFinite(x.e.place.lng)).map((x) => ({ lat: x.e.place.lat, lng: x.e.place.lng, name: x.e.place.name, day: x.day })));
  if (pts.length < 2) { root.append(el("p", "mut", t("Add at least two places with a map position to see the route."))); return root; }
  const legs = routeLegs(pts);
  const view = { zoomed: true };
  const mapBox = el("div", "rmap-leaflet", null, { "data-testid": "route-leaflet", role: "region", "aria-label": t("Route map: {n} stops in trip order.", { n: pts.length }) });
  const bar = el("div", "rmap-bar");
  const statesWrap = el("div", "rmap-states");
  for (const c of codes) statesWrap.append(el("span", "badge", t(REGIONS[c].name).split(/ *[(（]/)[0]));
  const toggle = el("button", "act", null, { type: "button", "data-testid": "route-zoom" });
  const updateToggle = () => toggle.replaceChildren(icon("route", 16), el("span", null, view.zoomed ? t("Show all Malaysia") : t("Zoom to this trip")));
  updateToggle();
  bar.append(statesWrap, toggle);
  root.append(bar, mapBox);
  if (legs.some((l) => l.flight)) root.append(el("div", "notice", legs.filter((l) => l.flight).length === 1 ? t("Dashed line: a flight between Peninsular Malaysia and Borneo.") : t("Dashed lines: flights between Peninsular Malaysia and Borneo.")));

  const ol = el("ol", "rmap-list");
  let lMap = null;
  const markers = new Map();
  const focusStop = (n, pan = false) => {
    ol.querySelectorAll("li").forEach((li) => li.classList.toggle("active", li.dataset.n === String(n)));
    markers.forEach((m, key) => {
      const elPin = m.getElement()?.querySelector(".rmap-pin");
      if (elPin) elPin.classList.toggle("active", key === String(n));
    });
    if (pan && lMap && markers.has(String(n))) {
      const m = markers.get(String(n));
      lMap.panTo(m.getLatLng(), { animate: true });
      m.openPopup();
    }
  };

  pts.forEach((p) => {
    const li = el("li", "rmap-stop", null, { "data-testid": "route-stop", "data-n": String(p.n) });
    const num = el("span", "rmap-num c" + (p.day ? (p.day - 1) % 6 : 6), String(p.n));
    const name = el("span", "rmap-stop-name", p.name);
    li.append(num, name);
    if (p.day) li.append(el("span", "rmap-stop-day mut", t("Day {n}", { n: p.day })));
    li.onmouseenter = () => focusStop(p.n, false);
    li.onmouseleave = () => focusStop(null, false);
    li.onclick = () => focusStop(p.n, true);
    ol.append(li);
  });
  root.append(ol);

  const fitMap = () => {
    if (!lMap || !window.L) return;
    if (view.zoomed) {
      const bounds = window.L.latLngBounds(pts.map((p) => [p.lat, p.lng]));
      lMap.fitBounds(bounds, { padding: [44, 44], maxZoom: 15 });
    } else {
      lMap.fitBounds([[0.8, 99.6], [7.4, 119.3]], { padding: [20, 20] });
    }
  };
  toggle.onclick = () => { view.zoomed = !view.zoomed; updateToggle(); fitMap(); };

  loadLeaflet().then((L) => {
    if (!mapBox.isConnected) return;
    lMap = L.map(mapBox, { zoomControl: true, scrollWheelZoom: true });
    // CARTO now answers every tile with an "API KEY REQUIRED" picture, so the map uses the standard OpenStreetMap tiles (no key).
    // OpenStreetMap blocks tile requests that carry no Referer (403 "Access blocked"), and the site sends none by default (Referrer-Policy: no-referrer).
    // Only the tile images get the site address (origin only, never the page path); every other request keeps no-referrer.
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
      referrerPolicy: "origin",
    }).addTo(lMap);

    legs.forEach((l, i) => {
      const a = pts[i], b = pts[i + 1];
      L.polyline([[a.lat, a.lng], [b.lat, b.lng]], {
        color: "#0B4F47",
        weight: 3,
        opacity: 0.85,
        dashArray: l.flight ? "7 7" : null,
      }).addTo(lMap);
    });

    pts.forEach((p) => {
      const cls = "rmap-pin c" + (p.day ? (p.day - 1) % 6 : 6);
      const pinIcon = L.divIcon({
        className: "rmap-pin-wrap",
        html: `<span class="${cls}">${p.n}</span>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        popupAnchor: [0, -14],
      });
      const marker = L.marker([p.lat, p.lng], { icon: pinIcon, title: `${p.n}. ${p.name}` }).addTo(lMap);
      const pop = el("div", "rmap-pop");
      pop.append(el("strong", null, `${p.n}. ${p.name}`));
      if (p.day) pop.append(el("span", "mut", " · " + t("Day {n}", { n: p.day })));
      marker.bindPopup(pop);
      marker.on("mouseover", () => focusStop(p.n, false));
      marker.on("mouseout", () => focusStop(null, false));
      marker.on("click", () => focusStop(p.n, false));
      markers.set(String(p.n), marker);
    });

    fitMap();
    requestAnimationFrame(() => lMap?.invalidateSize());
    setTimeout(() => lMap?.invalidateSize(), 120);
  }).catch(() => {
    mapBox.replaceChildren(el("p", "mut", t("Map could not load right now. Use Plan a route for Google Maps.")));
  });

  return root;
}

// ---- composition donut ----
export function renderMix(entries) {
  const c = composition(entries, 6);
  const root = el("div", "mix", null, { "data-testid": "mix" });
  if (!c.total) { root.append(el("p", "mut", t("Nothing to chart yet."))); return root; }
  const arcs = donutArcs(c.segments, 40);
  const summary = t("{a} sights and {b} places to eat.", { a: c.sights, b: c.food });
  const svg = S("svg", { viewBox: "0 0 100 100", role: "img", "aria-label": summary + " " + c.segments.map((s) => `${kindText(s)} ${s.n}`).join(", ") }, "donut");
  svg.append(S("circle", { cx: 50, cy: 50, r: 40 }, "donut-track"));
  const g = S("g", { transform: "rotate(-90 50 50)" });
  c.segments.forEach((s, i) => {
    const a = arcs[i];
    const ci = S("circle", { cx: 50, cy: 50, r: 40, "stroke-dasharray": `${a.dash.toFixed(3)} ${a.gap.toFixed(3)}`, "stroke-dashoffset": a.offset.toFixed(3) }, "donut-seg c" + (i % 6));
    ci.dataset.testid = "donut-seg"; g.append(ci);
  });
  svg.append(g);
  const tot = S("text", { x: 50, y: 52, "text-anchor": "middle" }, "donut-n"); tot.textContent = String(c.total); svg.append(tot);
  const tl = S("text", { x: 50, y: 63, "text-anchor": "middle" }, "donut-l"); tl.textContent = t("places"); svg.append(tl);
  const legend = el("ul", "legend", null, { "data-testid": "mix-legend" });
  c.segments.forEach((s, i) => {
    const li = el("li");
    li.append(el("span", "sw c" + (i % 6), null, { "aria-hidden": "true" }), el("span", "lg-name", kindText(s)), el("span", "lg-n", `${s.n} · ${s.pct}%`));
    legend.append(li);
  });
  const side = el("div", "mix-side"); side.append(el("p", "mix-sum", summary), legend);
  root.append(svg, side);
  return root;
}

// ---- keep / remove checklist: untick what you no longer want, then remove the unticked ones in one go ----
export function renderChecklist(entries, { onRemove }) {
  const list = withPlace(entries);
  const root = el("div", "ckl", null, { "data-testid": "checklist" });
  if (!list.length) { root.append(el("p", "mut", t("Nothing to check yet."))); return root; }
  const count = el("p", "ckl-count", null, { "aria-live": "polite", "data-testid": "ckl-count" });
  const btn = el("button", "btn danger", null, { type: "button", "data-testid": "ckl-remove" }); btn.append(icon("trash", 16), el("span"));
  const boxes = [];
  const ul = el("ul", "plist");
  for (const e of list) {
    const li = el("li", "prow ckl-row", null, { "data-testid": "ckl-row" });
    const lab = el("label", "chk ckl-lab");
    const cb = el("input", null, null, { type: "checkbox", "data-testid": "ckl-keep" }); cb.checked = true;
    lab.append(cb, el("span", "ckl-name", e.place.name), el("span", "mut", [typeText(e.place), e.place.city].filter(Boolean).join(" · ")));
    li.append(lab); ul.append(li); boxes.push({ cb, e, li });
  }
  const sync = () => {
    const drop = boxes.filter((x) => !x.cb.checked);
    boxes.forEach((x) => x.li.classList.toggle("dropped", !x.cb.checked));
    count.textContent = t("Keeping {k} of {n}", { k: boxes.length - drop.length, n: boxes.length });
    btn.disabled = !drop.length;
    btn.lastChild.textContent = drop.length === 1 ? t("Remove 1 unticked place") : t("Remove {n} unticked places", { n: drop.length });
  };
  boxes.forEach((x) => x.cb.addEventListener("change", sync));
  btn.onclick = async () => {
    const drop = boxes.filter((x) => !x.cb.checked).map((x) => x.e);
    if (!drop.length) return;
    if (!(await confirmBox(t("Remove unticked places?"), t("{n} places will be removed from this trip.", { n: drop.length }), t("Remove")))) return;
    await onRemove(drop);
  };
  sync();
  root.append(count, ul, btn);
  return root;
}

// ---- swap a stop for a similar place (same state and type; the halal/allergy profile is applied by the server) ----
export async function openSwapMenu(tripId, e, anchor, reload) {
  const wrap = anchor.parentElement;
  const menu = el("div", "menu", null, { role: "group", "aria-label": t("Swap for a similar place"), "data-testid": "swap-menu" });
  menu.append(el("span", "sr", t("Loading…")), skeleton(3));
  wrap.append(menu); placeMenu(menu, anchor);
  let r;
  try { r = await api("GET", `/api/trips/${tripId}/places/${e.id}/alternatives`); }
  catch (err) { menu.replaceChildren(el("div", "menu-note", err.message)); return; }
  menu.replaceChildren();
  if (!r.alternatives.length) { menu.append(el("div", "menu-note", t("No similar places match your profile."))); return; }
  menu.append(el("div", "menu-note", t("Swap {name} for:", { name: e.place.name })));
  for (const a of r.alternatives) {
    const b = el("button", "menu-item", null, { type: "button", role: "menuitem", "data-testid": "swap-option" });
    b.append(el("b", null, a.name), el("small", "mut", [a.city, priceText(a.price), a.km !== null ? t("{km} km away", { km: a.km }) : ""].filter(Boolean).join(" · ")));
    b.onclick = async () => {
      b.disabled = true;
      try { await api("PATCH", `/api/trips/${tripId}/places/${e.id}`, { replace_with: a.id }); closeMenus(); toast(t("Swapped")); await reload(); }
      catch (err) { b.disabled = false; toast(err.message); }
    };
    menu.append(b);
  }
}

// ---- calendar export (.ics) ----
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "trip";
export function renderExport(trip, entries) {
  const root = el("form", "inline-form export-form", null, { "data-testid": "export-panel" });
  const days = timelineDays(withPlace(entries)).filter((d) => d.day);
  if (!days.length) { const p = el("p", "mut", t("Give some places a day first, then you can add the trip to your calendar.")); p.dataset.testid = "export-none"; return p; }
  const lab = el("label", null, t("First day of the trip"), { for: "icsStart" });
  const input = el("input", "pl-input", null, { id: "icsStart", type: "date", "data-testid": "ics-start" });
  const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10); input.min = today; if (trip.start_date && trip.start_date >= today) input.value = trip.start_date;
  const err = el("p", "pl-err", null, { "aria-live": "polite", "data-testid": "ics-err" });
  const go = el("button", "btn primary", null, { type: "submit", "data-testid": "ics-download" }); go.append(icon("download", 16), el("span", null, t("Download calendar file")));
  root.onsubmit = (ev) => {
    ev.preventDefault(); err.textContent = "";
    if (!validDate(input.value)) { err.textContent = t("Choose the first day of your trip."); input.focus(); return; }
    const ics = buildIcs({ name: trip.name, startDate: input.value, days: days.map((d) => ({ day: d.day, items: d.items.map((e) => ({ name: e.place.name, city: e.place.city })) })), uid: trip.id });
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
    const a = el("a", null, null, { href: url, download: slug(trip.name) + ".ics" });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast(t("Calendar file downloaded"));
  };
  root.append(lab, input, go, err, el("p", "mut", t("One all-day event per day, listing that day's places. Days without places are skipped.")));
  return root;
}

// the print sheet: hidden on screen, the only thing printed (see @media print in app.css)
export function renderPrintSheet(trip, entries, budgetLine) {
  const sheet = el("section", "print-sheet", null, { "data-testid": "print-sheet", "aria-hidden": "true" });
  sheet.append(el("h1", null, trip.name), el("p", null, budgetLine), renderTimeline(entries, trip.start_date), el("p", "mut", t("Made with cuti2u. Check opening hours and halal status before you go.")));
  return sheet;
}
