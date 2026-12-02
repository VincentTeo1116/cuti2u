// Pure helpers for the My trips views (no DOM, no network, so they are unit-tested): composition donut, route map geometry,
// timeline order and the calendar (.ics) file. Used by tripviews.js in the browser and by tests/unit_v12.test.mjs.

import { PROJ, BBOX, VIEWBOX } from "./map-my.js";

// "museum_art" -> "Museum art"
export const humanize = (k) => { const s = String(k || "other").replace(/_/g, " ").trim(); return s.charAt(0).toUpperCase() + s.slice(1); };

// What a trip is made of. Each place counts once (first category / cuisine), so the parts add up to the whole, as a donut needs.
// Segments are keyed by type + kind, biggest first, the tail merged into "Other" so the chart stays readable.
export function composition(entries, max = 5) {
  const m = new Map(); let sights = 0, food = 0, total = 0;
  for (const e of entries || []) {
    const p = e.place; if (!p) continue;
    const type = p.type === "restaurant" ? "food" : "sight";
    if (type === "food") food++; else sights++;
    total++;
    const kind = Array.isArray(p.kind) && p.kind.length ? p.kind[0] : "other";
    const key = type + ":" + kind;
    const cur = m.get(key) || { key, type, kind, n: 0 }; cur.n++; m.set(key, cur);
  }
  let segs = [...m.values()].sort((a, b) => b.n - a.n || a.key.localeCompare(b.key));
  if (segs.length > max) {
    const rest = segs.slice(max - 1), keep = segs.slice(0, max - 1);
    keep.push({ key: "other", type: "other", kind: "other", n: rest.reduce((s, x) => s + x.n, 0) });
    segs = keep;
  }
  return { total, sights, food, segments: segs.map((s) => ({ ...s, pct: total ? Math.round((s.n / total) * 100) : 0 })) };
}

// Stroke-dash arcs for a donut drawn with circles: each arc starts where the previous ended.
export function donutArcs(segments, r = 40) {
  const total = segments.reduce((s, x) => s + x.n, 0), C = 2 * Math.PI * r;
  let cum = 0;
  return segments.map((s) => {
    const len = total ? (s.n / total) * C : 0;
    const arc = { dash: len, gap: C - len, offset: -cum, C };
    cum += len;
    return arc;
  });
}

// Days in order (unscheduled last); inside a day the order is the order the places were added.
export function timelineDays(entries) {
  const list = (entries || []).map((e, i) => ({ e, i })).sort((a, b) => (a.e.day || 1e9) - (b.e.day || 1e9) || a.i - b.i);
  const out = [];
  for (const { e } of list) {
    const last = out[out.length - 1];
    if (last && last.day === (e.day || null)) last.items.push(e); else out.push({ day: e.day || null, items: [e] });
  }
  return out;
}

// ---------- ordering: the places of a trip as one list with a header per day, so a place can be dragged across days ----------
// [{t:"h", day:1}, {t:"e", e:entry}, ..., {t:"h", day:null} (= not scheduled yet), {t:"e", e:entry}]. One empty day is offered after the last used one,
// so there is always somewhere to drop a place for a new day. The first element is always a header, so a place always belongs to a day (or to "not scheduled").
export function buildFlat(entries, { extra = 1, max = 14 } = {}) {
  const list = entries || [];
  const used = list.map((e) => e.day).filter((d) => Number.isInteger(d) && d >= 1);
  const top = Math.min(max, (used.length ? Math.max(...used) : 0) + extra);
  const out = [];
  for (let d = 1; d <= top; d++) { out.push({ t: "h", day: d }); for (const e of list) if (e.day === d) out.push({ t: "e", e }); }
  out.push({ t: "h", day: null });
  for (const e of list) if (!e.day || e.day > top) out.push({ t: "e", e });
  return out;
}
// The order to send to the server: every place once, with the day of the header above it.
export function flatToItems(flat) {
  let day = null; const out = [];
  for (const x of flat) { if (x.t === "h") day = x.day; else out.push({ id: x.e.id, day }); }
  return out;
}
const at = (flat, id) => flat.findIndex((x) => x.t === "e" && x.e.id === id);
// Move one place to slot `index` of the list without it (dropping at the very top, above the first day, is not possible).
export function moveTo(flat, id, index) {
  const i = at(flat, id); if (i < 0) return flat;
  const rest = flat.filter((_, k) => k !== i);
  const to = Math.max(1, Math.min(rest.length, Math.floor(index)));
  return [...rest.slice(0, to), flat[i], ...rest.slice(to)];
}
// One step up (-1) or down (+1). Stepping over a day header moves the place into the neighbouring day.
export function moveStep(flat, id, dir) {
  const i = at(flat, id); if (i < 0) return flat;
  const j = i + dir;
  if (j < 1 || j >= flat.length) return flat;
  const out = flat.slice(); [out[i], out[j]] = [out[j], out[i]];
  return out;
}
// Where a dragged place lands: the number of other rows whose middle is above the pointer.
export const insertIndexFor = (mids, y) => mids.filter((m) => m < y).length;
// "Fri 5 Mar" for day n of a trip that starts on startISO; "" without a start date.
export function dateLabel(startISO, day, locale = "en-MY") {
  if (!validDate(startISO) || !Number.isInteger(day) || day < 1) return "";
  return new Date(Date.parse(startISO + "T00:00:00Z") + (day - 1) * 86400000).toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

// ---------- route map on the Malaysia map ----------
// A schematic map (see scripts/build_map.mjs): the Peninsula is enlarged and East Malaysia sits beside it, so shapes are right but distances are not to scale.
export function projectLatLng(lat, lng) {
  const P = PROJ;
  return lng >= P.eastSplitLng
    ? [P.penRight + P.gap + (lng - P.eastLng0) * P.scale, P.penMidY + (P.eastMidLat - lat) * P.scale]
    : [(lng - P.penLng0) * P.scale * P.zoom, (P.penLat0 - lat) * P.scale * P.zoom];
}
export const isEast = (lng) => lng >= PROJ.eastSplitLng;

// Stops in trip order with map positions and numbers. Stops without coordinates are left out of the picture (they stay in the list).
export function routeStops(stops) {
  return (stops || []).filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lng)).map((s, i) => { const [x, y] = projectLatLng(s.lat, s.lng); return { ...s, n: i + 1, x, y }; });
}
export function routeLegs(points) {
  const legs = [];
  for (let i = 1; i < points.length; i++) legs.push({ from: points[i - 1].n, to: points[i].n, flight: isEast(points[i - 1].lng) !== isEast(points[i].lng) });
  return legs;
}

// The visible rectangle [x, y, w, h]. Zoomed: fits the states the trip uses and its stops, with the same shape as the full map. Not zoomed: the whole map.
export function viewFor(codes, points, { zoomed = true, pad = 0.12, minW = 130 } = {}) {
  const [vx, vy, vw, vh] = VIEWBOX;
  if (!zoomed) return [vx, vy, vw, vh];
  const boxes = (codes || []).filter((c) => BBOX[c]).map((c) => BBOX[c]);
  for (const p of points || []) boxes.push([p.x, p.y, p.x, p.y]);
  if (!boxes.length) return [vx, vy, vw, vh];
  const x0 = Math.min(...boxes.map((b) => b[0])), y0 = Math.min(...boxes.map((b) => b[1])), x1 = Math.max(...boxes.map((b) => b[2])), y1 = Math.max(...boxes.map((b) => b[3]));
  let w = Math.max(x1 - x0, 1) * (1 + 2 * pad), h = Math.max(y1 - y0, 1) * (1 + 2 * pad);
  w = Math.max(w, minW);
  const aspect = vw / vh;
  if (w / h < aspect) w = h * aspect; else h = w / aspect;
  if (w >= vw || h >= vh) return [vx, vy, vw, vh];
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const x = Math.min(Math.max(cx - w / 2, vx), vx + vw - w), y = Math.min(Math.max(cy - h / 2, vy), vy + vh - h);
  return [x, y, w, h];
}

// Markers of stops that are close together would sit on top of each other, so nudge them apart (positions are schematic anyway).
// Deterministic: identical points are pushed along a fixed angle per pair. min is in the same units as the points.
export function declutter(points, { min = 28, x0, x1, y0, y1 }) {
  const out = points.map((p) => ({ ...p }));
  for (let it = 0; it < 80; it++) {
    let moved = false;
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
      const a = out[i], b = out[j]; let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d >= min) continue;
      if (d < 1e-6) { dx = Math.cos(i * 2.4 + j); dy = Math.sin(i * 2.4 + j); d = 1; }
      const push = (min - d) / 2 + 0.01, ux = dx / d, uy = dy / d;
      a.x -= ux * push; a.y -= uy * push; b.x += ux * push; b.y += uy * push; moved = true;
    }
    for (const p of out) { p.x = Math.min(x1, Math.max(x0, p.x)); p.y = Math.min(y1, Math.max(y0, p.y)); }
    if (!moved) break;
  }
  return out;
}

// ---------- calendar file (RFC 5545) ----------
const icsEsc = (s) => String(s ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
// lines longer than 75 octets must be folded; count bytes, never split a character
export function foldLine(line) {
  const enc = new TextEncoder(); const out = []; let cur = "", bytes = 0, limit = 75;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (bytes + n > limit) { out.push(cur); cur = " "; bytes = 1; limit = 75; }
    cur += ch; bytes += n;
  }
  out.push(cur);
  return out.join("\r\n");
}
const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, "");
export const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s)) && !Number.isNaN(Date.parse(s + "T00:00:00Z")) && new Date(s + "T00:00:00Z").toISOString().slice(0, 10) === s;
// days: [{day, items:[{name, city}]}] with day >= 1. One all-day event per day. Unscheduled places are left out.
export function buildIcs({ name, startDate, days, now = new Date(), uid = "trip" }) {
  if (!validDate(startDate)) throw new Error("A valid start date (YYYY-MM-DD) is required.");
  const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//cuti2u//Malaysia trip planner//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:" + icsEsc(name)];
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const start = Date.parse(startDate + "T00:00:00Z");
  for (const d of days.filter((x) => x.day && x.items.length)) {
    const a = new Date(start + (d.day - 1) * 86400000), b = new Date(start + d.day * 86400000);
    L.push("BEGIN:VEVENT", `UID:${uid}-day${d.day}@cuti2u`, "DTSTAMP:" + stamp, "DTSTART;VALUE=DATE:" + ymd(a), "DTEND;VALUE=DATE:" + ymd(b),
      "SUMMARY:" + icsEsc(`${name} · Day ${d.day}`),
      "DESCRIPTION:" + icsEsc(d.items.map((x, i) => `${i + 1}. ${x.name}${x.city ? " (" + x.city + ")" : ""}`).join("\n")), "TRANSP:TRANSPARENT", "END:VEVENT");
  }
  L.push("END:VCALENDAR");
  return L.map(foldLine).join("\r\n") + "\r\n";
}
