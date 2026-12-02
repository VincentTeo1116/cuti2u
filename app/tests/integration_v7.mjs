// Integration tests for the My trips views backend: place "kind" in trip entries, swap a stop (alternatives + replace_with).
// Needs `wrangler dev` running with APP_ENV=test.   Run: npm run test:integration:v7
const BASE = process.env.BASE || "http://127.0.0.1:8787";
let n = 0, failed = 0;
const ok = (c, name, extra = "") => { n++; if (!c) { failed++; console.log("  FAIL", name, extra); } else console.log("  ok  ", name); };
let seq = 0;
const ip = () => "10.13." + Math.floor(++seq / 250) + "." + (seq % 250);

class Client {
  constructor(sub) { this.sub = sub; this.cookie = ""; }
  async call(method, path, body, { csrf = true } = {}) {
    const h = { "x-test-ip": ip() };
    if (this.cookie) h.cookie = this.cookie;
    if (body !== undefined) h["content-type"] = "application/json";
    if (csrf && method !== "GET") h["x-requested-with"] = "cuti2u";
    const res = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    const sc = res.headers.get("set-cookie");
    if (sc) this.cookie = sc.split(";")[0];
    let json = null; try { json = await res.clone().json(); } catch { /* not json */ }
    return { status: res.status, json };
  }
  login() { return this.call("POST", "/api/auth/test-login", { sub: this.sub, name: "Tester " + this.sub }); }
}
const run = Date.now().toString(36);
const A = new Client("v7a-" + run), B = new Client("v7b-" + run), anon = new Client("x");
await A.login(); await B.login();

const trip = (await A.call("POST", "/api/trips", { name: "Melaka views" })).json.trip;
const add = async (type, place_id) => (await A.call("POST", `/api/trips/${trip.id}/places`, { type, place_id })).json?.entry_id;
const eAtt = await add("attraction", "att-mlk-001");
const eRes = await add("restaurant", "res-mlk-001");
const eRes2 = await add("restaurant", "res-mlk-011");
const get = async () => (await A.call("GET", `/api/trips/${trip.id}`)).json;

console.log("== place kind ==");
{
  const g = await get();
  const att = g.places.find((p) => p.id === eAtt).place, res = g.places.find((p) => p.id === eRes).place;
  ok(Array.isArray(att.kind) && att.kind.includes("heritage"), "a sight carries its category", JSON.stringify(att.kind));
  ok(Array.isArray(res.kind) && res.kind.includes("chinese") && res.kind.includes("malay"), "a restaurant carries its cuisines", JSON.stringify(res.kind));
  ok(res.kind.length <= 3 && res.kind.every((k) => k && !k.includes("|")), "kinds are clean words, at most three");
}

console.log("== alternatives ==");
{
  const r = await A.call("GET", `/api/trips/${trip.id}/places/${eRes}/alternatives`);
  const alts = r.json?.alternatives || [];
  ok(r.status === 200 && alts.length > 0 && alts.length <= 5, "up to 5 alternatives", String(alts.length));
  ok(alts.every((a) => a.type === "restaurant" && a.id.startsWith("res-mlk-")), "same type and same state");
  ok(!alts.some((a) => ["res-mlk-001", "res-mlk-011"].includes(a.id)), "never offers a place already in the trip");
  ok(alts[0]?.kind?.some((k) => ["chinese", "malay"].includes(k)), "the most similar kind comes first", JSON.stringify(alts[0]?.kind));
  ok(alts.every((a) => a.name && a.city !== undefined), "each alternative has a name and city");
  const ra = await A.call("GET", `/api/trips/${trip.id}/places/${eAtt}/alternatives`);
  ok(ra.json.alternatives.every((a) => a.type === "attraction" && a.id.startsWith("att-mlk-")) && ra.json.alternatives.length > 0, "a sight is only swapped for sights");

  await A.call("PUT", "/api/me/profile", { halal: true, vegetarian: false, allergens: [] });
  const h = (await A.call("GET", `/api/trips/${trip.id}/places/${eRes}/alternatives`)).json.alternatives;
  ok(h.every((a) => ["jakim_certified", "muslim_owned"].includes(a.halal_status)), "halal profile: only verified-halal alternatives", JSON.stringify(h.map((a) => a.halal_status)));
  await A.call("PUT", "/api/me/profile", { halal: false, vegetarian: false, allergens: [] });
}

console.log("== alternatives: access and errors ==");
{
  ok((await anon.call("GET", `/api/trips/${trip.id}/places/${eRes}/alternatives`)).status === 401, "needs sign-in");
  ok((await B.call("GET", `/api/trips/${trip.id}/places/${eRes}/alternatives`)).status === 404, "another person's trip is a plain 404");
  ok((await A.call("GET", `/api/trips/${trip.id}/places/aaaaaaaaaaaa/alternatives`)).status === 404, "unknown entry is 404");
  ok((await A.call("POST", `/api/trips/${trip.id}/places/${eRes}/alternatives`, {})).status === 405, "POST is not allowed");
}

console.log("== swap (replace_with) ==");
{
  await A.call("PATCH", `/api/trips/${trip.id}/places/${eAtt}`, { day: 2, tier: "maybe", visited: true });
  const before = (await get()).places.find((p) => p.id === eAtt);
  ok(before.day === 2 && before.tier === "maybe" && before.visited === true, "setup: day, tier and visited set");
  const sw = await A.call("PATCH", `/api/trips/${trip.id}/places/${eAtt}`, { replace_with: "att-mlk-002" });
  ok(sw.status === 200, "swap accepted", JSON.stringify(sw.json));
  const after = (await get()).places.find((p) => p.id === eAtt);
  ok(after.place.id === "att-mlk-002", "the entry now points at the new place");
  ok(after.day === 2 && after.tier === "maybe", "day and priority are kept");
  ok(after.visited === false, "visited is reset for the new place");
  ok((await get()).places.length === 3, "still three places (nothing added or lost)");

  ok((await A.call("PATCH", `/api/trips/${trip.id}/places/${eAtt}`, { replace_with: "att-mlk-002" })).status === 409, "swapping to the place it already is: 409 duplicate");
  ok((await A.call("PATCH", `/api/trips/${trip.id}/places/${eRes}`, { replace_with: "res-mlk-011" })).status === 409, "swapping to another place already in the trip: 409");
  ok((await A.call("PATCH", `/api/trips/${trip.id}/places/${eRes}`, { replace_with: "res-nope-999" })).json?.code === "place_not_found", "unknown place id: place_not_found");
  ok((await A.call("PATCH", `/api/trips/${trip.id}/places/${eRes}`, { replace_with: "att-mlk-003" })).status === 404, "a restaurant cannot be swapped for a sight");
  ok((await A.call("PATCH", `/api/trips/${trip.id}/places/${eRes}`, { replace_with: "bad id!" })).status === 422, "invalid id characters: 422");
  ok((await A.call("PATCH", `/api/trips/${trip.id}/places/${eRes}`, { replace_with: { x: 1 } })).status === 422, "object instead of an id: 422");
  ok((await B.call("PATCH", `/api/trips/${trip.id}/places/${eRes}`, { replace_with: "res-mlk-002" })).status === 404, "another person cannot swap in my trip");
  ok((await A.call("PATCH", `/api/trips/${trip.id}/places/${eRes}`, { replace_with: "res-mlk-002" }, { csrf: false })).status >= 400, "no CSRF header: refused");
  const g = await get();
  ok(g.places.find((p) => p.id === eRes).place.id === "res-mlk-001", "refused swaps changed nothing");
  ok(g.places.find((p) => p.id === eRes2).place.id === "res-mlk-011", "other entries untouched");
}

await A.call("DELETE", `/api/trips/${trip.id}`);
console.log(`\n${n - failed}/${n} passed`);
process.exit(failed ? 1 : 0);
