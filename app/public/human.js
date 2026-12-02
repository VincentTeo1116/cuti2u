// Turnstile (R30), guests only. The widget gives a one-time token; the SERVER verifies it with Cloudflare and answers with a short signed pass cookie.
// The script is loaded only when a check is actually needed, and the widget is shown only if Cloudflare decides the visitor must interact.
import { $, el } from "/ui.js";
import { api } from "/api.js";
import { acct } from "/account.js";
import { t } from "/i18n.js";

const PASS_MS = 25 * 60 * 1000; // a little shorter than the server's 30 minutes, so the page re-checks before the cookie dies
let scriptP = null;
let passUntil = 0;

function loadScript() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!scriptP) {
    scriptP = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      s.async = true;
      s.onload = () => resolve(window.turnstile);
      s.onerror = () => { scriptP = null; reject(new Error(t("The human check could not load. Check your connection or any content blocker, then try again."))); };
      document.head.append(s);
    });
  }
  return scriptP;
}

export const needsHuman = () => !!acct.humanRequired && Date.now() > passUntil;
export const resetHuman = () => { passUntil = 0; };

export async function ensureHuman() {
  if (!needsHuman()) return;
  const box = $("#tsBox"), slot = $("#tsWidget");
  box.hidden = false; slot.replaceChildren();
  let widgetId = null, ts = null;
  try {
    ts = await loadScript();
    const token = await new Promise((resolve, reject) => {
      widgetId = ts.render(slot, {
        sitekey: acct.sitekey, action: "chat", appearance: "interaction-only", theme: "auto",
        callback: resolve,
        "error-callback": () => reject(new Error(t("The human check failed. Please try again."))),
        "timeout-callback": () => reject(new Error(t("The human check timed out. Please try again."))),
      });
    });
    try { await api("POST", "/api/human", { token }); }
    catch (e) { throw new Error(e.status === 403 ? t("We could not verify you are human. Please try again.") : e.message); }
    passUntil = Date.now() + PASS_MS;
  } finally {
    try { if (ts && widgetId != null) ts.remove(widgetId); } catch { /* already gone */ }
    slot.replaceChildren(); box.hidden = true;
  }
}
