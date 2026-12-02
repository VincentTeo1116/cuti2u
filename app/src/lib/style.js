// Travel-style helpers. PURE (no Worker imports) so they can be unit-tested in plain Node.
// Style only nudges the order of rows that ALREADY passed the hard filters; it can never add or remove a row (R32).

export const AXES = ["pace", "social", "nature", "adventure", "spend", "food", "plan"];
const LANGS = ["en", "ms", "zh"];

export const sanitizeLang = (v) => (LANGS.includes(v) ? v : null);

// Nickname is shown back to the user and may reach HTML in a naive client, so markup characters are removed at the source.
export function cleanName(v) {
  if (typeof v !== "string") return "";
  const s = v.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, " ").replace(/[<>&"']/g, "").replace(/\s+/g, " ").trim();
  return Array.from(s).slice(0, 30).join("").trim();
}

// Each axis: finite number clamped to [-1,1], 2 decimals; missing = 0; nothing valid at all = null.
export function sanitizeStyle(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const out = {};
  let any = false;
  for (const k of AXES) {
    const x = Object.hasOwn(v, k) ? v[k] : undefined;
    if (typeof x === "number" && Number.isFinite(x)) {
      out[k] = Math.round(Math.max(-1, Math.min(1, x)) * 100) / 100 || 0; // "|| 0" turns -0 into 0
      any = true;
    } else out[k] = 0;
  }
  return any ? out : null;
}

const clamp = (x, lo = -1, hi = 1) => Math.max(lo, Math.min(hi, x));
const list = (v) => (Array.isArray(v) ? v : String(v ?? "").split("|")).filter(Boolean);
const hasNum = (x) => x !== null && x !== undefined && x !== "" && Number.isFinite(Number(x));

// Per-row signals in [-1,1]; 0 when the row says nothing. pace and plan have none (prompt-only).
export function styleFeatures(kind, row) {
  const r = row || {};
  const tags = new Set(list(r.tags));
  const cats = new Set(list(r.categories));
  const cuis = new Set(list(r.cuisine));
  const venue = r.venue_type || "";
  const f = { social: 0, nature: 0, adventure: 0, spend: 0, food: 0 };
  const add = (set, key, w) => { for (const [name, val] of w) if (set.has(name)) f[key] += val; };

  add(tags, "social", [["lively", 0.6], ["late_night", 0.4], ["supper", 0.4], ["quiet", -0.6], ["relaxing", -0.4], ["spiritual", -0.4]]);
  add(cats, "social", [["market", 0.5], ["theme_park", 0.5]]);
  if (venue === "night_market") f.social += 0.5;

  if (kind === "trip") {
    add(cats, "nature", [["nature", 0.6], ["wildlife", 0.5], ["beach", 0.4], ["island", 0.4], ["adventure", 0.3], ["heritage", -0.6], ["museum_art", -0.6], ["religious_cultural", -0.5]]);
    add(cats, "adventure", [["wildlife", 0.3], ["adventure", 0.5]]);
    if (r.accessible && r.rain_friendly) f.adventure -= 0.3;
  }
  add(tags, "adventure", [["adventurous", 0.6], ["hidden_gem", 0.4], ["local_life", 0.3], ["sporty", 0.4], ["relaxing", -0.4], ["elderly_friendly", -0.4], ["luxury", -0.3]]);

  // attractions use tier 0..3 (0 = free), restaurants 1..4
  if (hasNum(r.price_tier)) f.spend += kind === "trip" ? (Number(r.price_tier) - 1.5) / 1.5 : (Number(r.price_tier) - 2.5) / 1.5;
  add(tags, "spend", [["luxury", 0.5], ["budget", -0.5]]);

  if (kind === "food") {
    add(tags, "food", [["local_life", 0.5], ["local_favourite", 0.5]]);
    if (["hawker", "street_stall", "night_market", "kopitiam", "food_court"].includes(venue)) f.food += 0.4;
    if (venue === "mamak" || cuis.has("mamak")) f.food += 0.4;
    add(cuis, "food", [["indigenous", 0.6], ["seafood", 0.3], ["western", -0.5], ["cafe", -0.5], ["fusion", -0.5], ["dessert", -0.3]]);
    if (venue === "cafe") f.food -= 0.5;
  }
  for (const k of Object.keys(f)) f[k] = clamp(f[k]);
  return f;
}

export function styleBoost(style, kind, row) {
  if (!style) return 0;
  const f = styleFeatures(kind, row);
  let s = 0;
  for (const k of Object.keys(f)) s += (Number.isFinite(style[k]) ? style[k] : 0) * f[k];
  return clamp(s / 2);
}

// Re-orders `rows` in place (same objects, same count) and returns how many rows got a non-zero boost.
export function applyStyle(rows, style, kind, method) {
  if (!style || !Array.isArray(rows) || !rows.length) return 0;
  const w = method === "semantic" ? 0.05 : 0.5;
  let n = 0;
  const idx = new Map(rows.map((r, i) => [r, i]));
  for (const r of rows) {
    const b = styleBoost(style, kind, r);
    if (b !== 0) { n++; r.score = (Number.isFinite(r.score) ? r.score : 0) + b * w; }
  }
  rows.sort((a, b) => b.score - a.score || idx.get(a) - idx.get(b)); // ties keep the old order
  return n;
}

const HINTS = {
  pace: ["a relaxed pace", "a packed schedule"],
  social: ["quiet places", "lively places"],
  nature: ["culture and history over nature", "nature over culture"],
  adventure: ["comfortable, easy experiences", "adventurous experiences"],
  spend: ["budget-friendly options", "treating themselves"],
  food: ["familiar food", "adventurous eating"],
  plan: ["a planned itinerary", "spontaneous plans"],
};
export function styleSummary(style) {
  if (!style) return "";
  return AXES.filter((k) => Math.abs(style[k]) >= 0.25).map((k) => "prefers " + HINTS[k][style[k] < 0 ? 0 : 1]).join("; ");
}

export function stopsPerDay(style) {
  const p = style && Number.isFinite(style.pace) ? style.pace : 0;
  return p <= -0.4 ? 3 : p >= 0.4 ? 5 : 4;
}
