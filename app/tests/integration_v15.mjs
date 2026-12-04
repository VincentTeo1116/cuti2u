// Never stop at "nothing found" (4 Dec 2026): an empty search is widened one non-safety step at a time (price, kind of place, car-free,
// near me, then a neighbouring state) and the reply says so; halal, allergens and vegetarian are never loosened, and when they are what
// leaves nothing, the reply names them. No AI cost: x-fault "all" makes the rules read the question and the template write the answer.
// Needs `wrangler dev` running with APP_ENV=test. Run: npm run test:integration:v15
const BASE = process.env.BASE || "http://127.0.0.1:8787";
let n = 0, failed = 0, seq = 0;
const ok = (c, name, extra = "") => { n++; if (!c) { failed++; console.log("  FAIL", name, extra); } else console.log("  ok  ", name); };
async function chat(body) {
  const res = await fetch(BASE + "/api/chat", { method: "POST", headers: { "content-type": "application/json", "x-test-ip": "10.23.0." + (++seq), "x-fault": "all" }, body: JSON.stringify({ history: [], profile: {}, mode: "auto", ...body }) });
  const events = (await res.text()).split("\n\n").filter(Boolean).map((b) => { let d = {}; try { d = JSON.parse(b.split("\n").find((l) => l.startsWith("data:")).slice(5)); } catch { /* */ } return { ev: /^event: (\w+)/.exec(b)?.[1], d }; });
  const search = events.filter((e) => e.ev === "trace" && e.d.step === "search" && e.d.status === "done").at(-1)?.d;
  return { meta: events.find((e) => e.ev === "meta")?.d, answer: events.filter((e) => e.ev === "delta").map((e) => e.d.text).join(""), search };
}
const items = (r) => r.meta?.cards?.items || [];

console.log("== nothing in the state: a neighbouring state, said first ==");
{
  const r = await chat({ message: "makan murah di Perlis", profile: { vegetarian: true } });
  ok(items(r).length > 0 && items(r).every((x) => x.region === "KDH"), "vegetarian food in Perlis: places from nearby Kedah", JSON.stringify(items(r).map((x) => x.region)));
  ok(r.answer.startsWith("Tiada padanan tepat, jadi saya cari di Kedah yang berdekatan."), "the reply starts by saying it searched nearby Kedah (in Malay)", r.answer.slice(0, 100));
  ok(!/tidak jumpa padanan/i.test(r.answer), "no dead-end 'no match' reply");
  ok((r.search?.filters || []).some((f) => /widened: nearby state KDH/.test(f)), "the search trace shows what was widened", JSON.stringify(r.search?.filters));
  ok(items(r).every((x) => x.vegetarian_options), "the vegetarian filter still applies in Kedah");
  const en = await chat({ message: "vegetarian food in Perlis", profile: { vegetarian: true } });
  ok(en.answer.startsWith("Nothing matched exactly, so I searched in nearby Kedah."), "English sentence", en.answer.slice(0, 80));
}

console.log("== safety filters are never loosened ==");
{
  const all = ["peanut", "shellfish", "egg", "dairy", "gluten", "soy", "fish"];
  const r = await chat({ message: "food in Perlis", profile: { allergens: all } });
  ok(items(r).length === 0, "nothing safe: no places shown, even in nearby states");
  ok(/safe for your needs \(no peanut, no shellfish, no egg, no dairy, no gluten, no soy, no fish\)/.test(r.answer) && /never loosen/.test(r.answer), "the reply names the safety filters and says they are never loosened", r.answer.slice(0, 160));
  const ms = await chat({ message: "makan di Perlis", profile: { halal: true, vegetarian: true, allergens: all } });
  ok(/selamat untuk keperluan anda \(halal, vegetarian, tiada kacang tanah/.test(ms.answer), "in Malay, with Malay allergen names", ms.answer.slice(0, 160));
}

console.log("== questions that already find places are unchanged ==");
{
  const r = await chat({ message: "vegetarian food in Kedah", profile: { vegetarian: true } });
  ok(items(r).length > 0 && !/Nothing matched exactly/.test(r.answer) && !(r.search?.filters || []).some((f) => /widened/.test(f)), "no widening when places were found");
  const t = await chat({ message: "2 days in Putrajaya" });
  ok((r.meta?.query?.relaxed || []).length === 0 && (t.meta?.cards?.days || []).length > 0, "a normal trip is unchanged");
}

console.log(`\n${n - failed}/${n} passed`);
process.exit(failed ? 1 : 0);
