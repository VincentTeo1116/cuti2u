// Integration tests for setup profile, travel style and language rules (R31-R34).
// Needs `wrangler dev` running with APP_ENV=test.   Run: npm run test:integration:v5
// Asserts structure and safety only, never answer wording (the AI may be flaky).
const BASE = process.env.BASE || "http://127.0.0.1:8787";
let n = 0, failed = 0;
const ok = (c, name, extra = "") => { n++; if (!c) { failed++; console.log("  FAIL", name, extra); } else console.log("  ok  ", name); };
let seq = 0;
const ip = () => "10.11." + Math.floor(++seq / 250) + "." + (seq % 250);
const HALAL_OK = ["jakim_certified", "muslim_owned", "unknown", "pork_free"]; // never non_halal for a halal user

class Client {
  constructor(sub) { this.sub = sub; this.cookie = ""; }
  async call(method, path, body) {
    const h = { "x-test-ip": ip() };
    if (this.cookie) h.cookie = this.cookie;
    if (body !== undefined) h["content-type"] = "application/json";
    if (method !== "GET") h["x-requested-with"] = "cuti2u";
    const res = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = res.headers.get("set-cookie");
    if (sc) this.cookie = sc.split(";")[0];
    let json = null; try { json = await res.json(); } catch { /* not json */ }
    return { status: res.status, json };
  }
  login() { return this.call("POST", "/api/auth/test-login", { sub: this.sub, name: "Tester " + this.sub }); }
}

async function chat(message, profile) {
  let res, text;
  for (let attempt = 0; attempt < 2; attempt++) { // one retry: the local dev server sometimes drops a stream
    try {
      res = await fetch(BASE + "/api/chat", { method: "POST", headers: { "content-type": "application/json", "x-test-ip": ip() }, body: JSON.stringify({ message, profile, session: "v5-" + seq }) });
      text = await res.text();
      break;
    } catch (e) { if (attempt) throw e; }
  }
  const events = text.split("\n\n").filter(Boolean).map((b) => {
    const ev = /^event: (\w+)/.exec(b)?.[1];
    let d = {}; try { d = JSON.parse(b.split("\n").find((l) => l.startsWith("data:")).slice(5)); } catch { /* ignore */ }
    return { ev, d };
  });
  return { status: res.status, events, meta: events.find((e) => e.ev === "meta")?.d, trace: (step) => events.find((e) => e.ev === "trace" && e.d.step === step && e.d.status === "done")?.d };
}

const quietNature = { pace: -1, social: -1, nature: 1, adventure: -1, spend: -1, food: -1, plan: -1 };
const livelyCity = { pace: 1, social: 1, nature: -1, adventure: 1, spend: 1, food: 1, plan: 1 };
const A = new Client("v5-" + Date.now().toString(36));

console.log("== profile round trip ==");
{
  ok((await A.login()).status === 200, "test login");
  const first = await A.call("GET", "/api/me");
  ok(first.json?.profile?.lang === null && first.json.profile.name === "" && first.json.profile.style === null && first.json.profile.use_style === true && first.json.profile.setup === null, "a new user has the default new fields", JSON.stringify(first.json?.profile));
  const put = await A.call("PUT", "/api/me/profile", { halal: true, vegetarian: false, allergens: ["peanut"], lang: "ms", name: "Aisyah", style: { pace: -0.456, social: 0.5, bogus: 1 }, use_style: true, setup: "done" });
  const p = put.json?.profile;
  ok(put.status === 200 && p.lang === "ms" && p.name === "Aisyah" && p.setup === "done" && p.halal === true && p.allergens[0] === "peanut", "PUT stores the new fields", JSON.stringify(put.json));
  ok(p.style.pace === -0.46 && p.style.social === 0.5 && p.style.nature === 0 && !("bogus" in p.style), "style rounded to 2 decimals, unknown keys dropped, missing = 0", JSON.stringify(p.style));
  const me = await A.call("GET", "/api/me");
  ok(JSON.stringify(me.json.profile) === JSON.stringify(p), "GET /api/me returns exactly what was stored");
  const gp = await A.call("GET", "/api/me/profile");
  ok(JSON.stringify(gp.json.profile) === JSON.stringify(p), "GET /api/me/profile returns the same");
}

console.log("== hostile input is sanitised ==");
{
  const put = await A.call("PUT", "/api/me/profile", { name: "<script>alert(1)</script>\u0000  Bob & \"Co\" 'x'" + "z".repeat(10000), lang: "<b>", setup: "hacked", style: { pace: "NaN", social: 99, nature: null, adventure: -50 }, use_style: "false" });
  const p = put.json?.profile;
  ok(put.status === 200, "hostile body still accepted (and cleaned)", String(put.status));
  ok(p && !/[<>&"'\u0000]/.test(p.name) && Array.from(p.name).length <= 30, "nickname has no markup characters and is at most 30 chars", p?.name);
  ok(p.lang === null && p.setup === null, "unknown lang / setup become null");
  ok(p.style.pace === 0 && p.style.social === 1 && p.style.adventure === -1 && p.style.nature === 0, "out-of-range numbers are clamped, strings and null ignored", JSON.stringify(p.style));
  ok(p.use_style === true, "use_style is false only when explicitly false");
  const f = await A.call("PUT", "/api/me/profile", { style: { pace: NaN }, use_style: false });
  ok(f.json.profile.style === null && f.json.profile.use_style === false, "no valid style key -> null; explicit use_style:false kept");
  const big = await A.call("PUT", "/api/me/profile", { name: "x".repeat(100000) });
  ok([200, 413, 422].includes(big.status), "a huge body is handled (not a 5xx)", String(big.status));
  const stored = await A.call("GET", "/api/me");
  ok(!/<script/i.test(JSON.stringify(stored.json.profile)), "nothing hostile comes back from /api/me");
  const anon = await new Client("anon").call("PUT", "/api/me/profile", { name: "x" });
  ok(anon.status === 401, "profile writes need sign-in");
}

console.log("== chat with style: filters still win ==");
{
  const halalProfile = (style) => ({ halal: true, allergens: [], vegetarian: false, lang: "en", style });
  for (const [label, style] of [["style null", null], ["quiet/budget/familiar style", quietNature], ["lively/treat/adventurous style", livelyCity]]) {
    const r = await chat("halal lunch in Melaka", halalProfile(style));
    const items = r.meta?.cards?.items || [];
    ok(r.status === 200 && r.meta, label + ": chat works", String(r.status));
    ok(items.length > 0 && items.every((x) => HALAL_OK.includes(x.halal_status) && x.halal_status !== "non_halal"), label + ": every card is halal-OK", items.map((x) => x.halal_status).join(","));
    ok(items.every((x) => x.region === "MLK" || x.region === r.meta.query.region), label + ": region filter kept", items.map((x) => x.region).join(","));
    ok(r.events.at(-1).ev === "done", label + ": stream completes");
    const search = r.trace("search");
    ok(label.startsWith("style null") ? search?.style_applied === null : typeof search?.style_applied === "number", label + ": search step reports style_applied", JSON.stringify(search?.style_applied));
    const u = r.trace("understand");
    ok(u?.result?.style_used === (style !== null), label + ": understand step reports style_used", JSON.stringify(u?.result?.style_used));
  }
  // allergen filter also unaffected
  const al = await chat("lunch in Penang, I am allergic to peanuts", { halal: false, allergens: ["peanut"], style: livelyCity });
  const items = al.meta?.cards?.items || [];
  ok(items.length > 0 && items.every((x) => !(x.allergens_present || []).includes("peanut")), "allergen filter still holds with a style set", items.length + " cards");
  // use_style:false drops the style
  const off = await chat("halal lunch in Melaka", { halal: true, style: quietNature, use_style: false });
  ok(off.trace("understand")?.result?.style_used === false, "use_style:false -> style not used");
  // trip: pace changes the number of stops, never the filters
  const slow = await chat("2 day trip in Penang", { style: { ...quietNature, pace: -1 } });
  const fast = await chat("2 day trip in Penang", { style: { ...livelyCity, pace: 1 } });
  const count = (r) => (r.meta?.cards?.days || []).reduce((s, d) => s + d.stops.length, 0);
  ok(count(slow) > 0 && count(fast) > 0 && count(slow) <= 6 && count(fast) <= 10, "trip works with a slow and a fast pace and respects stop limits", count(slow) + " vs " + count(fast));
  ok(count(slow) <= count(fast), "a packed pace never gives fewer stops than a relaxed one", count(slow) + " vs " + count(fast));
  ok(typeof slow.trace("search")?.style_applied === "number", "trip search step reports style_applied");
}

console.log("== reply language ==");
{
  const amb = await chat("Penang", { lang: "ms" });
  ok(amb.meta?.query?.language === "ms", "ambiguous message + saved ms -> ms", amb.meta?.query?.language);
  ok(amb.trace("understand")?.result?.language === "ms", "understand trace exposes language ms");
  const en = await chat("what is the best food in Penang", { lang: "ms" });
  ok(en.meta?.query?.language === "en", "clear English overrides the saved ms", en.meta?.query?.language);
  const zh = await chat("槟城有什么好吃的", { lang: "ms" });
  ok(zh.meta?.query?.language === "zh", "Chinese text -> zh", zh.meta?.query?.language);
  const ms = await chat("cari makan sedap di Ipoh", { lang: "en" });
  ok(ms.meta?.query?.language === "ms", "Malay words -> ms", ms.meta?.query?.language);
  const bad = await chat("Penang", { lang: "klingon" });
  ok(bad.status === 200 && bad.meta?.query?.language === "en", "an invalid lang is ignored", bad.meta?.query?.language);
  const hi = await chat("hi", { lang: "ms" });
  ok(hi.meta?.query?.language === "ms", "small talk 'hi' with saved ms -> ms", hi.meta?.query?.language);
  const hiZh = await chat("你好", { lang: "ms" });
  ok(hiZh.meta?.query?.language === "zh", "small talk in Chinese stays zh");
  const nick = await chat("hi", { lang: "en", name: "Bob" });
  ok(!JSON.stringify(nick.events).includes("Bob"), "the nickname is not accepted into chat requests");
}

console.log(`\n${n - failed}/${n} passed`);
process.exit(failed ? 1 : 0);
