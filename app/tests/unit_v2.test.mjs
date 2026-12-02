// Unit tests for v2 pure logic: share/feedback validators and the safe markdown renderer. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { validateShare, validateFeedback } from "../src/lib/validate.js";
import { renderMd, toPlain, esc } from "../public/md.js";

const A = (c) => ({ role: "assistant", content: c });
const U = (c) => ({ role: "user", content: c });

test("validateShare: accepts a normal conversation and normalises roles", () => {
  const r = validateShare({ title: "  Trip  ", messages: [U("hi"), A("hello"), { role: "system", content: "x" }] });
  assert.equal(r.title, "Trip");
  assert.deepEqual(r.messages.map((m) => m.role), ["user", "assistant", "user"]); // unknown roles can never become "system"
});
test("validateShare: rejects, never truncates, over-long or too many messages", () => {
  assert.throws(() => validateShare({ messages: [U("x"), A("y".repeat(8001))] }), /too long/i);
  assert.throws(() => validateShare({ messages: Array(21).fill(A("m")) }), /Too many/);
  assert.equal(validateShare({ messages: [U("x"), A("y".repeat(8000))] }).messages[1].content.length, 8000);
});
test("validateShare: needs an assistant message and an array", () => {
  assert.throws(() => validateShare({ messages: [U("only me")] }), /no answer/i);
  assert.throws(() => validateShare({}), /Nothing to share/);
  assert.throws(() => validateShare(null));
});
test("validateFeedback: strict id and rating", () => {
  assert.deepEqual(validateFeedback({ request_id: "abcdef012345", rating: "down" }), { request_id: "abcdef012345", rating: "down" });
  for (const bad of [{ request_id: "ABCDEF012345", rating: "up" }, { request_id: "abc", rating: "up" }, { request_id: "abcdef012345", rating: "x" }, { request_id: "abcdef0123456", rating: "up" }, null])
    assert.throws(() => validateFeedback(bad));
});

test("renderMd: escapes HTML before formatting", () => {
  const h = renderMd("<script>alert(1)</script> <img src=x onerror=1> **bold**");
  assert.ok(!h.includes("<script") && !h.includes("<img"));
  assert.ok(h.includes("&lt;script&gt;") && h.includes("<strong>bold</strong>"));
});
test("renderMd: lists, headings, line breaks", () => {
  assert.equal(renderMd("- a\n- b"), "<ul><li>a</li><li>b</li></ul>");
  assert.equal(renderMd("1. a\n2. b"), "<ol><li>a</li><li>b</li></ol>");
  assert.equal(renderMd("## Day 1\ntext"), "<h4>Day 1</h4><p>text</p>");
  assert.equal(renderMd("a\nb"), "<p>a<br>b</p>");
  assert.equal(renderMd(""), "");
});
test("renderMd: attribute-breaking quotes are escaped", () => {
  assert.equal(esc(`"'<>&`), "&quot;&#39;&lt;&gt;&amp;");
  assert.ok(!renderMd('**"><b onclick=x>**').includes("<b onclick"));
});
test("toPlain: strips markers but keeps text", () => {
  assert.equal(toPlain("## Title\n**bold** and `code`\n* item"), "Title\nbold and code\n- item");
});

// Regression: in production Cloudflare's rate-limit binding let 65 rapid requests through. The in-memory layer must still block.
import { checkRate } from "../src/lib/guard.js";
test("checkRate: a permissive binding (always success) cannot defeat the in-memory limit", async () => {
  const env = { RL: { limit: async () => ({ success: true }) } };
  const results = [];
  for (let i = 0; i < 20; i++) results.push(await checkRate(env, "t:permissive-" + Math.random().toString(36).slice(2).slice(0, 0) + "same", 15, 60000));
  assert.equal(results.filter(Boolean).length, 15);
  assert.equal(results.filter((x) => !x).length, 5);
});
test("checkRate: a binding that denies wins even when memory would allow", async () => {
  const env = { RL: { limit: async () => ({ success: false }) } };
  assert.equal(await checkRate(env, "t:denied-key", 15, 60000), false);
});
test("checkRate: a throwing binding falls back to the in-memory limit", async () => {
  const env = { RL: { limit: async () => { throw new Error("binding down"); } } };
  const r = [];
  for (let i = 0; i < 17; i++) r.push(await checkRate(env, "t:throws-key", 15, 60000));
  assert.equal(r.filter(Boolean).length, 15);
});
