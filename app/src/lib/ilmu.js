// ILMU client: per-call timeout, one retry on timeout/429/5xx, shared circuit breaker, test-only fault injection.
// Errors are always UpstreamError so callers can degrade instead of failing the whole request.
import { createBreaker } from "./breaker.js";
import { sleep } from "./http.js";

export class UpstreamError extends Error {
  constructor(msg, retryable = true, status = 0) {
    super(msg);
    this.name = "UpstreamError";
    this.retryable = retryable;
    this.status = status;
  }
}

export const breaker = createBreaker({ threshold: 5, cooldownMs: 30000 });

async function call(env, path, body, { name, timeoutMs, retries = 1, faults = new Set() }) {
  if (faults.has(name) || faults.has("all")) throw new UpstreamError("fault:" + name);
  if (!breaker.allow()) throw new UpstreamError("circuit_open", false);
  let last = new UpstreamError("unknown");
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const r = await fetch(env.ILMU_BASE + path, {
        method: "POST",
        headers: { Authorization: "Bearer " + env.ILMU_API_KEY, "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: ac.signal,
      });
      if (r.ok) { breaker.success(); return r; }
      const retryable = r.status === 429 || r.status >= 500;
      last = new UpstreamError("status " + r.status, retryable, r.status);
      if (!retryable) {
        if (r.status === 401 || r.status === 403) console.error(JSON.stringify({ level: "error", msg: "ILMU auth rejected; check ILMU_API_KEY" }));
        throw last; // client-side problem: do not retry, and do not trip the breaker
      }
      const ra = Number(r.headers.get("retry-after"));
      if (attempt < retries) await sleep(Math.min(Number.isFinite(ra) && ra > 0 ? ra * 1000 : 800, 2000));
    } catch (e) {
      if (e instanceof UpstreamError && !e.retryable) throw e;
      last = e instanceof UpstreamError ? e : new UpstreamError(e?.name === "AbortError" ? "timeout" : "network");
      if (attempt < retries) await sleep(800);
    } finally {
      clearTimeout(timer);
    }
  }
  breaker.failure();
  throw last;
}

export async function chatJson(env, messages, opts = {}) {
  const r = await call(env, "/chat/completions", {
    model: env.CHAT_MODEL, messages, temperature: 0, max_tokens: 400,
    response_format: { type: "json_object" }, reasoning_effort: "none",
  }, { name: "understand", timeoutMs: 12000, retries: 1, ...opts });
  const data = await r.json();
  return data?.choices?.[0]?.message?.content || "";
}

export async function embed(env, text, opts = {}) {
  const r = await call(env, "/embeddings", { model: env.EMBED_MODEL, input: text.slice(0, 2000) },
    { name: "embed", timeoutMs: 8000, retries: 1, ...opts });
  const v = (await r.json())?.data?.[0]?.embedding;
  if (!Array.isArray(v) || v.length !== 1024) throw new UpstreamError("bad_embedding", false);
  return new Float32Array(v);
}

export async function rerank(env, query, docs, topN, opts = {}) {
  const r = await call(env, "/rerank", { model: env.RERANK_MODEL, query, documents: docs, top_n: topN },
    { name: "rerank", timeoutMs: 8000, retries: 1, ...opts });
  const res = (await r.json())?.results;
  if (!Array.isArray(res)) throw new UpstreamError("bad_rerank", false);
  return res;
}

// Resolves once the response headers arrive (retry/timeout apply up to here). Mid-stream failures are handled by the caller.
export function chatStream(env, messages, opts = {}) {
  const { maxTokens = 1200, ...rest } = opts; // a multi-day plan needs far more than a short answer: the caller sizes it
  return call(env, "/chat/completions", {
    model: env.CHAT_MODEL, stream: true, temperature: 0.4, max_tokens: maxTokens, reasoning_effort: "none", messages,
  }, { name: "generate", timeoutMs: 30000, retries: 1, ...rest });
}

// Turns ILMU's SSE body into an async iterator of text pieces. Throws UpstreamError("stream_idle") if it stalls.
// info.finish receives the model's finish_reason ("length" means the answer was cut off by the size limit).
export async function* streamText(response, idleMs = 20000, info = {}) {
  const reader = response.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  try {
    for (;;) {
      const chunk = await Promise.race([
        reader.read(),
        sleep(idleMs).then(() => { throw new UpstreamError("stream_idle"); }),
      ]);
      if (chunk.done) break;
      buf += dec.decode(chunk.value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (!data || data === "[DONE]") continue;
        try {
          const ch = JSON.parse(data)?.choices?.[0];
          if (ch?.finish_reason) info.finish = ch.finish_reason;
          const piece = ch?.delta?.content;
          if (piece) yield piece;
        } catch { /* ignore a malformed chunk */ }
      }
    }
  } finally {
    try { await reader.cancel(); } catch { /* ignore */ }
  }
}
