// Open items from the 5 Dec 2026 technical assessment (docs/TECHNICAL_ASSESSMENT.md):
//  P1 shared links can be listed and deleted by their creator, and go with the account
//  P2 the daily retention run deletes old logs/feedback and expired links (needs `wrangler dev --test-scheduled`)
// Needs `wrangler dev --test-scheduled` running with APP_ENV=test and migrations/006 applied locally. Run: npm run test:integration:v17
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const WRANGLER = fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url));
const BASE = process.env.BASE || "http://127.0.0.1:8787";
// the d1 commands below take seconds, so a pooled connection may have been closed by the server: retry on a fresh one
const rawFetch = globalThis.fetch;
globalThis.fetch = async (...a) => { for (let i = 0; ; i++) { try { return await rawFetch(...a); } catch (e) { if (i >= 2) throw e; await new Promise((r) => setTimeout(r, 400)); } } };
let n = 0, failed = 0, seq = 0;
const ok = (c, name, extra = "") => { n++; if (!c) { failed++; console.log("  FAIL", name, extra); } else console.log("  ok  ", name); };
const r8 = () => Math.floor(Math.random() * 250) + 1;
const ip = () => (++seq, `10.${r8()}.${r8()}.${r8()}`); // random per call, so back-to-back runs do not hit the per-IP limits of the previous run
const W = { "x-requested-with": "cuti2u" };
const H = (extra = {}) => ({ "content-type": "application/json", "x-test-ip": ip(), ...extra });
const SHARE = (title) => ({ title, messages: [{ role: "user", content: "1 day in Ipoh" }, { role: "assistant", content: "Start at Concubine Lane." }] });
const share = async (title, headers = {}) => { const r = await fetch(BASE + "/api/share", { method: "POST", headers: H(headers), body: JSON.stringify(SHARE(title)) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const del = (path, headers = {}) => fetch(BASE + path, { method: "DELETE", headers: { "x-test-ip": ip(), ...W, ...headers } });
const get = (path, headers = {}) => fetch(BASE + path, { headers: { "x-test-ip": ip(), ...headers } });
const login = async (sub) => {
  const r = await fetch(BASE + "/api/auth/test-login", { method: "POST", headers: H(W), body: JSON.stringify({ sub }) });
  return (r.headers.get("set-cookie") || "").split(";")[0];
};
const sql = (q) => JSON.parse(execFileSync(process.execPath, [WRANGLER, "d1", "execute", "cuti2u", "--local", "--json", "--command", q], { encoding: "utf8" }))[0].results;

console.log("== P1: a guest deletes their own chat link with the delete key ==");
{
  const s = await share("Guest link");
  ok(s.status === 201 && /^[A-Za-z0-9]{24}$/.test(s.delete_key || ""), "creating a link returns a delete key", JSON.stringify(s).slice(0, 120));
  ok((await get("/api/share/" + s.id)).status === 200, "the link opens");
  ok((await del("/api/share/" + s.id)).status === 404, "no key and not signed in: refused (404, same as a missing link)");
  ok((await del("/api/share/" + s.id, { "x-delete-key": "x".repeat(24) })).status === 404, "a wrong key: refused");
  const other = await share("Someone else");
  ok((await del("/api/share/" + other.id, { "x-delete-key": s.delete_key })).status === 404, "my key does not delete someone else's link");
  ok((await fetch(BASE + "/api/share/" + s.id, { method: "DELETE", headers: { "x-test-ip": ip(), "x-delete-key": s.delete_key } })).status === 403, "without the CSRF header: refused");
  ok((await del("/api/share/" + s.id, { "x-delete-key": s.delete_key, origin: "https://evil.example" })).status === 403, "from another site: refused");
  ok((await del("/api/share/" + s.id, { "x-delete-key": s.delete_key })).status === 200, "the right key deletes it");
  ok((await get("/api/share/" + s.id)).status === 404, "the link no longer opens");
  ok((await del("/api/share/" + s.id, { "x-delete-key": s.delete_key })).status === 404, "deleting twice: 404");
  ok((await get("/api/share/" + other.id)).status === 200, "the other link still opens");
  ok((await del("/api/share/bad!id", { "x-delete-key": s.delete_key })).status === 404, "a malformed id: 404");
  ok((await fetch(BASE + "/api/share/" + other.id, { method: "PUT", headers: { "x-test-ip": ip() } })).status === 405, "other methods: 405");
}

console.log("== P1: a signed-in user lists and deletes chat and trip links ==");
const sub = "shares" + Date.now();
const me = await login(sub);
const stranger = await login("stranger" + Date.now());
let tripLink, chatLink;
{
  chatLink = await share("My Ipoh day", { cookie: me });
  ok(chatLink.status === 201, "signed-in user creates a chat link");
  const trip = await (await fetch(BASE + "/api/trips", { method: "POST", headers: H({ ...W, cookie: me }), body: JSON.stringify({ name: "Penang weekend" }) })).json();
  const ts = await fetch(BASE + `/api/trips/${trip.id || trip.trip?.id}/share`, { method: "POST", headers: H({ ...W, cookie: me }), body: "{}" });
  tripLink = await ts.json();
  ok(ts.status === 201, "signed-in user creates a trip link", String(ts.status));
  const list = await (await get("/api/me/shares", { cookie: me })).json();
  ok(list.chats?.some((c) => c.id === chatLink.id && c.title === "My Ipoh day" && c.expires_at), "the list has the chat link with its title and expiry", JSON.stringify(list).slice(0, 200));
  ok(list.trips?.some((c) => c.id === tripLink.id && c.title === "Penang weekend"), "the list has the trip link with the trip name");
  ok(!JSON.stringify(list).includes("key_hash") && !JSON.stringify(list).includes("delete_key"), "the list never returns keys");
  const theirs = await (await get("/api/me/shares", { cookie: stranger })).json();
  ok(!theirs.chats.some((c) => c.id === chatLink.id) && !theirs.trips.some((c) => c.id === tripLink.id), "another user does not see them");
  ok((await get("/api/me/shares")).status === 401, "the list needs a sign-in");
  ok((await del("/api/share/" + chatLink.id, { cookie: stranger })).status === 404, "another user cannot delete my chat link");
  ok((await del("/api/trip-share/" + tripLink.id, { cookie: stranger })).status === 404, "another user cannot delete my trip link");
  ok((await del("/api/trip-share/" + tripLink.id)).status === 401, "deleting a trip link needs a sign-in");
  ok((await del("/api/trip-share/" + tripLink.id, { cookie: me })).status === 200, "the owner deletes the trip link");
  ok((await get("/api/trip-share/" + tripLink.id)).status === 404, "the trip link no longer opens");
  ok((await del("/api/share/" + chatLink.id, { cookie: me })).status === 200, "the owner deletes the chat link by account (no key needed)");
  ok((await get("/api/share/" + chatLink.id)).status === 404, "the chat link no longer opens");
}

console.log("== P1: deleting the account removes chat links too ==");
{
  const acct = await login("leaver" + Date.now());
  const s = await share("Before I leave", { cookie: acct });
  ok((await get("/api/share/" + s.id)).status === 200, "the link works while the account exists");
  const d = await del("/api/me", { cookie: acct });
  ok(d.status === 200, "account deleted");
  ok((await get("/api/share/" + s.id)).status === 404, "...and its chat link is gone");
  ok(sql(`SELECT COUNT(*) AS n FROM share_owners WHERE share_id = '${s.id}'`)[0].n === 0, "...and its owner row");
}

console.log("== P2: the daily retention run ==");
{
  for (const q of ["DELETE FROM share_owners WHERE share_id = 'v17Expired'", "DELETE FROM shares WHERE id = 'v17Expired'", "DELETE FROM feedback WHERE request_id LIKE 'v17-%'", "DELETE FROM usage_log WHERE request_id LIKE 'v17-%'"]) sql(q); // a crashed earlier run may have left seeds
  const keep = await share("Fresh link");
  sql("INSERT INTO feedback (request_id, rating, ts) VALUES ('v17-old', 'up', datetime('now','-120 days')), ('v17-new', 'up', datetime('now','-5 days'))");
  sql("INSERT INTO usage_log (session, intent, status, request_id, ts) VALUES ('v17', 'food', 'ok', 'v17-old', datetime('now','-91 days')), ('v17', 'food', 'ok', 'v17-new', datetime('now','-89 days'))");
  sql("INSERT INTO shares (id, data, expires_at) VALUES ('v17Expired', '{}', datetime('now','-1 day'))");
  sql("INSERT INTO share_owners (share_id, key_hash) VALUES ('v17Expired', 'x')");
  const r = await fetch(BASE + "/cdn-cgi/handler/scheduled?cron=0+19+*+*+*"); // wrangler 4.17x local trigger (needs --test-scheduled)
  ok(r.ok, "the scheduled handler runs", String(r.status));
  await new Promise((res) => setTimeout(res, 1500));
  const fb = sql("SELECT request_id FROM feedback WHERE request_id LIKE 'v17-%'").map((x) => x.request_id);
  ok(!fb.includes("v17-old") && fb.includes("v17-new"), "feedback older than 90 days is deleted, newer kept", fb.join(","));
  const ul = sql("SELECT request_id FROM usage_log WHERE request_id LIKE 'v17-%'").map((x) => x.request_id);
  ok(!ul.includes("v17-old") && ul.includes("v17-new"), "usage logs older than 90 days are deleted, newer kept", ul.join(","));
  ok(sql("SELECT COUNT(*) AS n FROM shares WHERE id = 'v17Expired'")[0].n === 0 && sql("SELECT COUNT(*) AS n FROM share_owners WHERE share_id = 'v17Expired'")[0].n === 0, "expired links and their owner rows are deleted");
  const kept = await get("/api/share/" + keep.id);
  ok(kept.status === 200, "live links are kept", keep.status + " " + kept.status + " " + (await kept.text()).slice(0, 120));
  sql("DELETE FROM feedback WHERE request_id LIKE 'v17-%'"); sql("DELETE FROM usage_log WHERE request_id LIKE 'v17-%'");
}

console.log(`\n${n - failed}/${n} passed`);
process.exit(failed ? 1 : 0);
