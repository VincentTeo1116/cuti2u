// Integration tests for the 3 Dec 2026 data round: OpenStreetMap restaurants (allergens not checked, so hidden from allergy filters),
// new attractions, the retired KL copy of Batu Caves, and a question naming one of our places without a state.
// Needs `wrangler dev` running with APP_ENV=test and the local database loaded from seed/reload/. AI is faulted, so answers are templates.
// Run: npm run test:integration:v10
const BASE = process.env.BASE || "http://127.0.0.1:8787";
let n = 0, failed = 0;
const ok = (c, name, extra = "") => { n++; if (!c) { failed++; console.log("  FAIL", name, extra); } else console.log("  ok  ", name); };
let seq = 0;
const ip = () => "10.16." + Math.floor(++seq / 250) + "." + (seq % 250);
const FAULT = { "x-fault": "all" };

async function chat(message, profile = {}) {
  const res = await fetch(BASE + "/api/chat", { method: "POST", headers: { "content-type": "application/json", "x-test-ip": ip(), ...FAULT },
    body: JSON.stringify({ message, profile: { halal: false, vegetarian: false, allergens: [], lang: "en", ...profile } }) });
  const text = await res.text();
  const events = text.split("\n\n").filter(Boolean).map((b) => { const ev = /^event: (\w+)/.exec(b)?.[1]; let d = {}; try { d = JSON.parse(b.split("\n").find((l) => l.startsWith("data:")).slice(5)); } catch { /* */ } return { ev, d }; });
  const meta = events.find((e) => e.ev === "meta")?.d || {};
  const items = [...(meta.cards?.items || []), ...(meta.cards?.days || []).flatMap((d) => [...(d.stops || []), ...(d.meals || [])])];
  return { status: res.status, meta, items, answer: events.filter((e) => e.ev === "delta").map((e) => e.d.text).join("") };
}

console.log("== OpenStreetMap restaurants ==");
{
  const r = await chat("where to eat in Kuala Tahan Taman Negara");
  const near = r.items.filter((i) => i.type === "restaurant" && i.city === "Kuala Tahan");
  ok(near.length >= 3, "Kuala Tahan now has restaurants", r.items.map((i) => i.name).join("; "));
  ok(near.every((i) => i.allergens_unknown === true && Array.isArray(i.allergens_present) && i.allergens_present.length === 0), "they are marked allergens-unknown, with no 'unknown' shown as an allergen");
  const a = await chat("where to eat in Kuala Tahan Taman Negara", { allergens: ["peanut"] });
  ok(a.items.filter((i) => i.type === "restaurant").every((i) => !i.allergens_unknown), "with an allergy filter, no allergens-unknown restaurant is offered", a.items.map((i) => i.name).join("; "));
  const h = await chat("halal food in Genting Highlands", { halal: true });
  const hr = h.items.filter((i) => i.type === "restaurant");
  ok(hr.length > 0 && hr.every((i) => i.halal_status !== "non_halal"), "halal filter: no non-halal OSM restaurant", hr.map((i) => i.name + ":" + i.halal_status).join("; "));
  ok(hr.some((i) => i.name.startsWith("Jom Makan")), "halal Genting includes the Jom Makan food court");
  const v = await chat("vegetarian food in Ipoh", { vegetarian: true });
  ok(v.items.filter((i) => i.type === "restaurant").length >= 4 && v.items.filter((i) => i.type === "restaurant").every((i) => i.vegetarian_options), "vegetarian Ipoh has the new vegetarian restaurants");
}

console.log("== New attractions and the retired duplicate ==");
{
  const z = await chat("Zoo Negara in Selangor");
  ok(z.items.some((i) => i.id === "att-sgr-011"), "Zoo Negara is in the data");
  for (const x of ["Pulau Payar Marine Park", "Underwater World Langkawi", "Tanjung Rhu Beach", "Kuala Gandah Elephant Conservation Centre", "Gua Tempurung"]) {
    const k = await chat(x); // named without a state: found through the place name
    ok(k.items.some((i) => i.name === x), "new sight found by name: " + x, k.items.map((i) => i.name).join("; "));
  }
  const kl = await chat("Batu Caves and temples in Kuala Lumpur");
  ok(!kl.items.some((i) => i.id === "att-kul-005"), "the KL copy of Batu Caves is gone");
}

console.log("== A named place without a state ==");
{
  const z = await chat("Tell me about Zoo Negara");
  ok(z.meta.query?.region === "SGR" && z.items.some((i) => i.id === "att-sgr-011"), "Zoo Negara -> Selangor, instead of asking which state", JSON.stringify(z.meta.query?.region));
  const c = await chat("国家动物园 开放时间", { lang: "zh" });
  ok(c.meta.query?.region === "SGR", "Chinese name without the 马来西亚 prefix works");
  const g = await chat("Is Gua Tempurung good for kids");
  ok(g.meta.query?.region === "PRK", "a place-only question is not treated as off-topic");
  const p = await chat("Pulau Besar day trip");
  ok(!p.meta.query?.region, "a name in two states (Pulau Besar: Melaka and Johor) still asks", JSON.stringify(p.meta.query?.region));
  const hi = await chat("hello how are you");
  ok(!hi.meta.query?.region && hi.items.length === 0, "small talk stays small talk");
}

console.log(`\n${n - failed}/${n} passed`);
process.exit(failed ? 1 : 0);
