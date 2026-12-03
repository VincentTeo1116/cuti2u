// Client-side profile (R31): the same contract and rules as the server's sanitizeProfile (src/auth.js, src/lib/style.js). PURE, no imports.
// halal / vegetarian / allergens are SAFETY filters; lang, name, style, use_style, setup are personalisation and never loosen a safety rule.
export const STYLE_KEYS = ["pace", "social", "nature", "adventure", "spend", "food", "plan"];
const LANGS = ["en", "ms", "zh"];
// Home state (for long weekends: holidays and weekends differ by state). Only the state code is kept, never a location.
export const HOME_STATES = ["JHR", "KDH", "KTN", "KUL", "LBN", "MLK", "NSN", "PHG", "PJY", "PLS", "PNG", "PRK", "SBH", "SGR", "SWK", "TRG"];

export const blankProfile = () => ({ halal: false, vegetarian: false, allergens: [], lang: null, name: "", style: null, use_style: true, setup: null, home: null });

export function cleanName(v) {
  if (typeof v !== "string") return "";
  const s = v.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ").replace(/[<>&"']/g, "").replace(/\s+/g, " ").trim();
  return Array.from(s).slice(0, 30).join("").trim();
}

export function normStyle(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const out = {};
  let any = false;
  for (const k of STYLE_KEYS) {
    const x = Object.hasOwn(v, k) ? v[k] : undefined;
    if (typeof x === "number" && Number.isFinite(x)) { out[k] = Math.round(Math.max(-1, Math.min(1, x)) * 100) / 100 || 0; any = true; } else out[k] = 0;
  }
  return any ? out : null;
}

// allergens: the list of allowed allergen codes (owned by app.js)
export function normProfile(p, allergens) {
  const o = p && typeof p === "object" ? p : {};
  return {
    halal: o.halal === true,
    vegetarian: o.vegetarian === true,
    allergens: Array.isArray(o.allergens) ? [...new Set(o.allergens.filter((a) => allergens.includes(a)))] : [],
    lang: LANGS.includes(o.lang) ? o.lang : null,
    name: cleanName(o.name),
    style: normStyle(o.style),
    use_style: o.use_style !== false,
    setup: o.setup === "done" || o.setup === "skipped" ? o.setup : null,
    home: HOME_STATES.includes(o.home) ? o.home : null,
  };
}

// "Blank" = nothing has ever been chosen (used to decide whether the server or this browser holds the real profile).
export const profileIsBlank = (p) => !p.setup && !p.halal && !p.vegetarian && !p.allergens.length && !p.name && !p.lang && !p.style && !p.home;

// What /api/chat receives: safety needs, language and (only when switched on) the style. NEVER the nickname.
export function chatProfile(p) {
  return { halal: p.halal, vegetarian: p.vegetarian, allergens: p.allergens, lang: p.lang || undefined, style: p.use_style ? p.style : null, use_style: p.use_style };
}
