// Integration tests for the voice helper API (/api/voice/*): protection, input checks, honest failures. No ILMU audio is billed:
// every case is refused before the provider, or the provider is switched off with x-fault (asr, tts, voice_llm, voice).
// Needs `wrangler dev` running with APP_ENV=test. Run: npm run test:integration:v11
const BASE = process.env.BASE || "http://127.0.0.1:8787";
let n = 0, failed = 0, seq = 0;
const ok = (c, name, extra = "") => { n++; if (!c) { failed++; console.log("  FAIL", name, extra); } else console.log("  ok  ", name); };
const H = (x = {}) => ({ "x-requested-with": "cuti2u", origin: BASE, "x-test-ip": "10.17." + Math.floor(++seq / 250) + "." + (seq % 250), ...x });
const J = async (path, body, h = {}) => { const r = await fetch(BASE + path, { method: "POST", headers: H({ "content-type": "application/json", ...h }), body: typeof body === "string" ? body : JSON.stringify(body) }); return { s: r.status, j: await r.json().catch(() => null) }; };
const F = async (blob, extra = {}, h = {}) => { const fd = new FormData(); if (blob) fd.append("audio", blob, "a.webm"); for (const [k, v] of Object.entries(extra)) fd.append(k, v); const r = await fetch(BASE + "/api/voice/transcribe", { method: "POST", headers: H(h), body: fd }); return { s: r.status, j: await r.json().catch(() => null) }; };
const WEBM = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, ...new Array(4000).fill(1)]); // EBML header, so the server sees WebM

console.log("== protection ==");
{
  const r = await fetch(BASE + "/api/voice/speak", { method: "POST", headers: { "content-type": "application/json", origin: BASE, "x-test-ip": "10.17.9.1" }, body: '{"text":"hi"}' });
  ok(r.status === 403, "no x-requested-with header: refused");
  ok((await J("/api/voice/speak", { text: "hi" }, { origin: "https://evil.example" })).s === 403, "another site's origin: refused");
  ok((await fetch(BASE + "/api/voice/speak", { headers: H() })).status === 405, "GET on a POST route: 405");
  ok((await J("/api/voice/nope", {})).s === 404, "unknown voice route: 404");
  const c = await fetch(BASE + "/api/voice/config", { headers: H() }); const cj = await c.json();
  ok(c.status === 200 && cj.debug === false, "config: debug off unless VOICE_DEBUG=1");
}

console.log("== input checks ==");
{
  ok((await J("/api/voice/speak", "{bad")).j?.code === "invalid_json", "speak: broken JSON");
  ok((await J("/api/voice/speak", { text: "   " })).j?.code === "empty_text", "speak: empty text");
  ok((await J("/api/voice/speak", { text: "a ".repeat(160) })).s === 422, "speak: over 300 characters is refused, never cut silently");
  ok((await J("/api/voice/explain", { transcript: "" })).j?.code === "empty_transcript", "explain: empty");
  ok((await J("/api/voice/explain", { transcript: "a ".repeat(1500) })).j?.code === "transcript_too_long", "explain: over 2000 characters");
  ok((await J("/api/voice/tts", { text: "" })).j?.code === "empty_text", "tts: empty");
  ok((await J("/api/voice/tts", { text: "a".repeat(400) })).s === 422, "tts: over 300 characters");
  ok((await J("/api/voice/tts", { text: "红色的不要，要黑色" })).j?.code === "not_malay", "tts: Chinese text is never voiced (the voice is Malay-only)");
  ok((await J("/api/voice/transcribe", { a: 1 })).s === 415, "transcribe: JSON instead of an upload");
  ok((await F(null, { x: "1" })).j?.code === "empty_audio", "transcribe: no file");
  ok((await F(new Blob([new Uint8Array(50)]))).j?.code === "empty_audio", "transcribe: tiny file");
  ok((await F(new Blob(["this is not audio ".repeat(300)]))).j?.code === "unsupported_audio", "transcribe: the format is read from the bytes, not the name");
  ok((await F(new Blob([WEBM]), { duration_ms: "200" })).j?.code === "too_short", "transcribe: under half a second");
  ok((await F(new Blob([new Uint8Array(2_000_000)]))).s === 413, "transcribe: over 1.5 MB");
}

console.log("== services down: honest answers ==");
{
  const s = await J("/api/voice/speak", { text: "Two teh tarik please" }, { "x-fault": "voice_llm" });
  ok(s.s === 503 && s.j?.code === "speak_unavailable", "speak: model down -> 503 with a retry hint");
  const e = await J("/api/voice/explain", { transcript: "boss teh tarik satu tapau" }, { "x-fault": "voice_llm" });
  ok(e.s === 200 && e.j.meaning === null && e.j.expressions.some((x) => x.term.toLowerCase() === "tapau" && x.basis === "checked"), "explain: model down -> the checked word list still explains tapau");
  const t = await J("/api/voice/tts", { text: "Dua teh tarik" }, { "x-fault": "tts" });
  ok(t.s === 503 && t.j?.code === "tts_unavailable", "tts: voice down -> 503 (Show text still works in the page)");
  const a = await F(new Blob([WEBM]), { duration_ms: "2000" }, { "x-fault": "asr" });
  ok(a.s >= 500 && a.s < 600 && /unavailable/.test(a.j?.code || ""), "transcribe: speech-to-text down -> a clear 5xx code", JSON.stringify(a.j));
}

console.log(`\n${n - failed}/${n} passed`);
process.exit(failed ? 1 : 0);
