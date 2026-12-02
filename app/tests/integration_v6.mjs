// Integration tests for the multi-state trip planner (R36). Needs `wrangler dev` running with APP_ENV=test.   Run: npm run test:integration:v6
// Asserts structure, ordering, safety and honesty only, never answer wording (the AI may be flaky).
const BASE = process.env.BASE || "http://127.0.0.1:8787";
let n = 0, failed = 0;
const ok = (c, name, extra = "") => { n++; if (!c) { failed++; console.log("  FAIL", name, extra); } else console.log("  ok  ", name); };
let seq = 0;
const ip = () => "10.12." + Math.floor(++seq / 250) + "." + (seq % 250);
const addDays = (s, k) => new Date(Date.parse(s + "T00:00:00Z") + k * 86400000).toISOString().slice(0, 10);
const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);

async function raw(body, extraHeaders = {}) {
  const res = await fetch(BASE + "/api/chat", { method: "POST", headers: { "content-type": "application/json", "x-test-ip": ip(), ...extraHeaders }, body: JSON.stringify(body) });
  return res;
}
async function chat(body) {
  let res, text;
  for (let attempt = 0; attempt < 2; attempt++) { // one retry: the local dev server sometimes drops a stream
    try { res = await raw(body); text = await res.text(); break; } catch (e) { if (attempt) throw e; }
  }
  if (res.status !== 200) { let j = null; try { j = JSON.parse(text); } catch { /* */ } return { status: res.status, json: j, events: [] }; }
  const events = text.split("\n\n").filter(Boolean).map((b) => {
    const ev = /^event: (\w+)/.exec(b)?.[1];
    let d = {}; try { d = JSON.parse(b.split("\n").find((l) => l.startsWith("data:")).slice(5)); } catch { /* ignore */ }
    return { ev, d };
  });
  const answer = events.filter((e) => e.ev === "delta").map((e) => e.d.text).join("");
  return { status: res.status, events, answer, meta: events.find((e) => e.ev === "meta")?.d, trace: (step) => events.find((e) => e.ev === "trace" && e.d.step === step && e.d.status === "done")?.d };
}
const MSG = "Plan a trip.";
const planChat = (plan, profile = {}) => chat({ message: MSG, plan, profile, mode: "trip" });

console.log("== coverage ==");
{
  const r = await fetch(BASE + "/api/coverage", { headers: { "x-test-ip": ip() } });
  const j = await r.json();
  ok(r.status === 200 && j.regions && typeof j.regions.PNG?.attractions === "number" && typeof j.regions.PNG?.restaurants === "number", "coverage lists counts per state", JSON.stringify(j).slice(0, 120));
  ok(/max-age=3600/.test(r.headers.get("cache-control") || ""), "coverage is cacheable");
  ok((await fetch(BASE + "/api/coverage", { method: "POST", headers: { "x-test-ip": ip() } })).status === 405, "coverage is GET only");
}

console.log("== invalid plans are refused with the full list of problems ==");
{
  const r = await chat({ message: MSG, plan: { states: [], from: "", start: "2020-01-01", budget: -4 } });
  const codes = (r.json?.errors || []).map((e) => `${e.field}:${e.code}`).sort();
  ok(r.status === 422 && r.json.code === "invalid_plan", "422 invalid_plan", JSON.stringify(r.json));
  ok(JSON.stringify(codes) === JSON.stringify(["budget:budget_low", "from:from_required", "start:start_past", "states:states_required"]), "every problem is listed with a stable code", codes.join(","));
  ok((await chat({ message: MSG, plan: { states: ["XXX"], from: "pen" } })).json?.errors?.[0]?.code === "states_invalid", "unknown state refused");
  ok((await chat({ message: MSG, plan: { states: ["PNG"], from: "pen", days: 99 } })).json?.errors?.[0]?.code === "days_invalid", "99 days refused");
  ok((await chat({ message: MSG, plan: "PNG" })).status === 422, "a plan that is not an object is refused");
  ok((await chat({ message: MSG, plan: { states: ["PNG", "KDH", "PRK"], from: "pen", days: 2 } })).json?.errors?.[0]?.code === "days_lt_states", "fewer days than states refused");
  ok((await chat({ message: MSG, plan: { states: ["PNG"], from: "pen", start: addDays(today, -1) } })).json?.errors?.[0]?.code === "start_past", "a start date in the past (Malaysia time) is refused");
  ok((await chat({ message: "", plan: { states: ["PNG"], from: "pen" } })).status === 422, "the message is still required");
  ok((await chat({ message: MSG, plan: null, mode: "auto" })).status === 200, "plan: null means a normal chat");
}

console.log("== one state ==");
{
  const r = await planChat({ states: ["PNG"], from: "pen", days: 3 });
  ok(r.status === 200 && r.events.at(-1).ev === "done", "stream completes");
  const days = r.meta?.cards?.days || [];
  ok(days.length >= 1 && days.length <= 3 && days.every((d, i) => d.day === i + 1 && d.region === "PNG"), "days are numbered from 1 and tagged with the state", JSON.stringify(days.map((d) => [d.day, d.region])));
  ok(r.meta.cards.plan.order.length === 1 && r.meta.cards.plan.order[0].region === "PNG" && r.meta.cards.plan.from.id === "pen", "plan summary names the order and the gateways");
  ok(r.trace("understand")?.method === "form", "no AI call was needed to understand the form", JSON.stringify(r.trace("understand")?.method));
  ok(r.answer.length > 20, "an answer is produced (AI or template)");
}

console.log("== several states: order, days, dates ==");
{
  const start = addDays(today, 10);
  const r = await planChat({ states: ["PNG", "SGR", "PRK"], from: "kul-t1", to: "pen", start, end: addDays(start, 5) });
  const p = r.meta?.cards?.plan;
  ok(r.status === 200 && p, "plan accepted", JSON.stringify(r.json));
  ok(JSON.stringify(p.order.map((o) => o.region)) === JSON.stringify(["SGR", "PRK", "PNG"]), "visits Selangor, then Perak, then Penang (arrive KLIA, leave Penang)", JSON.stringify(p.order.map((o) => o.region)));
  ok(p.order.reduce((s, o) => s + o.days, 0) === 6 && p.days === 6, "days are split across the states and add up");
  const days = r.meta.cards.days;
  const regionsInOrder = days.map((d) => d.region).filter((x, i, a) => i === 0 || x !== a[i - 1]);
  ok(JSON.stringify(regionsInOrder) === JSON.stringify(["SGR", "PRK", "PNG"]), "the cards follow that order, each state in one block", JSON.stringify(regionsInOrder));
  ok(days.every((d, i) => d.day === i + 1 && d.date === addDays(start, i)), "days are numbered across the whole trip and carry their dates");
  ok(p.flights === 0 && p.hops.length === 0, "no flight needed inside the peninsula");
  const ids = days.flatMap((d) => d.stops.map((s) => s.id));
  ok(new Set(ids).size === ids.length, "no sight appears twice");
}

console.log("== Borneo needs a flight, said honestly ==");
{
  const r = await planChat({ states: ["SGR", "SBH"], from: "kul-t1", to: "bki", days: 4 });
  const p = r.meta?.cards?.plan;
  ok(r.status === 200 && p?.flights === 1 && p.hops[0]?.flight === true, "one sea crossing is flagged", JSON.stringify(p?.hops));
  ok(JSON.stringify(p.order.map((o) => o.region)) === JSON.stringify(["SGR", "SBH"]), "the peninsular state comes first");
}

console.log("== every state is plannable ==");
{
  const cov = (await (await fetch(BASE + "/api/coverage", { headers: { "x-test-ip": ip() } })).json()).regions;
  ok(Object.keys(cov).length === 16 && Object.values(cov).every((c) => c.attractions >= 1 && c.restaurants >= 1), "all 16 states have sights and restaurants (the planner relies on it)", JSON.stringify(cov));
  const r = await planChat({ states: ["TRG", "LBN", "PJY", "PLS"], from: "tgg", to: "lbu", days: 8 });
  const p = r.meta?.cards?.plan;
  ok(r.status === 200 && p?.order.length === 4 && p.order.every((o) => o.stops > 0 && !o.no_attractions), "the four smallest states each get stops", JSON.stringify(p?.order.map((o) => [o.region, o.stops])));
  ok(p.flights >= 1, "Labuan with Terengganu needs a flight");
}

console.log("== safety filters still apply ==");
{
  const r = await planChat({ states: ["PNG", "KUL"], from: "pen", to: "kul-t1", days: 4 }, { halal: true, vegetarian: false, allergens: ["peanut"] });
  const meals = (r.meta?.cards?.days || []).flatMap((d) => d.meals);
  ok(meals.length > 0, "meals were found");
  ok(meals.every((m) => m.halal_status !== "non_halal"), "no non-halal meal for a halal traveller", meals.filter((m) => m.halal_status === "non_halal").map((m) => m.name).join(","));
  ok(meals.every((m) => !(m.allergens_present || []).includes("peanut")), "no peanut-containing meal for a peanut allergy");
  ok(r.trace("understand")?.result?.halal_required === true, "the profile's halal need reaches the plan");
}

console.log("== budget ==");
{
  const lo = await planChat({ states: ["KUL"], from: "kul-t1", days: 2, budget: 30 });
  ok(lo.meta?.cards?.plan?.budget?.status === "over" && lo.meta.cards.plan.budget.covers.includes("NOT hotels"), "a tiny budget is flagged over, with what it covers");
  const hi = await planChat({ states: ["KUL"], from: "kul-t1", days: 2, budget: 5000 });
  const b = hi.meta?.cards?.plan?.budget;
  ok(b?.status === "within" && b.est_max >= b.est_min && b.est_min >= 0, "a generous budget is within", JSON.stringify(b));
  const none = await planChat({ states: ["KUL"], from: "kul-t1", days: 2 });
  ok(none.meta?.cards?.plan?.budget === null, "no budget given means no budget verdict");
}

console.log("== long single-state trip ==");
{
  const r = await planChat({ states: ["PNG"], from: "pen", days: 10 });
  const p = r.meta?.cards?.plan;
  ok(r.status === 200 && p.days === 10 && p.days_planned <= 10 && p.days_planned >= 1, "10 days requested; planned days never exceed that", `${p?.days_planned}`);
  ok(r.meta.cards.days.every((d) => d.stops.length + d.meals.length > 0), "no empty day is shown");
}

console.log("== room for abuse ==");
{
  const big = await raw({ message: MSG, plan: { states: ["PNG"], from: "pen", pad: "x".repeat(30000) } });
  ok(big.status === 413, "an oversized request is refused (413)");
  const proto = await chat({ message: MSG, plan: { states: ["PNG"], from: "pen", __proto__: { admin: true }, constructor: "x" } });
  ok(proto.status === 200 && !JSON.stringify(proto.meta || {}).includes("admin"), "extra and prototype keys are ignored");
}

console.log(`\n${n - failed}/${n} passed`);
process.exit(failed ? 1 : 0);
