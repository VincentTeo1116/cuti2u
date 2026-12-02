// Integration tests for saved trips: create a trip from a whole answer (places, order, days, start date), drag-and-drop order, share snapshot.
// Needs `wrangler dev` running with APP_ENV=test and migrations/004 applied locally.   Run: npm run test:integration:v8
const BASE = process.env.BASE || "http://127.0.0.1:8787";
let n = 0, failed = 0;
const ok = (c, name, extra = "") => { n++; if (!c) { failed++; console.log("  FAIL", name, extra); } else console.log("  ok  ", name); };
let seq = 0;
const ip = () => "10.14." + Math.floor(++seq / 250) + "." + (seq % 250);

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
const A = new Client("v8a-" + run), B = new Client("v8b-" + run), anon = new Client("x");
await A.login(); await B.login();
const ids = (g) => g.places.map((p) => p.place.id);

console.log("== create a trip from a whole answer ==");
let T;
{
  const r = await A.call("POST", "/api/trips", {
    name: "Melaka weekend", start_date: "2027-03-05",
    places: [{ type: "attraction", place_id: "att-mlk-001", day: 1 }, { type: "restaurant", place_id: "res-mlk-001", day: 1 }, { type: "attraction", place_id: "att-mlk-002", day: 2 },
      { type: "attraction", place_id: "att-mlk-001", day: 3 }, { type: "attraction", place_id: "att-nope-999" }, { type: "bogus", place_id: "x" }, null, { type: "restaurant", place_id: "res-mlk-011", day: 99 }],
  });
  ok(r.status === 201, "created", JSON.stringify(r.json));
  ok(r.json.saved === 3 && r.json.skipped === 5, "3 saved; duplicate, unknown id, bad type, null and bad day skipped", JSON.stringify(r.json));
  T = r.json.trip;
  ok(T.region === "MLK" && T.places === 3 && T.start_date === "2027-03-05", "region comes from the first place, start date kept");
  const g = (await A.call("GET", `/api/trips/${T.id}`)).json;
  ok(ids(g).join() === "att-mlk-001,res-mlk-001,att-mlk-002", "places are in the order of the list", ids(g).join());
  ok(g.places.map((p) => p.day).join() === "1,1,2", "days kept");
  ok(g.trip.start_date === "2027-03-05", "GET returns the start date");
  const list = (await A.call("GET", "/api/trips")).json.trips.find((t) => t.id === T.id);
  ok(list.start_date === "2027-03-05" && list.places === 3, "the trip list shows the start date and count");
}

console.log("== create: validation ==");
{
  ok((await A.call("POST", "/api/trips", { name: "x", places: "nope" })).status === 422, "places must be a list");
  ok((await A.call("POST", "/api/trips", { name: "x", places: Array.from({ length: 201 }, () => ({ type: "attraction", place_id: "att-mlk-001" })) })).status === 422, "more than 200 items refused");
  ok((await A.call("POST", "/api/trips", { name: "x", places: [{ type: "attraction", place_id: "att-nope-1" }] })).status === 422, "a list with no real place is refused");
  ok((await A.call("POST", "/api/trips", { name: "x", start_date: "2027-02-30" })).status === 422, "impossible date refused");
  ok((await A.call("POST", "/api/trips", { name: "x", start_date: "15/01/2027" })).status === 422, "wrong date format refused");
  ok((await A.call("POST", "/api/trips", { name: "", places: [{ type: "attraction", place_id: "att-mlk-001" }] })).status === 422, "name still required");
  const empty = await A.call("POST", "/api/trips", { name: "Empty list", places: [] });
  ok(empty.status === 201 && empty.json.saved === 0, "an empty list makes an empty trip");
  ok((await anon.call("POST", "/api/trips", { name: "x", places: [] })).status === 401, "needs sign-in");
  ok((await A.call("POST", "/api/trips", { name: "x", places: [] }, { csrf: false })).status >= 400, "no CSRF header: refused");
  const evil = await A.call("POST", "/api/trips", { name: "Evil", places: [{ type: "attraction", place_id: "att-mlk-001", day: 1, name: "<script>", lat: 0, region: "KUL" }] });
  const eg = (await A.call("GET", `/api/trips/${evil.json.trip.id}`)).json;
  ok(eg.places[0].place.name !== "<script>" && eg.trip.region === "MLK", "extra client fields are ignored: facts come from our data");
}

console.log("== start date ==");
{
  ok((await A.call("PATCH", `/api/trips/${T.id}`, { start_date: "2027-04-01" })).json.trip.start_date === "2027-04-01", "change the start date");
  ok((await A.call("GET", `/api/trips/${T.id}`)).json.trip.name === "Melaka weekend", "the name is untouched by a date-only change");
  ok((await A.call("PATCH", `/api/trips/${T.id}`, { name: "Renamed" })).json.trip.start_date === "2027-04-01", "rename keeps the date");
  ok((await A.call("PATCH", `/api/trips/${T.id}`, { start_date: null })).json.trip.start_date === null, "clear the date");
  ok((await A.call("GET", `/api/trips/${T.id}`)).json.trip.start_date === null, "cleared for good");
  ok((await A.call("PATCH", `/api/trips/${T.id}`, { start_date: "2027-13-01" })).status === 422, "bad date refused");
  ok((await A.call("PATCH", `/api/trips/${T.id}`, { start_date: 20270101 })).status === 422, "number instead of text refused");
  ok((await A.call("PATCH", `/api/trips/${T.id}`, {})).status === 422, "empty update refused");
  ok((await A.call("PATCH", `/api/trips/${T.id}`, { name: "" })).status === 422, "empty name refused");
  ok((await B.call("PATCH", `/api/trips/${T.id}`, { start_date: "2027-01-01" })).status === 404, "another person cannot change it");
  await A.call("PATCH", `/api/trips/${T.id}`, { name: "Melaka weekend", start_date: "2027-03-05" });
}

console.log("== order (drag and drop) ==");
{
  const g0 = (await A.call("GET", `/api/trips/${T.id}`)).json;
  const [e1, e2, e3] = g0.places.map((p) => p.id);
  const r = await A.call("PUT", `/api/trips/${T.id}/order`, { items: [{ id: e3, day: 1 }, { id: e2, day: 1 }, { id: e1, day: 2 }] });
  ok(r.status === 200, "order accepted", JSON.stringify(r.json));
  const g = (await A.call("GET", `/api/trips/${T.id}`)).json;
  ok(ids(g).join() === "att-mlk-002,res-mlk-001,att-mlk-001", "new order is returned", ids(g).join());
  ok(g.places.map((p) => p.day).join() === "1,1,2", "days follow the move (att-mlk-002 moved from day 2 to day 1)");

  const r2 = await A.call("PUT", `/api/trips/${T.id}/order`, { items: [{ id: e1, day: null }, { id: e2, day: 2 }, { id: e3, day: 2 }] });
  const g2 = (await A.call("GET", `/api/trips/${T.id}`)).json;
  ok(r2.status === 200 && g2.places[0].day === 2 && g2.places.at(-1).day === null, "unscheduled places come last");
  ok(g2.places.slice(0, 2).map((p) => p.id).join() === [e2, e3].join(), "inside a day the dragged position wins over the order added", g2.places.map((p) => p.id).join());

  await A.call("PUT", `/api/trips/${T.id}/order`, { items: [{ id: e1, day: 1 }, { id: e2, day: 1 }, { id: e3, day: 1 }] });
  const added = (await A.call("POST", `/api/trips/${T.id}/places`, { type: "attraction", place_id: "att-mlk-003" })).json.entry_id;
  await A.call("PATCH", `/api/trips/${T.id}/places/${added}`, { day: 1 });
  const g3 = (await A.call("GET", `/api/trips/${T.id}`)).json;
  ok(g3.places.map((p) => p.id).join() === [e1, e2, e3, added].join(), "a place added later joins the end of its day", g3.places.map((p) => p.id).join());

  const stale = await A.call("PUT", `/api/trips/${T.id}/order`, { items: [{ id: e1, day: 1 }, { id: e2, day: 1 }, { id: e3, day: 1 }] });
  ok(stale.status === 409 && stale.json.code === "order_mismatch", "a list missing a place is refused (409)");
  ok((await A.call("PUT", `/api/trips/${T.id}/order`, { items: [{ id: e1 }, { id: e1 }, { id: e2 }, { id: e3 }] })).status === 409, "duplicate id refused");
  ok((await A.call("PUT", `/api/trips/${T.id}/order`, { items: [{ id: e1 }, { id: e2 }, { id: e3 }, { id: "aaaaaaaaaaaa" }] })).status === 409, "unknown id refused");
  ok((await A.call("PUT", `/api/trips/${T.id}/order`, { items: [{ id: e1, day: 0 }, { id: e2 }, { id: e3 }, { id: added }] })).status === 422, "day 0 refused");
  ok((await A.call("PUT", `/api/trips/${T.id}/order`, { items: [{ id: e1, day: 15 }, { id: e2 }, { id: e3 }, { id: added }] })).status === 422, "day 15 refused");
  ok((await A.call("PUT", `/api/trips/${T.id}/order`, { items: [{ id: "bad id" }] })).status === 422, "malformed id refused");
  ok((await A.call("PUT", `/api/trips/${T.id}/order`, { items: "x" })).status === 422, "items must be a list");
  ok((await A.call("PUT", `/api/trips/${T.id}/order`, {})).status === 422, "missing items refused");
  ok((await B.call("PUT", `/api/trips/${T.id}/order`, { items: [] })).status === 404, "another person gets a plain 404");
  ok((await anon.call("PUT", `/api/trips/${T.id}/order`, { items: [] })).status === 401, "needs sign-in");
  ok((await A.call("PUT", `/api/trips/${T.id}/order`, { items: [{ id: e1 }, { id: e2 }, { id: e3 }, { id: added }] }, { csrf: false })).status >= 400, "no CSRF header: refused");
  ok((await A.call("GET", `/api/trips/${T.id}/order`)).status === 405, "GET is not allowed");
  const g4 = (await A.call("GET", `/api/trips/${T.id}`)).json;
  ok(g4.places.map((p) => p.id).join() === [e1, e2, e3, added].join(), "every refused request changed nothing");

  await A.call("DELETE", `/api/trips/${T.id}/places/${e2}`);
  ok((await A.call("PUT", `/api/trips/${T.id}/order`, { items: [{ id: added, day: 1 }, { id: e3, day: 1 }, { id: e1, day: 1 }] })).status === 200, "after removing a place the new list is accepted");
  ok(ids((await A.call("GET", `/api/trips/${T.id}`)).json).join() === "att-mlk-003,att-mlk-002,att-mlk-001", "and applied");
}

console.log("== share snapshot ==");
{
  const s = await A.call("POST", `/api/trips/${T.id}/share`, {});
  const snap = (await anon.call("GET", `/api/trip-share/${s.json.id}`)).json;
  ok(snap.start_date === "2027-03-05", "the shared page knows the start date");
  ok(snap.places.map((p) => p.name).join() === (await A.call("GET", `/api/trips/${T.id}`)).json.places.map((p) => p.place.name).join(), "shared places are in the saved order");
  ok(snap.places.every((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.day === 1), "with coordinates and days (for the route button)");
  ok(!JSON.stringify(snap).includes("v8a-"), "no account details in the public page");
}

console.log("== deleting ==");
{
  const d = await A.call("DELETE", `/api/trips/${T.id}`);
  ok(d.status === 200 && (await A.call("GET", `/api/trips/${T.id}`)).status === 404, "trip deleted");
}

console.log(`\n${n - failed}/${n} passed`);
process.exit(failed ? 1 : 0);
