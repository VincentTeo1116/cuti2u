// Integration tests for sign-in sessions, trips, trip share, synced chats, account deletion (R17-R29).
// Needs `wrangler dev` running with APP_ENV=test.   Run: npm run test:integration:v3
const BASE = process.env.BASE || "http://127.0.0.1:8787";
let n = 0, failed = 0;
const ok = (c, name, extra = "") => { n++; if (!c) { failed++; console.log("  FAIL", name, extra); } else console.log("  ok  ", name); };
let seq = 0;
const ip = () => "10.9." + Math.floor(++seq / 250) + "." + (seq % 250);

class Client {
  constructor(sub) { this.sub = sub; this.cookie = ""; }
  async call(method, path, body, { csrf = true, headers = {} } = {}) {
    const h = { "x-test-ip": ip(), ...headers };
    if (this.cookie) h.cookie = this.cookie;
    if (body !== undefined) h["content-type"] = "application/json";
    if (csrf && method !== "GET") h["x-requested-with"] = "cuti2u";
    const res = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    const sc = res.headers.get("set-cookie");
    if (sc) this.cookie = sc.startsWith("cuti2u_sid=;") || /Max-Age=0/.test(sc) ? "" : sc.split(";")[0];
    let json = null; try { json = await res.clone().json(); } catch { /* not json */ }
    return { status: res.status, json, res };
  }
  login() { return this.call("POST", "/api/auth/test-login", { sub: this.sub, name: "Tester " + this.sub }); }
}
const run = Date.now().toString(36);
const A = new Client("a-" + run), B = new Client("b-" + run);

console.log("== sign-in and sessions ==");
{
  const anon = new Client("x");
  ok((await anon.call("GET", "/api/trips")).status === 401, "trips need sign-in (401)");
  ok((await anon.call("GET", "/api/chats")).status === 401, "chats need sign-in (401)");
  ok((await anon.call("GET", "/api/me")).json?.signed_in === false, "/api/me says signed_in:false for a guest");
  const gs = await anon.call("GET", "/api/auth/google/start");
  ok(gs.status === 503 || (gs.status === 302 && (gs.res.headers.get("location") || "").startsWith("https://accounts.google.com/")), "Google start: 503 when no secrets are set, otherwise a redirect to Google (never a crash)", String(gs.status));
  if (gs.status === 302) { const loc = new URL(gs.res.headers.get("location")); ok(loc.searchParams.get("code_challenge_method") === "S256" && loc.searchParams.get("state")?.length > 20 && loc.searchParams.get("nonce"), "redirect carries PKCE (S256), state and nonce"); }
  const forged = new Client("f"); forged.cookie = "cuti2u_sid=" + "A".repeat(43);
  ok((await forged.call("GET", "/api/trips")).status === 401, "a forged session cookie is rejected");
  const r = await A.login();
  ok(r.status === 200 && A.cookie.startsWith("cuti2u_sid="), "test login sets a session cookie");
  const setc = r.res.headers.get("set-cookie") || "";
  ok(/HttpOnly/.test(setc) && /SameSite=Lax/.test(setc), "cookie is HttpOnly and SameSite=Lax", setc);
  const me = await A.call("GET", "/api/me");
  ok(me.json?.signed_in === true && me.json.user.name.startsWith("Tester"), "/api/me returns the signed-in user");
  await B.login();
  const noCsrf = await A.call("POST", "/api/trips", { name: "x" }, { csrf: false });
  ok(noCsrf.status === 403 && noCsrf.json.code === "csrf", "a write without the X-Requested-With header is refused (CSRF)");
  const evil = await A.call("POST", "/api/trips", { name: "x" }, { headers: { origin: "https://evil.example" } });
  ok(evil.status === 403, "a write from another origin is refused");
}

console.log("== trips: create, suggest, add (R17, R18) ==");
let tripKL, tripPG, entry1;
{
  ok((await A.call("POST", "/api/trips", { name: "   " })).status === 422, "empty trip name rejected");
  ok((await A.call("POST", "/api/trips", { name: "x", region: "ZZZ" })).status === 422, "unknown region rejected");
  const s0 = await A.call("GET", "/api/trips/suggest?type=restaurant&id=res-kul-001");
  ok(s0.json?.suggested_trip_id === null && s0.json.new_trip_name === "Kuala Lumpur trip", "no trips yet: proposes 'Kuala Lumpur trip'", JSON.stringify(s0.json));
  ok((await A.call("GET", "/api/trips/suggest?type=restaurant&id=nope-1")).status === 404, "suggest for an unknown place = 404");
  ok((await A.call("GET", "/api/trips/suggest?type=hotel&id=x")).status === 422, "suggest with a bad type = 422");

  tripKL = (await A.call("POST", "/api/trips", { name: "KL weekend", region: "KUL" })).json.trip.id;
  tripPG = (await A.call("POST", "/api/trips", { name: "Penang food", region: "PNG" })).json.trip.id;
  const s1 = await A.call("GET", "/api/trips/suggest?type=restaurant&id=res-kul-001");
  ok(s1.json.suggested_trip_id === tripKL, "KL place preselects the KL trip, not the Penang one");

  const add = await A.call("POST", `/api/trips/${tripKL}/places`, { type: "restaurant", place_id: "res-kul-001" });
  ok(add.status === 201, "add a restaurant to the trip");
  entry1 = add.json.entry_id;
  ok((await A.call("POST", `/api/trips/${tripKL}/places`, { type: "restaurant", place_id: "res-kul-001" })).status === 409, "adding the same place twice is refused (409)");
  ok((await A.call("POST", `/api/trips/${tripKL}/places`, { type: "restaurant", place_id: "does-not-exist" })).status === 404, "unknown place id is refused (the client cannot invent places)");
  ok((await A.call("POST", `/api/trips/${tripKL}/places`, { type: "restaurant", place_id: "res-kul-002", tier: "vip" })).status === 422, "bad tier rejected");
  const s2 = await A.call("GET", "/api/trips/suggest?type=restaurant&id=res-kul-001");
  ok(s2.json.already_in_trip_ids.includes(tripKL) && s2.json.suggested_trip_id === null, "suggest reports the place is already in the KL trip");
  for (const [t, id] of [["restaurant", "res-kul-002"], ["attraction", "att-kul-001"], ["attraction", "att-kul-002"]]) await A.call("POST", `/api/trips/${tripKL}/places`, { type: t, place_id: id });
  const list = await A.call("GET", "/api/trips");
  ok(list.json.trips.find((t) => t.id === tripKL)?.places === 4 && list.json.trips.length === 2, "list shows 2 trips, KL has 4 places");
  const rn = await A.call("PATCH", `/api/trips/${tripKL}`, { name: "KL long weekend" });
  ok(rn.status === 200 && (await A.call("GET", `/api/trips/${tripKL}`)).json.trip.name === "KL long weekend", "rename a trip");
}

console.log("== trips: tiers, visited, day, view (R19, R20) ==");
{
  ok((await A.call("PATCH", `/api/trips/${tripKL}/places/${entry1}`, { tier: "maybe", visited: true, day: 2, note: "try the satay" })).status === 200, "update tier, visited, day, note");
  const v = (await A.call("GET", `/api/trips/${tripKL}`)).json;
  const e = v.places.find((p) => p.id === entry1);
  ok(e.tier === "maybe" && e.visited === true && e.day === 2 && e.note === "try the satay", "changes are saved");
  ok(e.place.name && Number.isFinite(e.place.lat) && e.place.type === "restaurant", "place facts come from our data (name, coordinates)");
  ok((await A.call("PATCH", `/api/trips/${tripKL}/places/${entry1}`, { day: 99 })).status === 422, "day 99 rejected");
  ok((await A.call("PATCH", `/api/trips/${tripKL}/places/${entry1}`, { visited: "yes" })).status === 422, "non-boolean visited rejected");
  ok((await A.call("PATCH", `/api/trips/${tripKL}/places/${entry1}`, {})).status === 422, "empty update rejected");
  const mv = await A.call("PATCH", `/api/trips/${tripKL}/places/${entry1}`, { move_to_trip: tripPG });
  ok(mv.status === 200 && (await A.call("GET", `/api/trips/${tripPG}`)).json.places.length === 1, "move a place to another trip");
  await A.call("PATCH", `/api/trips/${tripPG}/places/${entry1}`, { move_to_trip: tripKL });
  ok((await A.call("GET", `/api/trips/${tripKL}`)).json.places.length === 4, "...and back");
}

console.log("== safety badges and budget (R21, R23) ==");
{
  const plain = (await A.call("GET", `/api/trips/${tripKL}`)).json;
  ok(plain.places.every((p) => p.badges.length === 0), "no profile set: no badges");
  await A.call("PUT", "/api/me/profile", { halal: true, vegetarian: false, allergens: ["peanut", "bogus"] });
  const prof = (await A.call("GET", "/api/me/profile")).json.profile;
  ok(prof.halal === true && prof.allergens.join() === "peanut", "profile saved and unknown allergens dropped", JSON.stringify(prof));
  const v = (await A.call("GET", `/api/trips/${tripKL}`)).json;
  const bad = v.places.filter((p) => p.place?.type === "restaurant" && !["jakim_certified", "muslim_owned"].includes(p.place.halal_status));
  ok(bad.every((p) => p.badges.length > 0), "every restaurant that is not certified/Muslim-owned carries a halal badge", `${bad.length} such places`);
  ok(v.places.filter((p) => p.place?.type === "attraction").every((p) => p.badges.length === 0), "attractions carry no halal badge");
  ok(v.budget.priced + v.budget.unknown === v.places.length && v.budget.min <= v.budget.max, "budget counts every place as priced or unknown", JSON.stringify(v.budget));
  await A.call("PUT", "/api/me/profile", { halal: false, allergens: [] });
}

console.log("== route plan (R22) ==");
{
  const r2 = (await A.call("POST", `/api/trips/${tripKL}/route`, { days: 2, include_maybe: true })).json;
  const stops = r2.days.flatMap((d) => d.stops);
  ok(r2.days.length === 2, "2 days requested, 2 days returned");
  ok(stops.length + r2.skipped.length === 4, "every place is either routed or listed as skipped (none lost)", `${stops.length}+${r2.skipped.length}`);
  ok(r2.skipped.some((s) => s.reason === "visited"), "the visited place is skipped with a reason");
  ok(r2.days.every((d) => /^https:\/\/www\.google\.com\/maps\//.test(d.maps_url)), "each day has a Google Maps link");
  ok(new Set(stops.map((s) => s.place_id)).size === stops.length, "no place appears twice");
  ok((await A.call("POST", `/api/trips/${tripKL}/route`, { days: 0 })).status === 422, "days=0 rejected");
  ok((await A.call("POST", `/api/trips/${tripKL}/route`, { days: 3.5 })).status === 422, "fractional days rejected");
  const must = (await A.call("POST", `/api/trips/${tripKL}/route`, { days: 1, include_maybe: false })).json;
  ok(!JSON.stringify(must.days).includes(entry1), "include_maybe:false leaves out Maybe places");
}

console.log("== isolation between users ==");
{
  ok((await B.call("GET", `/api/trips/${tripKL}`)).status === 404, "another user cannot read my trip (404, not 403)");
  ok((await B.call("PATCH", `/api/trips/${tripKL}`, { name: "hacked" })).status === 404, "...cannot rename it");
  ok((await B.call("DELETE", `/api/trips/${tripKL}`)).status === 404, "...cannot delete it");
  ok((await B.call("POST", `/api/trips/${tripKL}/places`, { type: "restaurant", place_id: "res-kul-002" })).status === 404, "...cannot add to it");
  ok((await B.call("PATCH", `/api/trips/${tripKL}/places/${entry1}`, { visited: false })).status === 404, "...cannot edit its places");
  ok((await B.call("POST", `/api/trips/${tripKL}/share`, {})).status === 404, "...cannot share it");
  ok((await B.call("GET", "/api/trips")).json.trips.length === 0, "B's list is empty");
  const bt = (await B.call("POST", "/api/trips", { name: "B trip" })).json.trip.id;
  ok((await A.call("PATCH", `/api/trips/${tripKL}/places/${entry1}`, { move_to_trip: bt })).status === 404, "cannot move a place into someone else's trip");
}

console.log("== limits ==");
{
  const C = new Client("c-" + run); await C.login();
  let last;
  for (let i = 0; i < 21; i++) last = await C.call("POST", "/api/trips", { name: "t" + i });
  ok(last.status === 409 && last.json.code === "limit_reached", "21st trip refused (limit 20)");
}

console.log("== trip share (R25) ==");
let shareId;
{
  const s = await A.call("POST", `/api/trips/${tripKL}/share`, {});
  ok(s.status === 201 && /^[A-Za-z0-9]{10}$/.test(s.json.id), "create a trip link");
  shareId = s.json.id;
  const pub = await fetch(BASE + "/api/trip-share/" + shareId, { headers: { "x-test-ip": ip() } });
  const j = await pub.json();
  ok(pub.status === 200 && j.name === "KL long weekend" && j.places.length === 4, "anyone can read it without signing in");
  ok(pub.headers.get("x-robots-tag") === "noindex", "shared trip is noindex");
  ok(!JSON.stringify(j).includes("Tester") && !JSON.stringify(j).includes("@example.test") && !JSON.stringify(j).includes("user_id"), "the public page contains no user name, email or id");
  ok((await fetch(BASE + "/api/trip-share/zzzzzzzzzz")).status === 404, "unknown link = 404");
  ok((await fetch(BASE + "/api/trip-share/bad")).status === 404, "malformed link = 404");
}

console.log("== synced chats (R28) ==");
{
  const id = "chat-" + run;
  const body = { title: "KL ideas", updated: 1000, messages: [{ role: "user", content: "hi" }, { role: "assistant", content: "hello" }] };
  ok((await A.call("PUT", "/api/chats/" + id, body)).status === 200, "save a chat");
  const g = (await A.call("GET", "/api/chats/" + id)).json;
  ok(g.messages.length === 2 && g.title === "KL ideas", "read it back");
  ok((await A.call("GET", "/api/chats")).json.chats.some((c) => c.id === id), "it appears in the list");
  const stale = (await A.call("PUT", "/api/chats/" + id, { ...body, updated: 500, title: "OLD" })).json;
  ok(stale.stale === true && (await A.call("GET", "/api/chats/" + id)).json.title === "KL ideas", "an older copy cannot overwrite a newer one");
  ok((await A.call("PUT", "/api/chats/" + id, { ...body, updated: 2000, title: "NEW" })).json.stale === false, "a newer copy replaces it");
  ok((await A.call("PUT", "/api/chats/" + id, { messages: [{ role: "system", content: "x" }] })).status === 422, "a system-role message is refused");
  ok((await A.call("PUT", "/api/chats/" + id, { messages: Array(201).fill({ role: "user", content: "x" }) })).status === 413, "over 200 messages refused");
  // long chats sync: the 24 KB limit applies to every other request, not to chat sync (up to 200 000 characters)
  const turns = (n, text) => Array.from({ length: n }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: text }));
  ok((await A.call("PUT", "/api/chats/" + id, { title: "long", updated: 3000, messages: turns(20, "Day 1 at Jonker Street, then lunch. ".repeat(80)) })).status === 200, "a 57 KB chat syncs (was refused at 24 KB)");
  ok((await A.call("PUT", "/api/chats/" + id, { title: "long zh", updated: 4000, messages: turns(40, "第一天去鸡场街，午餐吃鸡饭粒。".repeat(250)) })).status === 200, "a Chinese chat of about 150 000 characters (450 KB) syncs");
  const huge = await A.call("PUT", "/api/chats/" + id, { title: "too long", updated: 5000, messages: turns(30, "x".repeat(7900)) });
  ok(huge.status === 413 && huge.json?.detail === "This chat is too large to sync.", "over 200 000 characters: refused with a clear reason", huge.status + " " + huge.json?.detail);
  ok((await A.call("PUT", "/api/me/profile", { name: "x".repeat(30000) })).status === 413, "other requests keep the 24 KB limit");
  ok((await A.call("PUT", "/api/chats/bad id!", body)).status === 404, "bad chat id = 404");
  ok((await B.call("GET", "/api/chats/" + id)).status === 404, "another user cannot read my chat");
  ok((await B.call("DELETE", "/api/chats/" + id)).status === 200 && (await A.call("GET", "/api/chats/" + id)).status === 200, "another user's delete does not touch my chat");
  ok((await A.call("DELETE", "/api/chats/" + id)).status === 200 && (await A.call("GET", "/api/chats/" + id)).status === 404, "delete my chat");
}

console.log("== chat knows the active trip (R24) ==");
{
  const res = await fetch(BASE + "/api/chat", { method: "POST", headers: { "content-type": "application/json", "x-test-ip": ip(), cookie: A.cookie }, body: JSON.stringify({ message: "more things to do in Kuala Lumpur", trip_id: tripKL, session: "v3-" + run }) });
  const text = await res.text();
  const prompt = (text.split("\n\n").map((b) => { try { return JSON.parse(b.split("\n").find((l) => l.startsWith("data:")).slice(5)); } catch { return {}; } }).find((d) => d.step === "generate" && d.prompt) || {}).prompt || "";
  ok(res.status === 200 && text.includes("event: done"), "chat with a trip id completes");
  ok(prompt.includes("<trip>") && prompt.includes("Petronas"), "the answer prompt includes the saved places from MY trip", prompt.slice(-200));
  const res2 = await fetch(BASE + "/api/chat", { method: "POST", headers: { "content-type": "application/json", "x-test-ip": ip(), cookie: B.cookie }, body: JSON.stringify({ message: "more things to do in Kuala Lumpur", trip_id: tripKL, session: "v3b-" + run }) });
  const t2 = await res2.text();
  ok(!t2.includes("Petronas Twin Towers\",\"type\"") && !t2.includes("<trip>{"), "a trip id belonging to another user adds nothing to the prompt");
}

console.log("== delete trip, sign out, delete account (R26, R29) ==");
{
  const d = await A.call("DELETE", `/api/trips/${tripPG}`);
  ok(d.status === 200 && (await A.call("GET", `/api/trips/${tripPG}`)).status === 404, "delete a trip");
  const keep = A.cookie;
  await A.call("POST", "/api/auth/logout", {});
  ok(A.cookie === "" && (await A.call("GET", "/api/trips")).status === 401, "sign out ends the session");
  const stale = new Client("z"); stale.cookie = keep;
  ok((await stale.call("GET", "/api/trips")).status === 401, "the old cookie no longer works after sign out (server-side)");
  await A.login();
  ok((await A.call("GET", `/api/trips/${tripKL}`)).status === 200, "signing in again shows the same trips");
  const del = await A.call("DELETE", "/api/me");
  ok(del.status === 200, "delete account");
  ok((await fetch(BASE + "/api/trip-share/" + shareId)).status === 404, "its shared trip link is gone");
  const A2 = new Client("a-" + run); await A2.login();
  ok((await A2.call("GET", "/api/trips")).json.trips.length === 0, "re-registering the same Google id starts empty (no data survived)");
}

console.log(`\n${n - failed}/${n} passed`);
process.exit(failed ? 1 : 0);
