// When a question names one of our places but no state ("Tell me about Zoo Negara"), find the state from the place name instead of
// asking "which state?". Pure (rows are passed in), so it is unit-tested. Only a match that points to ONE state is used: a name that
// exists in two states (Pulau Besar is in Melaka and in Johor) or a generic word ("beach", "night market") never decides the state.

const GENERIC = new Set(["beach", "market", "museum", "mosque", "temple", "waterfront", "night market", "food court", "chinatown", "little india",
  "hawker centre", "jetty", "lake gardens", "botanical garden", "botanic gardens", "state museum", "state mosque", "railway station", "fireflies",
  "zoo", "aquarium", "cave", "caves", "waterfall", "hot spring", "national park", "theme park", "tea centre", "food stalls", "seafood",
  "art gallery", "old building", "bangunan lama", "red square", "royal museum", "muzium diraja", "kampung cina", "jalan india", "maritime museum",
  "floating mosque", "reptile farm", "reptile sanctuary", "national museum", "blue mosque"]);

export const normName = (s) => String(s || "").toLowerCase().normalize("NFKC").replace(/['’`]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// "Zoo Negara (National Zoo)" -> ["zoo negara national zoo", "zoo negara", "national zoo"]; "Langkawi SkyCab and Sky Bridge" -> also "langkawi skycab"
export function aliases(name) {
  const out = new Set();
  const s = String(name || "");
  out.add(normName(s));
  const outer = normName(s.replace(/\(.*?\)/g, " "));
  if (outer) out.add(outer);
  for (const m of s.matchAll(/\(([^)]+)\)/g)) out.add(normName(m[1]));
  if (/^马来西亚./.test(s)) out.add(normName(s.slice(4))); // "马来西亚国家动物园" is also asked as "国家动物园"
  for (const part of s.replace(/\(.*?\)/g, " ").split(/\s(?:and|&)\s|,|\//)) out.add(normName(part));
  return [...out].filter((a) => {
    if (GENERIC.has(a)) return false;
    return /[一-鿿]/.test(a) ? a.length >= 3 : a.length >= 6 && a.includes(" ") || a.length >= 8;
  });
}

// rows: [{ region, names: [en, ms, zh] }] -> the single state the message names, or null
export function regionFromNames(message, rows) {
  const msg = " " + normName(message) + " ";
  const found = new Map(); // region -> { alias: longest alias matched, ids: places matched }
  for (const r of rows || []) {
    for (const n of r.names || []) {
      for (const a of aliases(n)) {
        const hit = /[一-鿿]/.test(a) ? msg.includes(a) : msg.includes(" " + a + " ");
        if (!hit) continue;
        const f = found.get(r.region) || { alias: "", ids: new Set() };
        if (a.length > f.alias.length) f.alias = a;
        if (r.id) f.ids.add(r.id);
        found.set(r.region, f);
      }
    }
  }
  if (found.size !== 1) return null;
  const [[region, f]] = [...found];
  return { region, alias: f.alias, ids: [...f.ids] };
}

// The places the question names inside one state (for "Zoo Negara in Selangor": the zoo goes first in the answer).
export function namedIn(message, rows, region) {
  const hit = regionFromNames(message, (rows || []).filter((r) => r.region === region));
  return hit ? hit.ids : [];
}
