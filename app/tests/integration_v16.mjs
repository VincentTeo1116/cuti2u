// Hardening from the 5 Dec 2026 technical assessment (docs/TECHNICAL_ASSESSMENT.md):
//  S1 creating a share link needs the human pass (guests) or a sign-in, so bots cannot publish fake answers on the cuti2u domain
//  S2 every response the worker builds carries HSTS and the same Content-Security-Policy as the static files
//  S3 the admin stats route and the share lookups are rate limited
// Needs `wrangler dev` running with APP_ENV=test. Run: npm run test:integration:v16
const BASE = process.env.BASE || "http://127.0.0.1:8787";
let n = 0, failed = 0, seq = 0;
const ok = (c, name, extra = "") => { n++; if (!c) { failed++; console.log("  FAIL", name, extra); } else console.log("  ok  ", name); };
const ip = () => "10.16." + Math.floor(++seq / 250) + "." + (seq % 250);
const H = (extra = {}) => ({ "content-type": "application/json", "x-test-ip": ip(), ...extra });
const ENF = { "x-turnstile-enforce": "1" };
const SHARE = { title: "Melaka day", messages: [{ role: "user", content: "1 day in Melaka" }, { role: "assistant", content: "Start at A Famosa." }] };
const share = (headers) => fetch(BASE + "/api/share", { method: "POST", headers: H(headers), body: JSON.stringify(SHARE) });

console.log("== S1: share links need the human pass or a sign-in ==");
{
  const r = await share(ENF); const j = await r.json().catch(() => ({}));
  ok(r.status === 403 && j.code === "human_check_required", "a guest without the pass cannot create a link", r.status + " " + j.code);
  const forged = await share({ ...ENF, cookie: "cuti2u_hp=" + (Math.floor(Date.now() / 1000) + 1800) + "." + "a".repeat(64) });
  ok(forged.status === 403, "a forged pass is refused");
  const login = await fetch(BASE + "/api/auth/test-login", { method: "POST", headers: H({ "x-requested-with": "cuti2u" }), body: JSON.stringify({ sub: "share" + Date.now() }) });
  const cookie = (login.headers.get("set-cookie") || "").split(";")[0];
  const signed = await share({ ...ENF, cookie });
  ok(signed.status === 201, "a signed-in user can create a link without the human check", String(signed.status));
  const free = await share({});
  ok(free.status === 201, "without enforcement (test mode default) sharing is unchanged");
  const page = await (await fetch(BASE + "/s/" + (await free.json()).id)).text();
  ok(/Shared by a cuti2u user/.test(page), "the share page says a user shared it and cuti2u did not check this copy");
}

console.log("== S2: HSTS and CSP on pages the worker builds ==");
{
  const id = (await (await share({})).json()).id;
  for (const p of ["/s/" + id, "/api/health", "/api/share/" + id]) {
    const r = await fetch(BASE + p, { headers: { "x-test-ip": ip() } });
    ok(/max-age=31536000/.test(r.headers.get("strict-transport-security") || ""), p + ": HSTS");
    ok(/frame-ancestors 'none'/.test(r.headers.get("content-security-policy") || "") && /script-src 'self' https:\/\/challenges\.cloudflare\.com;/.test(r.headers.get("content-security-policy") || ""), p + ": CSP without inline scripts");
  }
}

console.log("== S3: rate limits on admin stats and share lookups ==");
{
  const one = ip();
  let last = 0;
  for (let i = 0; i < 25; i++) last = (await fetch(BASE + "/api/stats", { headers: { "x-test-ip": one, authorization: "Bearer wrong-" + i } })).status;
  ok(last === 429, "guessing the admin token is rate limited (429)", String(last));
  const two = ip(); let limited = false;
  for (let i = 0; i < 70 && !limited; i++) limited = (await fetch(BASE + "/api/share/AAAAAAAAA" + (i % 10), { headers: { "x-test-ip": two } })).status === 429;
  ok(limited, "probing share ids is rate limited (429)");
  const three = ip(); limited = false;
  for (let i = 0; i < 70 && !limited; i++) limited = (await fetch(BASE + "/api/trip-share/AAAAAAAAA" + (i % 10), { headers: { "x-test-ip": three } })).status === 429;
  ok(limited, "probing trip-share ids is rate limited (429)");
}

console.log(`\n${n - failed}/${n} passed`);
process.exit(failed ? 1 : 0);
