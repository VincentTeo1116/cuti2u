// Open items from the 5 Dec 2026 technical assessment (docs/TECHNICAL_ASSESSMENT.md):
//  S4 the human pass only works on the network it was earned on
//  P2 the quota hash uses a secret salt; old logs, feedback, links and sessions are purged daily
//  S5 each rate-limit class has its own Cloudflare binding
import { test } from "node:test";
import assert from "node:assert/strict";
import { makePass, passValid, clientKey } from "../src/lib/turnstile.js";
import { subjectHash, saltOf } from "../src/lib/voice/quota.js";
import { bindingFor, checkRate } from "../src/lib/guard.js";
import { purgeOld, RETENTION_DAYS } from "../src/lib/retention.js";
import fs from "node:fs";

const env = { TURNSTILE_SECRET: "unit-secret", TURNSTILE_SITEKEY: "0xKEY" };
const now = Date.UTC(2026, 11, 5, 4);

test("S4: a pass earned on one IP is refused on another", async () => {
  const p = await makePass(env, now, "203.0.113.7");
  assert.equal(await passValid(env, p, now + 1000, "203.0.113.7"), true);
  assert.equal(await passValid(env, p, now + 1000, "198.51.100.9"), false, "copied to another machine");
  assert.equal(await passValid(env, p, now + 1000, ""), false, "no IP at all");
  assert.equal(await passValid(env, p, now + 31 * 60 * 1000, "203.0.113.7"), false, "still expires after 30 minutes");
});

test("S4: IPv6 is keyed by its /64, so a privacy address change keeps the pass", async () => {
  const p = await makePass(env, now, "2001:db8:1:2:aaaa::1");
  assert.equal(await passValid(env, p, now, "2001:db8:1:2:bbbb:cccc::9"), true);
  assert.equal(await passValid(env, p, now, "2001:db8:1:3::1"), false, "another /64");
  assert.equal(clientKey("unknown"), "unknown");
  assert.equal(clientKey("10.0.0.1"), "10.0.0.1");
});

test("P2: the quota hash uses the HASH_SALT secret when set, the old salt otherwise", async () => {
  const a = await subjectHash(null, "203.0.113.7", {});
  assert.equal(a, await subjectHash(null, "203.0.113.7"), "no secret: unchanged from before");
  const b = await subjectHash(null, "203.0.113.7", { HASH_SALT: "s".repeat(32) });
  assert.notEqual(a, b, "the secret changes the hash");
  assert.equal(b, await subjectHash(null, "203.0.113.7", { HASH_SALT: "s".repeat(32) }), "stable for the same secret");
  assert.equal(saltOf({ HASH_SALT: "short" }), "cuti2u-voice-v1", "a too-short secret is ignored");
  assert.match(b, /^[a-f0-9]{12}$/);
});

test("P2: purgeOld removes old logs and feedback, expired links, sessions and sign-in states, and survives one failing step", async () => {
  const seen = [];
  const db = { prepare: (sql) => ({ run: async () => { seen.push(sql); if (/oauth_tx/.test(sql)) throw new Error("no table"); return { meta: { changes: 2 } }; } }) };
  const r = await purgeOld({ DB: db });
  assert.equal(RETENTION_DAYS, 90);
  assert.ok(seen.some((s) => /usage_log WHERE ts < datetime\('now','-90 days'\)/.test(s)));
  assert.ok(seen.some((s) => /feedback WHERE ts < datetime\('now','-90 days'\)/.test(s)));
  for (const t of ["shares", "share_owners", "trip_shares", "sessions", "oauth_tx"]) assert.ok(t in r, t);
  assert.equal(r.oauth_tx, "failed");
  assert.equal(r.sessions, 2, "later steps still ran");
  assert.ok(seen.every((s) => /^DELETE FROM/.test(s)), "only deletes");
});

test("P2: the daily cron is configured", () => {
  const toml = fs.readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  assert.match(toml, /\[triggers\]\s*\r?\ncrons = \["0 19 \* \* \*"\]/);
});

test("S5: each limit class uses its own binding", async () => {
  const mk = (name) => ({ name, calls: 0, async limit() { this.calls++; return { success: true }; } });
  const env2 = { RL: mk("RL"), RL_LOW: mk("RL_LOW"), RL_HIGH: mk("RL_HIGH") };
  assert.equal(bindingFor(env2, 10).name, "RL_LOW");
  assert.equal(bindingFor(env2, 12).name, "RL");
  assert.equal(bindingFor(env2, 15).name, "RL");
  assert.equal(bindingFor(env2, 40).name, "RL_HIGH");
  assert.equal(bindingFor(env2, 60).name, "RL_HIGH");
  assert.equal(bindingFor({ RL: env2.RL }, 60).name, "RL", "falls back to RL when a class binding is missing");
  // a 60/min limit is no longer cut to 15 by the binding
  for (let i = 0; i < 40; i++) assert.equal(await checkRate(env2, "unit-v24-high", 60, 60000), true);
  assert.equal(env2.RL_HIGH.calls, 40);
  assert.equal(env2.RL.calls, 0);
  const toml = fs.readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  for (const [n, l] of [["RL_LOW", 10], ["RL_HIGH", 60]]) assert.match(toml, new RegExp(`name = "${n}"[\\s\\S]*?limit = ${l}`));
});
