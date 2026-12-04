// Read-only shared conversation viewer (R7, R15). Text is rendered through the escaping markdown renderer.
import { renderMd, enhanceStopsFlow } from "/md.js";
import { t } from "/i18n.js";

const id = location.pathname.split("/").pop();
const $ = (s) => document.querySelector(s);

function fail(msg) {
  $("#title").textContent = t("Link not available");
  $("#meta").textContent = "";
  const e = $("#err");
  e.hidden = false;
  e.textContent = msg;
}

try {
  const res = await fetch("/api/share/" + encodeURIComponent(id));
  if (!res.ok) throw new Error(res.status === 404 ? t("This shared link does not exist or has expired.") : t("Could not load this conversation. Please try again later."));
  const d = await res.json();
  document.title = d.title + " · cuti2u";
  $("#title").textContent = d.title;
  $("#meta").textContent = t("Shared on {created} · expires {expires}", { created: String(d.created_at || "").slice(0, 10), expires: String(d.expires_at || "").slice(0, 10) });
  const thread = $("#thread");
  for (const m of d.messages) {
    const row = document.createElement("div");
    row.className = "msg " + (m.role === "assistant" ? "bot" : "user");
    const b = document.createElement("div");
    b.className = "bubble";
    if (m.role === "assistant") { b.innerHTML = renderMd(m.content); enhanceStopsFlow(b); } // escaped by renderMd
    else b.textContent = m.content;
    row.append(b);
    thread.append(row);
  }
} catch (e) {
  fail(e.message || t("Could not load this conversation."));
}
