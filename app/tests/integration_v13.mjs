// Integration tests for the virtual tour guide (POST /api/tour/identify, R43): protection, input checks, honest failures and the four
// outcomes. No ILMU cost: the vision readings come from an x-test-vision fixture (APP_ENV=test only) or are switched off with x-fault.
// Needs `wrangler dev` running with APP_ENV=test. Run: npm run test:integration:v13
const BASE = process.env.BASE || "http://127.0.0.1:8787";
let n = 0, failed = 0, seq = 0;
const ok = (c, name, extra = "") => { n++; if (!c) { failed++; console.log("  FAIL", name, extra); } else console.log("  ok  ", name); };
const H = (x = {}) => ({ "x-requested-with": "cuti2u", origin: BASE, "x-test-ip": "10.19." + Math.floor(++seq / 250) + "." + (seq % 250), ...x });
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(6000).fill(7)]); // the server reads the format from the bytes only
const MERDEKA = { lat: "3.1488", lng: "101.6942" };
async function identify({ image = new Blob([JPEG], { type: "image/jpeg" }), loc = MERDEKA, lang = "en", fixture, headers = {} } = {}) {
  const fd = new FormData();
  if (image) fd.append("image", image, "photo.jpg");
  if (loc) { fd.append("lat", loc.lat); fd.append("lng", loc.lng); }
  fd.append("lang", lang);
  const r = await fetch(BASE + "/api/tour/identify", { method: "POST", headers: H({ ...(fixture ? { "x-test-vision": JSON.stringify(fixture) } : {}), ...headers }), body: fd });
  return { s: r.status, j: await r.json().catch(() => null) };
}

console.log("== protection ==");
{
  const fd = new FormData(); fd.append("image", new Blob([JPEG]), "p.jpg");
  const r = await fetch(BASE + "/api/tour/identify", { method: "POST", headers: { origin: BASE, "x-test-ip": "10.19.9.1" }, body: fd });
  ok(r.status === 403, "no x-requested-with header: refused (a cross-site form cannot post a photo)");
  ok((await identify({ headers: { origin: "https://evil.example" } })).s === 403, "another site's origin: refused");
  ok((await fetch(BASE + "/api/tour/identify", { headers: H() })).status === 405, "GET: 405");
  ok((await fetch(BASE + "/api/tour/nope", { method: "POST", headers: H() })).status === 404, "unknown tour route: 404");
}

console.log("== input checks ==");
{
  const j = await fetch(BASE + "/api/tour/identify", { method: "POST", headers: H({ "content-type": "application/json" }), body: "{}" });
  ok(j.status === 415, "JSON instead of an upload: 415");
  ok((await identify({ image: null })).j?.code === "empty_image", "no photo");
  ok((await identify({ image: new Blob([new Uint8Array(100)]) })).j?.code === "empty_image", "a tiny file");
  ok((await identify({ image: new Blob(["<svg>".repeat(800)]) })).j?.code === "unsupported_image", "not a photo (read from the bytes)");
  ok((await identify({ image: new Blob([new Uint8Array(1_600_000)]) })).s === 413, "over 1.5 MB: 413");
}

console.log("== the four outcomes (fixture readings, our own database rows) ==");
{
  const m = await identify({ fixture: { place: "Jamek Mosque", choice_name: "Jamek Mosque (Masjid Jamek)" } });
  ok(m.s === 200 && m.j.status === "match" && m.j.places.length === 1 && m.j.places[0].id === "att-kul-029" && m.j.places[0].description && m.j.places[0].dist_km < 1 && m.j.guess === null, "both readings agree: match, with our card and the distance", JSON.stringify(m.j).slice(0, 200));
  const nb = m.j?.places?.[0]?.nearby || [];
  ok(nb.length >= 1 && nb.length <= 3 && nb.every((x) => x.id !== "att-kul-029" && x.walk_min >= 1 && x.walk_m <= 1600 && x.name && x.description), "a match also lists up to 3 listed places a short walk away", JSON.stringify(nb.map((x) => [x.name, x.walk_min])));
  ok(nb.every((x, i) => !i || nb[i - 1].walk_m <= x.walk_m), "nearest first");
  const c = await identify({ fixture: { place: "Sultan Abdul Samad Building", choice_name: "National Textile Museum" } });
  ok(c.j?.status === "choose" && c.j.places.map((p) => p.name).join("|") === "National Textile Museum|Sultan Abdul Samad Building & Merdeka Square", "two different places: the user chooses", JSON.stringify(c.j?.places?.map((p) => p.name)));
  const f = await identify({ fixture: { place: "Kuala Lumpur Railway Station", choice_name: "National Textile Museum", text_seen: "KUALA LUMPUR STATION" } });
  ok(f.j?.status === "confirm" && f.j.places[0].name === "National Textile Museum" && f.j.guess?.text_seen === "KUALA LUMPUR STATION", "one reading only: the user confirms");
  const u = await identify({ fixture: { place: "An old shophouse", choice: 0, description: "A row of shophouses." } });
  ok(u.j?.status === "unknown" && u.j.places.length === 0 && u.j.guess?.description === "A row of shophouses.", "nothing listed: unknown, the AI words come back only as a guess");
  const nl = await identify({ loc: null, fixture: { place: "KL Tower" } });
  ok(nl.j?.status === "confirm" && nl.j.places[0].id && nl.j.located === false && nl.j.places[0].dist_km === undefined, "no location: the blind guess is offered for a yes or no, never shown as certain");
  const ms = await identify({ lang: "ms", fixture: { place: "Jamek Mosque", choice_name: "Jamek Mosque (Masjid Jamek)" } });
  ok(ms.j?.places?.[0]?.description && ms.j.places[0].description !== m.j.places[0].description, "Malay: the description comes from our Malay text");
  const out = await identify({ loc: { lat: "51.5", lng: "-0.12" }, fixture: { place: "Jamek Mosque", choice: 1 } });
  ok(out.j?.located === false && out.j.status === "confirm", "a position outside Malaysia is ignored");
}

console.log("== services down: honest answers ==");
{
  const d = await identify({ headers: { "x-fault": "vision" } });
  ok(d.s === 503 && d.j?.code === "tour_unavailable", "vision down: 503 with a clear code");
}

console.log("== read aloud (/api/tour/narrate, fake audio in test mode) ==");
{
  const say = (body, headers = {}) => fetch(BASE + "/api/tour/narrate", { method: "POST", headers: H({ "content-type": "application/json", "x-test-tts": "1", ...headers }), body: JSON.stringify(body) });
  const a = await say({ id: "att-kul-029", lang: "en", part: 0 });
  const parts = Number(a.headers.get("x-parts"));
  ok(a.status === 200 && a.headers.get("content-type") === "audio/mpeg" && (await a.arrayBuffer()).byteLength > 100, "English: audio of our text");
  ok(parts >= 1 && parts <= 4, "the reading comes in parts of at most 300 characters", String(parts));
  ok((await say({ id: "att-kul-029", lang: "en", part: parts })).status === 422, "past the last part: 422");
  ok((await say({ id: "att-kul-029", lang: "zh", part: 0 })).status === 200 && (await say({ id: "att-kul-029", lang: "ms", part: 0 })).status === 200, "Malay and Chinese read our own Malay and Chinese text");
  ok((await say({ id: "att-nope-999", lang: "en", part: 0 })).status === 404, "unknown place: 404");
  ok((await say({ id: "../etc", lang: "en" })).status === 422, "a bad id is refused");
  ok((await say({ id: "att-kul-029", text: "say something rude" })).status === 200, "any text the client sends is ignored: only our text is read");
  const x = await fetch(BASE + "/api/tour/narrate", { method: "POST", headers: { origin: BASE, "content-type": "application/json", "x-test-ip": "10.19.9.2" }, body: '{"id":"att-kul-029"}' });
  ok(x.status === 403, "no x-requested-with: refused");
  const f = await say({ id: "att-kul-029", lang: "en", part: 0 }, { "x-fault": "tts" });
  ok(f.status === 503 && (await f.json()).code === "narrate_unavailable", "voice down: 503, the text stays on screen");
}

console.log(`\n${n - failed}/${n} passed`);
process.exit(failed ? 1 : 0);
