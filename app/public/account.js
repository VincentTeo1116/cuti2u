// Account state, profile sync and chat sync (R26-R29). Guests keep working exactly as before (browser only).
import { api } from "/api.js";

export const acct = { ready: false, signedIn: false, user: null, profile: null, loginRequired: false, humanRequired: false, sitekey: null, offline: false };

export const signInUrl = (ret = "/") => "/api/auth/google/start?return_to=" + encodeURIComponent(ret);

export async function loadMe() {
  acct.offline = false;
  try {
    const d = await api("GET", "/api/me");
    acct.signedIn = !!d.signed_in; acct.user = d.user || null; acct.profile = d.profile || null; acct.loginRequired = !!d.login_required; acct.humanRequired = !!d.human_required; acct.sitekey = d.turnstile_sitekey || null;
  } catch { acct.signedIn = false; acct.user = null; acct.offline = true; } // offline = we do NOT know, so never treat it as signed out
  acct.ready = true;
  if (typeof document !== "undefined") document.documentElement.dataset.acct = "ready"; // a marker for tests: the account status has loaded
  return acct;
}
export async function signOut() { await api("POST", "/api/auth/logout", {}); acct.signedIn = false; acct.user = null; }
export async function deleteAccount() { await api("DELETE", "/api/me"); acct.signedIn = false; acct.user = null; }
export async function pushProfile(p) { if (acct.signedIn) await api("PUT", "/api/me/profile", p); }

// ---- chats: only role + text go to the server (no pipeline traces, no prompts) ----
// Each local chat carries `synced` = the `updated` value the server last confirmed. updated > synced means "not on the server yet".
const toRemote = (c) => c.messages.filter((m) => m.content && !m.error).slice(-200).map((m) => ({ role: m.role, content: String(m.content).slice(0, 8000) }));
export const isUnsynced = (c) => toRemote(c).length > 0 && (c.updated || 0) > (c.synced || 0);
// the server refused this version as too large to sync: not a connection problem, so it is not retried until the chat changes
export const isTooLarge = (c) => !!c.tooLargeAt && c.tooLargeAt === c.updated;
export const unsyncedCount = (chats) => chats.filter(isUnsynced).length;

// Deletes that could not reach the server are remembered, so the chat is not resurrected by the next merge.
const PD = "cuti2u.pendingDel";
const readPD = () => { try { const a = JSON.parse(localStorage.getItem(PD) || "[]"); return Array.isArray(a) ? a : []; } catch { return []; } };
const writePD = (a) => { try { a.length ? localStorage.setItem(PD, JSON.stringify(a.slice(-100))) : localStorage.removeItem(PD); } catch { /* storage blocked: best effort */ } };
export const pendingDeletes = () => readPD().length;
export const clearPendingDeletes = () => writePD([]);

export async function pushChat(c) {
  if (!acct.signedIn || !c || !toRemote(c).length) return false;
  const updated = c.updated || (c.updated = Date.now());
  try { await api("PUT", "/api/chats/" + c.id, { title: c.title, updated, messages: toRemote(c) }); c.synced = Math.max(c.synced || 0, updated); c.pushedAt = Date.now(); delete c.tooLargeAt; return true; }
  catch (e) { if (e.status === 413) c.tooLargeAt = updated; return false; } // the local copy is kept and retried (flushChats), except when too large
}
export async function deleteRemoteChat(id) {
  if (!acct.signedIn) return;
  try { await api("DELETE", "/api/chats/" + id); }
  catch (e) { if (e.status !== 404) writePD([...readPD().filter((x) => x !== id), id]); }
}
export async function flushDeletes() {
  if (!acct.signedIn) return 0;
  for (const id of readPD()) {
    try { await api("DELETE", "/api/chats/" + id); writePD(readPD().filter((x) => x !== id)); }
    catch (e) { if (e.status === 404) writePD(readPD().filter((x) => x !== id)); }
  }
  return readPD().length;
}
// Push every chat the server does not have yet. Returns how many were pushed and how many still could not be.
export async function flushChats(chats) {
  let pushed = 0, failed = 0, tooLarge = 0;
  if (!acct.signedIn) return { pushed, failed: unsyncedCount(chats), tooLarge };
  for (const c of chats) {
    if (!isUnsynced(c)) continue;
    if (isTooLarge(c)) { tooLarge++; continue; }
    if (await pushChat(c)) pushed++; else if (isTooLarge(c)) tooLarge++; else failed++;
  }
  return { pushed, failed, tooLarge };
}

// Reconcile after sign-in (and on reconnect). Returns {chats, changed}; the caller must use the returned array.
//  - remote newer or missing locally  -> pulled (recovers everything on a new or cleared browser)
//  - local never synced or newer      -> pushed
//  - was synced before but is gone from the server -> deleted on another device: removed here too
export async function mergeChats(local, makeId) {
  if (!acct.signedIn) return { chats: local, changed: false };
  await flushDeletes();
  let list;
  const asked = Date.now(); // a chat uploaded after this moment can be missing from the list without having been deleted
  try { list = (await api("GET", "/api/chats")).chats; } catch { return { chats: local, changed: false }; }
  const gone = new Set(readPD());
  list = list.filter((r) => !gone.has(r.id));
  const remote = new Map(list.map((r) => [r.id, r]));
  let changed = false, redraw = false; // redraw: what the user sees changed (a chat removed or downloaded), not just an upload
  local = local.filter((c) => { if (c.synced && !remote.has(c.id) && !gone.has(c.id) && !((c.pushedAt || 0) >= asked)) { changed = redraw = true; return false; } return true; });
  const byId = new Map(local.map((c) => [c.id, c]));
  for (const r of list) {
    const mine = byId.get(r.id);
    if (mine && (mine.updated || 0) >= r.updated) { if ((mine.updated || 0) === r.updated) mine.synced = r.updated; continue; } // local is as new or newer: pushed below
    try {
      const full = await api("GET", "/api/chats/" + r.id);
      const msgs = full.messages.map((m) => ({ id: makeId(), role: m.role, content: m.content, finished: true, ts: r.updated }));
      if (mine) { mine.title = full.title || mine.title; mine.messages = msgs; mine.updated = r.updated; mine.synced = r.updated; }
      else { const c = { id: r.id, title: full.title || "Chat", created: r.updated, updated: r.updated, synced: r.updated, messages: msgs }; local.push(c); byId.set(c.id, c); }
      changed = redraw = true;
    } catch { /* skip this one; it is retried next time */ }
  }
  for (const c of local) { const r = remote.get(c.id); if (!r || (c.updated || 0) > r.updated) { if (await pushChat(c)) changed = true; } }
  local.sort((a, b) => (b.updated || 0) - (a.updated || 0));
  return { chats: local, changed, redraw };
}
