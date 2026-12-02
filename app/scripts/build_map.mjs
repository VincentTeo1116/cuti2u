// Builds public/map-my.js (simplified SVG state outlines) and public/regions.js (names, centres, island) from Natural Earth admin-1 boundaries.
// Natural Earth is PUBLIC DOMAIN (https://www.naturalearthdata.com/about/terms-of-use/), so there is no attribution duty; we credit it anyway in the README.
//   node scripts/build_map.mjs <path to ne_10m_admin_1_states_provinces.geojson>
// A SCHEMATIC map, not to scale: Peninsular Malaysia is enlarged by PEN_ZOOM (its states are small and close together, so they need more room to tap),
// and East Malaysia (Sabah, Sarawak, Labuan) is placed just east of it, vertically centred. The planner says so under the map.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SRC = process.argv[2];
if (!SRC) { console.error("usage: node scripts/build_map.mjs <ne_10m_admin_1_states_provinces.geojson>"); process.exit(1); }
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");

const CODE = { "MY-01": "JHR", "MY-02": "KDH", "MY-03": "KTN", "MY-04": "MLK", "MY-05": "NSN", "MY-06": "PHG", "MY-07": "PNG", "MY-08": "PRK", "MY-09": "PLS", "MY-10": "SGR", "MY-11": "TRG", "MY-12": "SBH", "MY-13": "SWK", "MY-14": "KUL", "MY-15": "LBN", "MY-16": "PJY" };
const EAST = new Set(["SBH", "SWK", "LBN"]);
const PEN_ZOOM = 1.7;     // the peninsula is drawn this much bigger than East Malaysia
const GAP = 30;           // svg units between the peninsula and Borneo
const SCALE = 44;         // svg units per degree
const TOL = 0.010;        // Douglas-Peucker tolerance in degrees (about 1.1 km)
const MIN_AREA = 0.006;   // drop rings smaller than this (square degrees) unless it is the feature's biggest

const gj = JSON.parse(fs.readFileSync(SRC, "utf8"));
const feats = gj.features.filter((f) => CODE[f.properties.iso_3166_2]);
if (feats.length !== 16) throw new Error("expected 16 Malaysian states, got " + feats.length);

const area = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]); return Math.abs(a / 2); };
const centroid = (r) => { let x = 0, y = 0, a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const f = r[j][0] * r[i][1] - r[i][0] * r[j][1]; x += (r[j][0] + r[i][0]) * f; y += (r[j][1] + r[i][1]) * f; a += f; } a *= 3; return [x / a, y / a]; };

function dp(pts, tol) { // Douglas-Peucker on an open polyline
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let dmax = 0, idx = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1e-12;
    for (let i = a + 1; i < b; i++) { const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + bx * ay - by * ax) / len; if (d > dmax) { dmax = d; idx = i; } }
    if (dmax > tol) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

const states = {}; const info = {};
let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
const bbox = {};
// peninsula: lng 99.6..104.6, lat 1.2..6.75; Borneo: lng 109.6..119.3, lat 0.85..7.4 (Natural Earth extents)
const PEN_RIGHT = (104.7 - 99) * SCALE * PEN_ZOOM, PEN_MID_Y = (8 - 3.98) * SCALE * PEN_ZOOM, EAST_MID_LAT = 4.12;
const proj = (code, [lng, lat]) => EAST.has(code)
  ? [PEN_RIGHT + GAP + (lng - 109.6) * SCALE, PEN_MID_Y + (EAST_MID_LAT - lat) * SCALE]
  : [(lng - 99) * SCALE * PEN_ZOOM, (8 - lat) * SCALE * PEN_ZOOM];

for (const f of feats) {
  const code = CODE[f.properties.iso_3166_2];
  const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  const rings = polys.map((p) => p[0]).sort((a, b) => area(b) - area(a));
  const kept = rings.filter((r, i) => i === 0 || area(r) >= MIN_AREA);
  const main = rings[0];
  const [cx, cy] = centroid(main);
  info[code] = { center: [Math.round(cy * 1000) / 1000, Math.round(cx * 1000) / 1000], east: EAST.has(code), area_km2: Math.round(area(main) * 12300) };
  const d = kept.map((r) => {
    const pts = dp(r.slice(0, -1), TOL).map((p) => proj(code, p));
    if (pts.length < 3) return "";
    for (const [x, y] of pts) { const b = (bbox[code] ||= [1e9, 1e9, -1e9, -1e9]); b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
    return "M" + pts.map(([x, y]) => `${Math.round(x * 10) / 10} ${Math.round(y * 10) / 10}`).join("L") + "Z";
  }).filter(Boolean).join("");
  const [px, py] = proj(code, [cx, cy]);
  states[code] = { d, x: Math.round(px * 10) / 10, y: Math.round(py * 10) / 10 };
}

const pad = 6;
const vb = [Math.floor(minX - pad), Math.floor(minY - pad), Math.ceil(maxX - minX + 2 * pad), Math.ceil(maxY - minY + 2 * pad)];
const order = Object.keys(states).sort((a, b) => (info[b].area_km2 - info[a].area_km2)); // big first so small states are drawn on top

fs.writeFileSync(path.join(OUT, "map-my.js"),
`// GENERATED by scripts/build_map.mjs from Natural Earth admin-1 (public domain). Do not edit by hand.
// Schematic: the peninsula is enlarged ${PEN_ZOOM}x and East Malaysia is placed beside it (not to scale).
export const VIEWBOX = ${JSON.stringify(vb)};
export const DRAW_ORDER = ${JSON.stringify(order)};
export const PATHS = ${JSON.stringify(states)};
// How a latitude/longitude becomes a point on this map (same formula as the outlines above); used to plot a trip's stops. bbox = [minX, minY, maxX, maxY] per state.
export const PROJ = ${JSON.stringify({ scale: SCALE, zoom: PEN_ZOOM, penRight: Math.round(PEN_RIGHT * 1000) / 1000, penMidY: Math.round(PEN_MID_Y * 1000) / 1000, gap: GAP, eastMidLat: EAST_MID_LAT, eastLng0: 109.6, penLng0: 99, penLat0: 8, eastSplitLng: 106 })};
export const BBOX = ${JSON.stringify(Object.fromEntries(Object.entries(bbox).map(([c, b]) => [c, b.map((v) => Math.round(v * 10) / 10)])))};
`);
const NAMES = { JHR: "Johor", KDH: "Kedah (incl. Langkawi)", KTN: "Kelantan", MLK: "Melaka", NSN: "Negeri Sembilan", PHG: "Pahang", PRK: "Perak", PLS: "Perlis", PNG: "Penang", SBH: "Sabah", SWK: "Sarawak", SGR: "Selangor", TRG: "Terengganu", KUL: "Kuala Lumpur", PJY: "Putrajaya", LBN: "Labuan" };
fs.writeFileSync(path.join(OUT, "regions.js"),
`// GENERATED by scripts/build_map.mjs (centres from Natural Earth, public domain). English names = the keys the translation files use.
// center = [lat, lng] of the biggest piece; east = part of East Malaysia (Borneo); tiny = too small to tap reliably on a map.
export const REGIONS = ${JSON.stringify(Object.fromEntries(Object.keys(NAMES).sort().map((c) => [c, { name: NAMES[c], center: info[c].center, east: info[c].east, tiny: info[c].area_km2 < 2500 }])), null, 1)};
export const REGION_CODES = Object.keys(REGIONS);
`);
console.log("viewBox", vb.join(" "), "| map-my.js", fs.statSync(path.join(OUT, "map-my.js")).size, "bytes | regions.js", fs.statSync(path.join(OUT, "regions.js")).size, "bytes");
console.log(Object.entries(info).map(([c, i]) => `${c}:${i.area_km2}`).join(" "));
