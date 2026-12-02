// One place for calls that need the signed-in session. Same-origin cookie + the X-Requested-With header the server requires on writes (CSRF).
export async function api(method, path, body) {
  const headers = { "x-requested-with": "cuti2u" };
  if (body !== undefined) headers["content-type"] = "application/json";
  let res;
  try {
    res = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: "same-origin" });
  } catch {
    const e = new Error("Network problem. Please check your connection and try again."); e.status = 0; throw e;
  }
  let data = null;
  try { data = await res.json(); } catch { /* empty or non-JSON body */ }
  if (!res.ok) {
    const e = new Error((data && data.detail) || "Something went wrong (" + res.status + ").");
    e.status = res.status; e.code = data && data.code; throw e;
  }
  return data;
}
