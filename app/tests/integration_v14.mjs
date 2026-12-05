// Car-free trips (4 Dec 2026): "tak nak bawa kereta" / "no car" / "不开车" plans around public transport, never ends in "no match",
// and each stop says how to get there from our transit data. No AI cost: x-fault "all" makes the rules read the question.
// Needs `wrangler dev` running with APP_ENV=test. Run: npm run test:integration:v14
const BASE = process.env.BASE || "http://127.0.0.1:8787";
let n = 0, failed = 0, seq = 0;
const ok = (c, name, extra = "") => { n++; if (!c) { failed++; console.log("  FAIL", name, extra); } else console.log("  ok  ", name); };
async function chat(body) {
  const res = await fetch(BASE + "/api/chat", { method: "POST", headers: { "content-type": "application/json", "x-test-ip": "10.19.0." + (++seq), "x-fault": "all" }, body: JSON.stringify({ history: [], profile: {}, mode: "auto", ...body }) });
  const events = (await res.text()).split("\n\n").filter(Boolean).map((b) => { let d = {}; try { d = JSON.parse(b.split("\n").find((l) => l.startsWith("data:")).slice(5)); } catch { /* */ } return { ev: /^event: (\w+)/.exec(b)?.[1], d }; });
  const trace = (step) => events.find((e) => e.ev === "trace" && e.d.step === step && e.d.status === "done")?.d;
  return { meta: events.find((e) => e.ev === "meta")?.d, answer: events.filter((e) => e.ev === "delta").map((e) => e.d.text).join(""), trace };
}
const stops = (r) => (r.meta?.cards?.days || []).flatMap((d) => d.stops);
const NO_MATCH = /tidak jumpa padanan|couldn't find a match|no match/i;

console.log("== the reported question ==");
{
  const r = await chat({ message: "esok saya nak pergi kelantan tapi saya tak nak bawa kereta bolehkah you buat satu trip plan bagi I?" });
  const s = stops(r);
  ok(r.meta?.query?.car_free === true && r.meta.query.region === "KTN" && r.meta.query.intent === "trip", "understood: Kelantan trip, no car", JSON.stringify(r.meta?.query));
  ok(r.trace("understand")?.result?.car_free === true, "the pipeline view shows car_free");
  ok(s.length > 0 && !NO_MATCH.test(r.answer), "a plan, not a no-match reply", r.answer.slice(0, 120));
  ok(s.every((x) => /Kota Bharu/.test(x.city)), "a 1-day car-free plan stays around Kota Bharu (no Gua Musang, Dabong)", JSON.stringify(s.map((x) => x.city)));
  ok(s.every((x) => x.access && ["walk", "short_ride", "grab"].includes(x.access.kind)), "every stop says how to get there");
  ok(s.some((x) => x.access.kind === "walk" && x.access.stop && x.access.m <= 1500), "walkable stops name the bus stop and the distance");
  ok((r.trace("search")?.filters || []).some((f) => /car-free/.test(f)), "the search trace shows the car-free filters", JSON.stringify(r.trace("search")?.filters));
  ok(/^\d{4}-\d{2}-\d{2}$/.test(r.meta.cards.days[0].date || ""), "\"esok\" dates the plan", r.meta.cards.days[0].date);
}

console.log("== English and Chinese ==");
{
  const en = await chat({ message: "2 days in Penang without a car" });
  ok(en.meta?.query?.car_free === true && stops(en).length > 0 && stops(en).every((x) => x.access), "English: Penang without a car");
  const zh = await chat({ message: "我不开车，想去马六甲玩一天" });
  ok(zh.meta?.query?.car_free === true && stops(zh).length > 0 && stops(zh).every((x) => x.access && x.access.kind !== "grab"), "Chinese: Melaka, all stops near a stop", JSON.stringify(stops(zh).map((x) => x.access)));
}

console.log("== Johor: had no stop data, now has map-checked OpenStreetMap stops ==");
{
  // the "no transport data" path itself is covered by unit_v22
  const r = await chat({ message: "2 days in Johor Bahru, I don't drive" });
  ok(r.meta?.query?.car_free === true && !r.meta.query.car_free_no_data, "Johor: no longer flagged as no transport data");
  ok(stops(r).length > 0 && stops(r).some((x) => x.access?.kind === "walk" && x.access.stop), "planned with real stops a guest can walk to", JSON.stringify(stops(r).map((x) => x.access)).slice(0, 200));
}

console.log("== without 'no car' nothing changes ==");
{
  const r = await chat({ message: "2 days in Kelantan" });
  ok(r.meta?.query?.car_free === false && stops(r).length > 0 && stops(r).every((x) => !x.access), "a normal trip has no car-free lines");
  const c = await chat({ message: "saya naik kereta ke Kelantan 2 hari" });
  ok(c.meta?.query?.car_free === false, "\"naik kereta\" (by car) is not car-free");
}

console.log(`\n${n - failed}/${n} passed`);
process.exit(failed ? 1 : 0);
