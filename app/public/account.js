// Account state, profile sync and chat sync (R26-R29). Guests keep working exactly as before (browser only).
import { api } from "/api.js";

export const acct = { ready: false, signedIn: false, user: null, profile: null, loginRequired: false, humanRequired: false, sitekey: null };

export const signInUrl = (ret = "/") => "/api/auth/google/start?return_to=" + encodeURIComponent(ret);

export async function loadMe() {
  try {
    const d = await api("GET", "/api/me");
    acct.signedIn = !!d.signed_in; acct.user = d.user || null; acct.profile = d.profile || null; acct.loginRequired = !!d.login_required; acct.humanRequired = !!d.human_required; acct.sitekey = d.turnstile_sitekey || null;
  } catch { acct.signedIn = false; acct.user = null; }
  acct.ready = true;
  return acct;
}
export async function signOut() { await api("POST", "/api/auth/logout", {}); acct.signedIn = false; acct.user = null; }
export async function deleteAccount() { await api("DELETE", "/api/me"); acct.signedIn = false; acct.user = null; }
export async function pushProfile(p) { if (acct.signedIn) await api("PUT", "/api/me/profile", p); }

// ---- chats: only role + text go to the server (no pipeline traces, no prompts) ----
const toRemote = (c) => c.messages.filter((m) => m.content && !m.error).slice(-200).map((m) => ({ role: m.role, content: String(m.content).slice(0, 8000) }));
export async function pushChat(c) {
  if (!acct.signedIn || !c || !toRemote(c).length) return;
  try { await api("PUT", "/api/chats/" + c.id, { title: c.title, updated: c.updated || Date.now(), messages: toRemote(c) }); } catch { /* best effort: the local copy is kept */ }
}
export async function deleteRemoteChat(id) { if (acct.signedIn) { try { await api("DELETE", "/api/chats/" + id); } catch { /* best effort */ } } }

// Merge after sign-in. Last write wins by `updated`. Returns {chats, changed}.
export async function mergeChats(local, makeId) {
  if (!acct.signedIn) return { chats: local, changed: false };
  let list;
  try { list = (await api("GET", "/api/chats")).chats; } catch { return { chats: local, changed: false }; }
  const byId = new Map(local.map((c) => [c.id, c]));
  let changed = false;
  for (const r of list) {
    const mine = byId.get(r.id);
    if (mine && (mine.updated || 0) >= r.updated) continue; // local is as new or newer: it will be pushed below
    try {
      const full = await api("GET", "/api/chats/" + r.id);
      const msgs = full.messages.map((m) => ({ id: makeId(), role: m.role, content: m.content, finished: true, ts: r.updated }));
      if (mine) { mine.title = full.title || mine.title; mine.messages = msgs; mine.updated = r.updated; }
      else { const c = { id: r.id, title: full.title || "Chat", created: r.updated, updated: r.updated, messages: msgs }; local.push(c); byId.set(c.id, c); }
      changed = true;
    } catch { /* skip this one */ }
  }
  const remote = new Map(list.map((r) => [r.id, r]));
  for (const c of local) { const r = remote.get(c.id); if (!r || (c.updated || 0) > r.updated) await pushChat(c); }
  local.sort((a, b) => (b.updated || 0) - (a.updated || 0));
  return { chats: local, changed };
}
