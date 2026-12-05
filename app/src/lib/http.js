// Shared HTTP helpers: one error shape {detail, code, request_id}, security headers, request ids.

export class ApiError extends Error {
  constructor(status, code, detail, headers = {}) {
    super(detail);
    this.status = status;
    this.code = code;
    this.detail = detail;
    this.headers = headers;
  }
}

export const newId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 12);

// the same policy as public/_headers, so pages the worker builds (/s/, /t/, the 404 page) are as locked down as the static files
export const CSP = "default-src 'self'; script-src 'self' https://challenges.cloudflare.com; style-src 'self'; img-src 'self' data: https://*.googleusercontent.com https://*.basemaps.cartocdn.com https://*.tile.openstreetmap.org; media-src 'self' blob:; connect-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
export function secureHeaders(h = new Headers()) {
  h.set("Content-Security-Policy", CSP);
  h.set("Strict-Transport-Security", "max-age=31536000"); // browsers then refuse plain http for a year
  h.set("X-Content-Type-Options", "nosniff");
  h.set("X-Frame-Options", "DENY");
  h.set("Referrer-Policy", "no-referrer");
  h.set("Permissions-Policy", "geolocation=(self), camera=(), microphone=()");
  return h;
}

export function jsonResponse(obj, status = 200, extra = {}) {
  const h = secureHeaders(new Headers({ "content-type": "application/json", "cache-control": "no-store", ...extra }));
  return new Response(JSON.stringify(obj), { status, headers: h });
}

// Never leaks internal messages: unknown errors become a generic 500 with a reference id.
export function errorResponse(err, rid) {
  if (err instanceof ApiError) {
    return jsonResponse({ detail: err.detail, code: err.code, request_id: rid, ...(Array.isArray(err.errors) ? { errors: err.errors } : {}) }, err.status, err.headers);
  }
  console.error(JSON.stringify({ rid, level: "error", type: err?.name, msg: String(err?.message || err).slice(0, 200) }));
  return jsonResponse(
    { detail: "Something went wrong on our side. Please try again and quote the reference if it continues.", code: "internal_error", request_id: rid },
    500,
  );
}

// constant-time string comparison (via digests, so length does not leak)
export async function safeEqual(a, b) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(a)), crypto.subtle.digest("SHA-256", enc.encode(b))]);
  const ax = new Uint8Array(x), by = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < ax.length; i++) diff |= ax[i] ^ by[i];
  return diff === 0;
}

export async function shortHash(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(s)));
  return [...new Uint8Array(d)].slice(0, 6).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
