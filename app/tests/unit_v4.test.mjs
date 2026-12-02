// Unit tests for Turnstile verification and the human-pass cookie (R30). Cloudflare is replaced by a fake fetch.
import test from "node:test";
import assert from "node:assert/strict";
import { verifyToken, makePass, passValid, enforcing, ACTION } from "../src/lib/turnstile.js";

const env = { TURNSTILE_SECRET: "test-secret-value", TURNSTILE_SITEKEY: "0xKEY" };
const reply = (body, ok = true) => async () => ({ ok, json: async () => body });
const good = { success: true, action: ACTION, hostname: "cuti2u.example.dev", "error-codes": [] };
const call = (body, e = env, ok = true) => verifyToken(e, "tok123", { ip: "1.2.3.4", host: "cuti2u.example.dev", fetchFn: reply(body, ok) });

test("siteverify: success + right action + right hostname is accepted", async () => assert.equal((await call(good)).ok, true));
test("siteverify: success:false is rejected and the codes are reported", async () => {
  const r = await call({ success: false, "error-codes": ["timeout-or-duplicate"] });
  assert.equal(r.ok, false); assert.equal(r.reason, "rejected"); assert.deepEqual(r.codes, ["timeout-or-duplicate"]);
});
test("siteverify: a token for a different action is rejected", async () => assert.equal((await call({ ...good, action: "login" })).reason, "wrong_action"));
test("siteverify: a missing action is rejected too", async () => assert.equal((await call({ ...good, action: undefined })).reason, "wrong_action"));
test("siteverify: a token minted for another hostname is rejected", async () => assert.equal((await call({ ...good, hostname: "evil.example" })).reason, "wrong_hostname"));
test("siteverify: localhost is refused in production but accepted in test mode", async () => {
  assert.equal((await call({ ...good, hostname: "localhost" })).reason, "wrong_hostname");
  assert.equal((await call({ ...good, hostname: "localhost" }, { ...env, APP_ENV: "test" })).ok, true);
  assert.equal((await call({ ...good, hostname: "127.0.0.1" }, { ...env, APP_ENV: "test" })).ok, true);
});
test("siteverify fails CLOSED: network error, non-200 and timeouts are 'unavailable', never ok", async () => {
  const boom = await verifyToken(env, "t", { host: "h", fetchFn: async () => { throw new Error("down"); } });
  assert.deepEqual([boom.ok, boom.reason], [false, "unavailable"]);
  assert.equal((await call(good, env, false)).reason, "unavailable");
  const garbage = await verifyToken(env, "t", { host: "h", fetchFn: async () => ({ ok: true, json: async () => { throw new Error("not json"); } }) });
  assert.equal(garbage.ok, false);
});
test("siteverify: success must be exactly true (truthy strings do not count)", async () => {
  assert.equal((await call({ ...good, success: "true" })).ok, false);
  assert.equal((await call({ ...good, success: 1 })).ok, false);
});
test("siteverify: empty, non-string and oversized tokens are rejected before any network call", async () => {
  let calls = 0; const f = async () => { calls++; return { ok: true, json: async () => good }; };
  for (const t of ["", null, undefined, 5, "x".repeat(2049)]) assert.equal((await verifyToken(env, t, { host: "h", fetchFn: f })).reason, "bad_token");
  assert.equal(calls, 0);
});
test("siteverify sends the secret and token to Cloudflare, as JSON, and nothing else sensitive", async () => {
  let seen; await verifyToken(env, "tok123", { ip: "9.9.9.9", host: "cuti2u.example.dev", fetchFn: async (url, init) => { seen = { url, init }; return { ok: true, json: async () => good }; } });
  assert.equal(seen.url, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
  const b = JSON.parse(seen.init.body);
  assert.deepEqual(Object.keys(b).sort(), ["remoteip", "response", "secret"]);
  assert.equal(b.response, "tok123"); assert.equal(b.remoteip, "9.9.9.9");
});

test("human pass: valid, expired, tampered and forged values", async () => {
  const now = Date.now();
  const p = await makePass(env, now);
  assert.equal(await passValid(env, p, now + 1000), true);
  assert.equal(await passValid(env, p, now + 31 * 60 * 1000), false, "expired");
  const [exp, mac] = p.split(".");
  assert.equal(await passValid(env, `${Number(exp) + 3600}.${mac}`, now), false, "expiry extended by hand");
  assert.equal(await passValid(env, `${exp}.${"0".repeat(64)}`, now), false, "wrong mac");
  assert.equal(await passValid({ ...env, TURNSTILE_SECRET: "another-secret" }, p, now), false, "pass from a different secret");
  for (const bad of [null, "", "abc", "1.2", `${exp}.xyz`]) assert.equal(await passValid(env, bad, now), false);
});

test("enforcing(): needs both keys; test mode only on explicit opt-in", () => {
  const req = (h = {}) => ({ headers: { get: (k) => h[k] ?? null } });
  assert.equal(enforcing(req(), env), true);
  assert.equal(enforcing(req(), { TURNSTILE_SITEKEY: "k" }), false);
  assert.equal(enforcing(req(), { TURNSTILE_SECRET: "s" }), false);
  assert.equal(enforcing(req(), { ...env, APP_ENV: "test" }), false);
  assert.equal(enforcing(req({ "x-turnstile-enforce": "1" }), { ...env, APP_ENV: "test" }), true);
  assert.equal(enforcing(req({ "x-turnstile-enforce": "1" }), env), true);
});
