// Never stop at "nothing found" (approved 4 Dec 2026): when a search comes back empty, retry once per step with a looser search and say
// what was loosened. Safety filters (halal, allergens, vegetarian) are NEVER loosened: if they are what leaves nothing, the reply says
// so plainly instead of a generic "no match". (Halal already has its own honest fallback inside findFood: unverified places, marked.)

// states that share a land border (or a short ferry, for Labuan), nearest first; used only for the last step
export const NEIGHBOURS = {
  KTN: ["TRG", "PHG", "PRK"], TRG: ["KTN", "PHG"], PHG: ["TRG", "NSN", "SGR", "JHR", "PRK", "KTN"],
  KUL: ["SGR", "PJY"], PJY: ["SGR", "KUL"], SGR: ["KUL", "PJY", "NSN", "PRK", "PHG"], NSN: ["MLK", "SGR", "JHR", "PHG"],
  MLK: ["NSN", "JHR"], JHR: ["MLK", "NSN", "PHG"], PRK: ["PNG", "KDH", "SGR", "PHG", "KTN"], PNG: ["KDH", "PRK"],
  KDH: ["PNG", "PLS", "PRK"], PLS: ["KDH"], SBH: ["LBN", "SWK"], SWK: ["SBH"], LBN: ["SBH"],
};

// Each step loosens one thing (cumulatively). `applies` says whether the step changes anything for this question.
const STEPS = [
  { what: "price", applies: (q) => !!q.max_price_tier, change: (q) => ({ ...q, max_price_tier: null }) },
  { what: "categories", applies: (q) => q.intent === "trip" && q.categories?.length > 0, change: (q) => ({ ...q, categories: [] }) },
  { what: "car_free", applies: (q) => q.intent === "trip" && !!q.car_free, change: (q) => ({ ...q, car_free: false }) },
  { what: "near_me", applies: (q) => q.intent === "food" && !!q.near_me && !!q.region, change: (q) => ({ ...q, near_me: false, located: false }) },
];

const count = (q, data) => (q.intent === "trip" ? (data.days || []).reduce((s, d) => s + d.stops.length, 0) : (data.items || []).length);

// search(q) runs the normal search for a (changed) question. Returns { q, data, relaxed: [...] }; data is still empty if nothing helped.
export async function relaxSearch(q, search, { maxNeighbours = 2 } = {}) {
  let cur = q, relaxed = [];
  for (const s of STEPS) {
    if (!s.applies(cur)) continue;
    relaxed = [...relaxed, { what: s.what }];
    cur = { ...s.change(cur), relaxed };
    const data = await search(cur);
    if (count(cur, data)) return { q: cur, data, relaxed };
  }
  for (const code of (NEIGHBOURS[q.region] || []).slice(0, maxNeighbours)) {
    const all = [...relaxed, { what: "region", from: q.region, to: code }];
    const next = { ...cur, region: code, near_me: false, located: false, pin_ids: [], relaxed: all };
    const data = await search(next);
    if (count(next, data)) return { q: next, data, relaxed: all };
  }
  return { q, data: null, relaxed: [] };
}

// the safety filters that are on (these are never loosened), in the reply language, for an honest reply
const SAFE_WORDS = { en: { halal: "halal", vegetarian: "vegetarian", no: "no {a}" }, ms: { halal: "halal", vegetarian: "vegetarian", no: "tiada {a}" }, zh: { halal: "清真", vegetarian: "素食", no: "不含{a}" } };
export function safetyOn(q, names = (a) => a) {
  const w = SAFE_WORDS[q.language] || SAFE_WORDS.en;
  return [q.halal_required && w.halal, q.vegetarian && w.vegetarian, ...(q.avoid_allergens || []).map((a) => w.no.replace("{a}", names(a)))].filter(Boolean);
}
// "Nothing matched exactly, so I searched without the price limit and in nearby Perak."
export function widenedLine(relaxed, t, stateName = (c) => c) {
  if (!relaxed?.length) return "";
  const parts = relaxed.map((r) => (r.what === "region" ? t.widened.region.replace("{state}", stateName(r.to)) : t.widened[r.what])).filter(Boolean);
  const and = t.widened.and || ", ";
  return t.widened_line.replace("{how}", parts.join(and));
}
