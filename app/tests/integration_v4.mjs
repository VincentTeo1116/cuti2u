// Turnstile gate against the running Worker (APP_ENV=test, enforcement requested per request with x-turnstile-enforce: 1).
// Makes one REAL call to Cloudflare siteverify with an invalid token; that call proves the stored secret is accepted.
const BASE = process.env.BASE || "http://127.0.0.1:8787";
let n = 0, failed = 0, seq = 0;
const ok = (c, name, extra = "") => { n++; if (!c) { failed++; console.log("  FAIL", name, extra); } else console.log("  ok  ", name); };
const ip = () => "10.4." + Math.floor(++seq / 250) + "." + (seq % 250);
const H = (extra = {}) => ({ "content-type": "application/json", "x-test-ip": ip(), ...extra });
const ENF = { "x-turnstile-enforce": "1" };
const chat = (headers) => fetch(BASE + "/api/chat", { method: "POST", headers: H(headers), body: JSON.stringify({ message: "hello", session: "ts-" + seq }) });

console.log("== gate on /api/chat ==");
{
  const r = await chat(ENF); const j = await r.json().catch(() => ({}));
  ok(r.status === 403 && j.code === "human_check_required", "a guest without a pass is refused (403 human_check_required)", r.status + " " + JSON.stringify(j).slice(0, 100));
  const forged = await chat({ ...ENF, cookie: "cuti2u_hp=" + (Math.floor(Date.now() / 1000) + 1800) + "." + "a".repeat(64) });
  ok(forged.status === 403, "a forged pass cookie is refused");
  const expired = await chat({ ...ENF, cookie: "cuti2u_hp=1000000000." + "b".repeat(64) });
  ok(expired.status === 403, "an expired-looking pass cookie is refused");
  const free = await chat({});
  ok(free.status === 200 && (await free.text()).includes("event: done"), "without enforcement (test mode default) chat is unchanged");
}

console.log("== /api/me tells the page whether to run the widget ==");
{
  const g = await (await fetch(BASE + "/api/me", { headers: H(ENF) })).json();
  ok(g.human_required === true && /^0x[A-Za-z0-9_-]{10,}$/.test(g.turnstile_sitekey || ""), "guest: human_required + the public sitekey", JSON.stringify(g).slice(0, 120));
  ok(!JSON.stringify(g).includes("secret"), "the response carries no secret");
  const off = await (await fetch(BASE + "/api/me", { headers: H() })).json();
  ok(off.human_required === false && off.turnstile_sitekey === undefined, "no enforcement: widget not requested");
}

console.log("== /api/human: real siteverify call ==");
{
  const r = await fetch(BASE + "/api/human", { method: "POST", headers: H(ENF), body: JSON.stringify({ token: "not-a-real-token" }) });
  const j = await r.json();
  ok(r.status === 403 && j.code === "human_check_failed", "an invalid token is refused", r.status + " " + JSON.stringify(j));
  ok(!r.headers.get("set-cookie"), "...and no pass cookie is issued");
  ok(Array.isArray(j.error_codes) && j.error_codes.includes("invalid-input-response"), "Cloudflare says the TOKEN is invalid", JSON.stringify(j.error_codes));
  ok(!(j.error_codes || []).includes("invalid-input-secret"), "Cloudflare did NOT say the secret is invalid (the stored secret is accepted)", JSON.stringify(j.error_codes));
  ok((await fetch(BASE + "/api/human", { method: "POST", headers: H(ENF), body: JSON.stringify({}) })).status === 403, "a missing token is refused");
  ok((await fetch(BASE + "/api/human", { method: "POST", headers: H(ENF), body: JSON.stringify({ token: "x".repeat(3000) }) })).status === 403, "an oversized token is refused");
  ok((await fetch(BASE + "/api/human", { method: "POST", headers: { "x-test-ip": ip(), ...ENF }, body: "token=x" })).status === 415, "a non-JSON body is refused (415)");
  ok((await fetch(BASE + "/api/human", { method: "GET", headers: H(ENF) })).status === 405, "GET is not allowed");
  const off = await fetch(BASE + "/api/human", { method: "POST", headers: H(), body: JSON.stringify({ token: "x" }) });
  ok(off.status === 200 && (await off.json()).skipped === true, "without enforcement the endpoint is a harmless no-op");
  const evil = await fetch(BASE + "/api/human", { method: "POST", headers: H({ ...ENF, origin: "https://evil.example" }), body: JSON.stringify({ token: "x" }) });
  ok(evil.status === 403, "another origin is refused");
}

console.log("== signed-in users skip the check ==");
{
  const login = await fetch(BASE + "/api/auth/test-login", { method: "POST", headers: H({ "x-requested-with": "cuti2u" }), body: JSON.stringify({ sub: "ts-" + Date.now().toString(36) }) });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const r = await chat({ ...ENF, cookie });
  ok(r.status === 200, "a signed-in user is not asked for a pass even when enforcement is on", String(r.status));
  const me = await (await fetch(BASE + "/api/me", { headers: H({ ...ENF, cookie }) })).json();
  ok(me.signed_in === true && !me.human_required, "/api/me says no human check needed");
}

console.log("== rate limit on /api/human ==");
{
  const same = { "content-type": "application/json", "x-test-ip": "10.4.250.250", ...ENF };
  let last; for (let i = 0; i < 14; i++) last = (await fetch(BASE + "/api/human", { method: "POST", headers: same, body: JSON.stringify({ token: "x" }) })).status;
  ok(last === 429, "repeated attempts from one client are rate limited (429)", String(last));
}

console.log(`\n${n - failed}/${n} passed`);
process.exit(failed ? 1 : 0);
