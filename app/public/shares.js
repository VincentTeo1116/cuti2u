// "Shared links" (P1, 5 Dec 2026 assessment): every link a person created can be seen and deleted.
// Chat links made in this browser are remembered with their delete key (guests have no account, so the key is their proof).
// Signed-in users also get their chat and trip links from the server, so links made on another device show up too.
import { $, el, icon, toast, confirmBox } from "/ui.js";
import { t } from "/i18n.js";
import { acct } from "/account.js";
import { api } from "/api.js";

const KEY = "cuti2u.shares.v1";
const DAY = 86400000;
const read = () => { try { const a = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(a) ? a : []; } catch { return []; } };
const write = (a) => { try { localStorage.setItem(KEY, JSON.stringify(a.slice(0, 50))); } catch { /* storage blocked: the list just stays empty */ } };
// links older than 30 days have expired on the server, so they are dropped here as well
const live = () => read().filter((s) => s && s.id && Date.now() - (s.at || 0) < 30 * DAY);

export function rememberShare({ id, key, title }) {
  if (!id) return;
  write([{ id, key: key || null, title: String(title || "").slice(0, 120), at: Date.now() }, ...live().filter((s) => s.id !== id)]);
}
export const forgetShares = () => { try { localStorage.removeItem(KEY); } catch { /* blocked */ } };
const forget = (id) => write(live().filter((s) => s.id !== id));

const day = (iso) => String(iso || "").slice(0, 10);
const plus30 = (ms) => new Date(ms + 30 * DAY).toISOString().slice(0, 10);

async function collect() {
  const local = live();
  const keys = new Map(local.map((s) => [s.id, s.key]));
  const items = local.map((s) => ({ kind: "chat", id: s.id, title: s.title, expires: plus30(s.at), key: s.key }));
  let warn = null;
  if (acct.signedIn) {
    try {
      const d = await api("GET", "/api/me/shares");
      const seen = new Set(items.map((x) => x.id));
      for (const c of d.chats || []) if (!seen.has(c.id)) items.push({ kind: "chat", id: c.id, title: c.title, expires: day(c.expires_at), key: keys.get(c.id) || null });
      for (const c of d.trips || []) items.push({ kind: "trip", id: c.id, title: c.title, expires: day(c.expires_at) });
    } catch (e) { warn = e.message; }
  }
  return { items, warn };
}

async function remove(item) {
  const path = item.kind === "trip" ? "/api/trip-share/" : "/api/share/";
  const headers = { "x-requested-with": "cuti2u" };
  if (item.key) headers["x-delete-key"] = item.key;
  let res;
  try { res = await fetch(path + encodeURIComponent(item.id), { method: "DELETE", headers, credentials: "same-origin" }); }
  catch { throw new Error(t("Network problem. Please check your connection and try again.")); }
  // 404: already gone (expired, or removed on another device), so the row goes either way
  if (!res.ok && res.status !== 404) throw new Error(t("Could not delete the link. Please try again."));
  forget(item.id);
}

async function render() {
  const list = $("#sharesList");
  list.replaceChildren(el("p", "mut", t("Loading…")));
  const { items, warn } = await collect();
  list.replaceChildren();
  if (warn) list.append(el("p", "mut", warn));
  if (!items.length) { list.append(el("p", "mut", t("You have no shared links."), { "data-testid": "shares-empty" })); return; }
  const ul = el("ul", "share-list");
  for (const it of items) {
    const li = el("li", "share-item", null, { "data-testid": "share-item", "data-kind": it.kind });
    const info = el("div", "share-info");
    const url = location.origin + (it.kind === "trip" ? "/t/" : "/s/") + it.id;
    const a = el("a", null, it.title || (it.kind === "trip" ? t("Trip") : t("Chat")), { href: url, target: "_blank", rel: "noopener" });
    const meta = el("span", "mut", (it.kind === "trip" ? t("Trip link") : t("Chat link")) + " · ");
    meta.append(el("span", "nowrap", t("expires {date}", { date: it.expires }))); // the date never breaks at its hyphens
    info.append(a, meta);
    const del = el("button", "btn danger", null, { type: "button", "data-testid": "share-delete", "aria-label": t("Delete link: {name}", { name: it.title || it.id }) });
    del.append(icon("trash", 16), el("span", null, t("Delete")));
    del.onclick = async () => {
      if (!(await confirmBox(t("Delete this link?"), t("Anyone who has this link will no longer be able to open it. This cannot be undone."), t("Delete")))) return;
      del.disabled = true;
      try { await remove(it); li.remove(); toast(t("Link deleted")); if (!ul.children.length) render(); }
      catch (e) { del.disabled = false; toast(e.message); }
    };
    li.append(info, del);
    ul.append(li);
  }
  list.append(ul);
  if (!acct.signedIn) list.append(el("p", "mut small", t("Links you create in this browser are listed here. Sign in to see links from your other devices.")));
}

// back: returns to Settings (the list is opened from there)
export function initShares(openProfile) {
  $("#sharesBtn").prepend(icon("share", 18));
  $("#sharesBtn").onclick = () => { $("#prof").close(); $("#sharesDlg").showModal(); render(); };
  $("#sharesBack").append(icon("back", 20));
  $("#sharesBack").onclick = () => { $("#sharesDlg").close(); openProfile(); $("#sharesBtn").focus(); };
  $("#sharesClose").onclick = () => $("#sharesDlg").close();
}
