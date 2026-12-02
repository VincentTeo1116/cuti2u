// Integration tests for UI-v2 backend features: trace events, share, feedback.
// Needs `wrangler dev` running with APP_ENV=test.   Run: npm run test:integration:v2
const BASE = process.env.BASE || "http://127.0.0.1:8787";
let n = 0, failed = 0;
const ok = (c, name, extra = "") => { n++; if (!c) { failed++; console.log("  FAIL", name, extra); } else console.log("  ok  ", name); };
let seq = 0;
const ip = () => "10.6." + Math.floor(++seq / 250) + "." + (seq % 250);
const jh = (extra = {}) => ({ "content-type": "application/json", "x-test-ip": ip(), ...extra });

async function chat(message) {
  const res = await fetch(BASE + "/api/chat", { method: "POST", headers: jh(), body: JSON.stringify({ message, session: "v2-" + seq }) });
  const text = await res.text();
  return text.split("\n\n").filter(Boolean).map((b) => {
    const ev = /^event: (\w+)/.exec(b)?.[1];
    let d = {}; try { d = JSON.parse(b.split("\n").find((l) => l.startsWith("data:")).slice(5)); } catch { /* ignore */ }
    return { ev, d };
  });
}
const post = (path, body, headers) => fetch(BASE + path, { method: "POST", headers: jh(headers), body: JSON.stringify(body) });

console.log("== trace events ==");
{
  const ev = await chat("halal lunch in Melaka");
  const steps = ev.filter((e) => e.ev === "trace").map((e) => e.d.step + ":" + e.d.status);
  ok(["understand:done", "search:done", "rerank:done", "generate:done"].every((s) => steps.includes(s)), "all four steps report done", steps.join(","));
  const gen = ev.find((e) => e.ev === "trace" && e.d.step === "generate" && e.d.status === "start")?.d;
  ok(gen && gen.prompt && gen.prompt_chars > 0, "generate step exposes the prompt");
  ok(ev.find((e) => e.ev === "trace" && e.d.step === "understand" && e.d.status === "done")?.d.system, "understand step exposes its system prompt");
  const hi = await chat("hello");
  ok(hi.some((e) => e.ev === "trace" && e.d.step === "shortcut") && !hi.some((e) => e.d.step === "search"), "small talk = shortcut step, no search");
  ok(ev.at(-1).ev === "done", "stream ends with done");
}

console.log("== share ==");
{
  const msgs = [{ role: "user", content: "hi" }, { role: "assistant", content: "hello <b>x</b>" }];
  const mk = await post("/api/share", { title: "T", messages: msgs });
  const mkj = await mk.json();
  ok(mk.status === 201 && /^[A-Za-z0-9]{10}$/.test(mkj.id) && mkj.expires_in_days === 30, "POST /api/share -> 201, 10-char id, 30 days", JSON.stringify(mkj));
  const get = await fetch(BASE + "/api/share/" + mkj.id);
  const gj = await get.json();
  ok(get.status === 200 && gj.messages.length === 2 && get.headers.get("x-robots-tag")?.includes("noindex"), "GET snapshot with noindex header");
  ok((await fetch(BASE + "/api/share/Zz9Zz9Zz9Z")).status === 404, "unknown id -> 404");
  ok((await fetch(BASE + "/s/short")).status === 404, "malformed /s/ id -> 404");
  ok((await fetch(BASE + "/s/" + mkj.id)).status === 200, "/s/:id serves the viewer");
  const keep = await (await post("/api/share", { title: "T", messages: [{ role: "user", content: "x" }, { role: "assistant", content: "y".repeat(6000) }] })).json();
  ok((await (await fetch(BASE + "/api/share/" + keep.id)).json()).messages[1].content.length === 6000, "a 6000-char answer is stored whole");
  ok((await post("/api/share", { title: "T", messages: Array.from({ length: 21 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: "m" })) })).status === 413, "21 messages -> 413");
  ok((await post("/api/share", { title: "T", messages: [{ role: "user", content: "x" }] })).status === 422, "no assistant message -> 422");
  ok((await post("/api/share", { title: "T", messages: [{ role: "user", content: "x" }, { role: "assistant", content: "y".repeat(8001) }] })).status === 413, "over-long message is rejected (413), never silently cut");
  ok((await post("/api/share", { title: "T", messages: msgs }, { Origin: "https://evil.example" })).status === 403, "foreign Origin -> 403");
  let limited = 0; const fixed = "10.6.99.99";
  for (let i = 0; i < 8; i++) { const r = await fetch(BASE + "/api/share", { method: "POST", headers: { "content-type": "application/json", "x-test-ip": fixed }, body: JSON.stringify({ title: "T", messages: msgs }) }); if (r.status === 429) limited++; }
  ok(limited >= 1, "share creation is rate limited (5/min per client)", "429s: " + limited);
}

console.log("== feedback ==");
{
  const r = await post("/api/feedback", { request_id: "abcdef012345", rating: "up" });
  ok(r.status >= 200 && r.status < 300, "valid feedback accepted", r.status);
  ok((await post("/api/feedback", { request_id: "'; DROP TABLE x;--", rating: "up" })).status === 422, "malformed request_id -> 422");
  ok((await post("/api/feedback", { request_id: "abcdef012345", rating: "meh" })).status === 422, "unknown rating -> 422");
}

console.log("== whereami ==");
{
  const kl = await (await post("/api/whereami", { lat: 3.1478, lng: 101.6953 })).json();
  ok(kl.in_malaysia_box === true && kl.nearest.length > 0 && kl.nearest[0].dist_km < 10, "KL coordinates match places in KL", JSON.stringify(kl.nearest?.[0]));
  const lon = await (await post("/api/whereami", { lat: 51.5, lng: -0.12 })).json();
  ok(lon.in_malaysia_box === false && lon.nearest.length === 0 && lon.region === null, "London is flagged as outside Malaysia");
  const sea = await (await post("/api/whereami", { lat: 4.0, lng: 108.5 })).json();
  ok(sea.city === null, "open sea inside the box returns no city", JSON.stringify(sea));
  ok((await post("/api/whereami", { lat: "abc", lng: 1 })).status === 422, "non-numeric coordinates -> 422");
  ok((await post("/api/whereami", { lat: 999, lng: 1 })).status === 422, "impossible latitude -> 422");
  ok((await post("/api/whereami", { lat: 3, lng: 101 }, { Origin: "https://evil.example" })).status === 403, "foreign Origin -> 403");
  ok((await fetch(BASE + "/api/whereami")).status === 405, "GET -> 405");
}

console.log(`\n${n - failed}/${n} passed`);
process.exit(failed ? 1 : 0);
