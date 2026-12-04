// Location sharing (4 Dec 2026): a food question that names no place, sent while location sharing is on, is answered for where the
// user is, never with "Which state or city?". No AI cost: x-fault "all" makes the rules read the question.
// Needs `wrangler dev` running with APP_ENV=test. Run: npm run test:integration:v12
const BASE = process.env.BASE || "http://127.0.0.1:8787";
let n = 0, failed = 0, seq = 0;
const ok = (c, name, extra = "") => { n++; if (!c) { failed++; console.log("  FAIL", name, extra); } else console.log("  ok  ", name); };
async function chat(body) {
  const res = await fetch(BASE + "/api/chat", { method: "POST", headers: { "content-type": "application/json", "x-test-ip": "10.18.0." + (++seq), "x-fault": "all" }, body: JSON.stringify({ history: [], profile: {}, mode: "auto", session: "sess-loc-" + seq, ...body }) });
  const events = (await res.text()).split("\n\n").filter(Boolean).map((b) => { let d = {}; try { d = JSON.parse(b.split("\n").find((l) => l.startsWith("data:")).slice(5)); } catch { /* */ } return { ev: /^event: (\w+)/.exec(b)?.[1], d }; });
  return { meta: events.find((e) => e.ev === "meta")?.d, answer: events.filter((e) => e.ev === "delta").map((e) => e.d.text).join(""), steps: events.filter((e) => e.ev === "step").map((e) => e.d) };
}
const ASK = /Which state or city/;
const Q = "I wanna eat right now, please give me food recommendations";

console.log("== food with no place named ==");
{
  const kl = await chat({ message: Q, location: { lat: 3.1478, lng: 101.6953 } });
  ok(kl.meta?.query?.near_me === true && !ASK.test(kl.answer), "location on: searched near the user instead of asking for a state", kl.answer.slice(0, 120));
  ok(kl.meta?.cards?.items?.length > 0 && kl.meta.cards.items.every((r) => r.region === "KUL" || r.region === "SGR"), "the places are the ones around Kuala Lumpur", JSON.stringify(kl.meta?.cards?.items?.map((r) => r.region)));
  const none = await chat({ message: Q });
  ok(ASK.test(none.answer), "location off: still asks which state or city");
  const far = await chat({ message: Q, location: { lat: 4.9, lng: 116.9 } });
  ok(/within 50 km/.test(far.answer) && ASK.test(far.answer), "nothing listed within 50 km: says so and asks for a city", far.answer.slice(0, 160));
  const named = await chat({ message: "food recommendations in Penang", location: { lat: 3.1478, lng: 101.6953 } });
  ok(named.meta?.query?.region === "PNG" && named.meta.cards.items.every((r) => r.region === "PNG"), "a named state still wins over the shared location");
}

console.log(`\n${n - failed}/${n} passed`);
process.exit(failed ? 1 : 0);
