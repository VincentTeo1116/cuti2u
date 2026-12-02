// cuti2u chat UI v2. Requirements R1-R13 (see docs/REQUIREMENTS.md). No framework, no build step.
import { renderMd, toPlain } from "/md.js";
import { $, el, icon, actBtn, toast, copyText, closeMenus, confirmBox } from "/ui.js";
import { acct, loadMe, signInUrl, signOut, deleteAccount, pushProfile, pushChat, deleteRemoteChat, mergeChats, flushChats, flushDeletes, pendingDeletes, clearPendingDeletes } from "/account.js";
import { ensureHuman, resetHuman } from "/human.js";
import { initTrips, saveButton, refreshTrips, activeTripId } from "/trips.js";

// ---------------------------------------------------------------- storage (R8): browser only, in-memory if blocked
const LS = { chats: "cuti2u.chats.v2", profile: "cuti2u.profile.v1", sid: "cuti2u.sid", owner: "cuti2u.owner" };
const mem = {};
let storageBlocked = false;
const store = {
  get(k) { try { return localStorage.getItem(k) ?? mem[k] ?? null; } catch { storageBlocked = true; return mem[k] ?? null; } },
  set(k, v) { mem[k] = v; try { localStorage.setItem(k, v); } catch { storageBlocked = true; } },
  del(k) { delete mem[k]; try { localStorage.removeItem(k); } catch { /* blocked */ } },
};
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
const session = store.get(LS.sid) || (() => { const s = uid(); store.set(LS.sid, s); return s; })();

const ALLERGENS = ["peanut", "shellfish", "fish", "egg", "dairy", "gluten", "soy", "tree_nut", "sesame"];
const SAMPLES = [
  "3-day heritage trip in Penang",
  "Halal lunch in Melaka, no peanuts",
  "Apa makanan wajib cuba di Pulau Pinang?",
  "吉隆坡一日游，喜欢美食和历史",
  "2 days in Kuching for nature lovers",
  "Vegetarian dinner in Kuala Lumpur",
];
const STEPS = [
  { key: "understand", title: "Understand your question" },
  { key: "search", title: "Search the knowledge base" },
  { key: "rerank", title: "Rerank the candidates" },
  { key: "generate", title: "Generate the answer" },
];

let chats = [];
let activeId = null;
let profile = { halal: false, vegetarian: false, allergens: [] };
let mode = "auto";
let loc = null;
let busy = false;
let gated = false;
let ctrl = null;
let live = null; // refs of the message currently streaming

function loadState() {
  try { const c = JSON.parse(store.get(LS.chats) || "[]"); if (Array.isArray(c)) chats = c.filter((x) => x && x.id && Array.isArray(x.messages)); } catch { chats = []; }
  // an answer that was still streaming when the tab closed can never finish: mark it interrupted instead of showing a spinner forever
  for (const c of chats) for (const m of c.messages) if (m.role === "assistant" && !m.finished) { m.finished = true; (m.notices = m.notices || []).push("This answer was interrupted when the page closed."); }
  try { const p = JSON.parse(store.get(LS.profile) || "null"); if (p) profile = { halal: !!p.halal, vegetarian: !!p.vegetarian, allergens: (p.allergens || []).filter((a) => ALLERGENS.includes(a)) }; } catch { /* default */ }
}

// Persisted traces keep prompts only for the newest answers, so storage stays small.
function compactForStorage() {
  const bots = [];
  for (const c of chats) for (const m of c.messages) if (m.role === "assistant" && m.trace) bots.push(m);
  bots.sort((a, b) => (b.ts || 0) - (a.ts || 0));
  bots.slice(4).forEach((m) => { for (const s of Object.values(m.trace.steps || {})) { delete s.system; delete s.prompt; delete s.raw; delete s.top; } });
}
function save() {
  compactForStorage();
  let json = JSON.stringify(chats);
  while (json.length > 3_500_000 && chats.length > 1) { chats.pop(); json = JSON.stringify(chats); }
  store.set(LS.chats, json);
  if (storageBlocked) showBanner("Your browser blocks saving, so chats will be lost when you close this tab.");
}

const activeChat = () => chats.find((c) => c.id === activeId);

// ---------------------------------------------------------------- account data on this browser
// Push one chat and remember that it is on the server (chat.synced), so a failed push is retried later.
function syncChat(c) { pushChat(c).then((ok) => { if (ok) save(); }); }
// Retry everything that never reached the server (after being offline, a failed request, or a closed tab).
let syncing = false;
async function syncAll() {
  if (syncing || !acct.signedIn || busy) return;
  syncing = true;
  try { await flushDeletes(); const r = await flushChats(chats); if (r.pushed) save(); } finally { syncing = false; }
}
// Sign-out and "someone else signed in" must not leave an account's chats or profile behind on a shared computer.
// Everything is still on the server and comes back at the next sign-in.
function wipeLocalAccountData() {
  chats = []; activeId = null;
  profile = { halal: false, vegetarian: false, allergens: [] };
  store.del(LS.chats); store.del(LS.profile); store.del(LS.owner); clearPendingDeletes();
}

// ---------------------------------------------------------------- small helpers
function showBanner(msg) { const b = $("#banner"); b.textContent = msg; b.hidden = !msg; }
const fmtMs = (ms) => (ms == null ? "" : ms >= 1000 ? (ms / 1000).toFixed(1) + " s" : Math.round(ms) + " ms");
const nearBottom = (n) => n.scrollHeight - n.scrollTop - n.clientHeight < 140;

// ---------------------------------------------------------------- sidebar (R8)
function renderSidebar() {
  const ul = $("#chatList");
  ul.replaceChildren();
  if (!chats.length) { ul.append(el("li", "empty-list", "No chats yet.")); return; }
  for (const c of chats) {
    const li = el("li", "chat-item");
    if (c.id === activeId) li.setAttribute("aria-current", "true");
    const open = el("button", "chat-open", null, { type: "button", "data-testid": "chat-item" });
    open.append(el("span", null, c.title), el("small", null, c.messages.length ? Math.ceil(c.messages.length / 2) + " message" + (c.messages.length > 2 ? "s" : "") : "Empty"));
    open.onclick = () => { selectChat(c.id); closeDrawer(); };
    const ren = el("button", "mini", null, { type: "button", "aria-label": "Rename chat " + c.title });
    ren.append(icon("pencil", 16)); ren.onclick = () => startRename(c, li);
    const del = el("button", "mini", null, { type: "button", "aria-label": "Delete chat " + c.title });
    del.append(icon("trash", 16)); del.onclick = () => askDelete(c);
    li.append(open, ren, del);
    ul.append(li);
  }
}
function startRename(c, li) {
  const input = el("input", "rename-input", null, { type: "text", maxlength: "60", "aria-label": "Chat name" });
  input.value = c.title;
  li.replaceChildren(input);
  input.focus(); input.select();
  let done = false;
  const finish = (ok) => { if (done) return; done = true; if (ok && input.value.trim()) { c.title = input.value.trim().slice(0, 60); c.updated = Date.now(); save(); syncChat(c); } renderSidebar(); if (c.id === activeId) $("#chatTitle").textContent = c.title; };
  input.onkeydown = (e) => { if (e.key === "Enter") finish(true); if (e.key === "Escape") finish(false); };
  input.onblur = () => finish(true);
}
function askDelete(c) {
  const d = $("#confirm");
  $("#confText").textContent = `"${c.title}" will be removed from this browser.`;
  d.returnValue = "";
  d.onclose = () => {
    if (d.returnValue !== "ok") return;
    chats = chats.filter((x) => x.id !== c.id); deleteRemoteChat(c.id);
    if (!chats.length) newChat(); else if (activeId === c.id) activeId = chats[0].id;
    save(); renderSidebar(); renderChat();
    toast("Chat deleted");
  };
  d.showModal();
}
function newChat() {
  const cur = activeChat();
  if (cur && !cur.messages.length) { renderChat(); $("#q").focus(); return cur; } // reuse an empty chat instead of piling up blanks
  const c = { id: uid(), title: "New chat", created: Date.now(), updated: Date.now(), messages: [] };
  chats.unshift(c);
  if (chats.length > 30) chats.length = 30;
  activeId = c.id;
  save(); renderSidebar(); renderChat();
  return c;
}
function selectChat(id) { activeId = id; renderSidebar(); renderChat(); }

const drawerOpen = () => $("#sidebar").classList.contains("open");
function openDrawer() { $("#sidebar").classList.add("open"); $("#scrim").hidden = false; $("#menuBtn").setAttribute("aria-expanded", "true"); $("#newChat").focus(); }
function closeDrawer() { $("#sidebar").classList.remove("open"); $("#scrim").hidden = true; $("#menuBtn").setAttribute("aria-expanded", "false"); }

// ---------------------------------------------------------------- cards (R10)
const HALAL_LABEL = {
  jakim_certified: ["JAKIM certified", ""], muslim_owned: ["Muslim-owned", ""],
  pork_free: ["Pork-free, not certified", "warn"], non_halal: ["Non-halal", "bad"], unknown: ["Halal unverified", "warn"],
};
const mapsUrl = (x) => `https://www.google.com/maps/search/?api=1&query=${x.lat},${x.lng}`;
function mapLink(x) { const a = el("a", null, "Open in Maps", { href: mapsUrl(x), target: "_blank", rel: "noopener noreferrer" }); return a; }
function restCard(r) {
  const c = el("article", "card");
  c.append(el("h3", null, r.name));
  const row = el("div");
  const h = HALAL_LABEL[r.halal_status] || HALAL_LABEL.unknown;
  row.append(el("span", "badge " + h[1], h[0]));
  if (r.confidence !== "high") row.append(el("span", "badge warn", "Details unverified"));
  c.append(row);
  c.append(el("div", "mut", [r.city, (r.cuisine || []).join(", "), r.price_myr?.[0] != null ? `RM${r.price_myr[0]}–${r.price_myr[1]}` : ""].filter(Boolean).join(" · ")));
  if (r.dist_km != null) c.append(el("div", "mut", r.dist_km + " km away"));
  if (r.menu?.length) c.append(el("div", null, r.menu.slice(0, 3).join(", ")));
  if (r.transit) c.append(el("div", "mut", "Transit: " + r.transit));
  if (r.allergens_present?.length) c.append(el("div", "mut", "Contains: " + r.allergens_present.join(", ")));
  const acts = el("div", "card-acts"); acts.append(mapLink(r), saveButton(r)); c.append(acts);
  return c;
}
function attCard(s) {
  const c = el("article", "card");
  c.append(el("h3", null, s.name));
  const row = el("div");
  (s.categories || []).slice(0, 3).forEach((t) => row.append(el("span", "badge", t.replace("_", " "))));
  if (s.confidence === "low") row.append(el("span", "badge warn", "Details unverified"));
  c.append(row);
  c.append(el("div", "mut", [s.city, s.hours, s.fee_myr?.[1] > 0 ? `RM${s.fee_myr[0]}–${s.fee_myr[1]}` : "Free"].filter(Boolean).join(" · ")));
  if (s.transit) c.append(el("div", "mut", "Transit: " + s.transit));
  if (s.etiquette) c.append(el("div", "mut", "Note: " + s.etiquette));
  const acts = el("div", "card-acts"); acts.append(mapLink(s), saveButton(s)); c.append(acts);
  return c;
}
function renderCards(host, cards) {
  host.replaceChildren();
  if (!cards) return;
  if (cards.note === "few_verified_halal") host.append(el("div", "notice", "Few verified-halal places matched, so unverified ones are included and clearly labelled."));
  if (cards.days) {
    for (const d of cards.days) {
      host.append(el("div", "daylabel", "Day " + d.day));
      const g = el("div", "cards");
      d.stops.forEach((s) => g.append(attCard(s)));
      (d.meals || []).forEach((m) => g.append(restCard(m)));
      host.append(g);
    }
  } else if (cards.items?.length) {
    const g = el("div", "cards");
    cards.items.forEach((r) => g.append(restCard(r)));
    host.append(g);
  }
}

// ---------------------------------------------------------------- pipeline panel (R4, R5)
function promptBlock(label, text, clipped) {
  const b = el("div", "pblock");
  const head = el("header");
  head.append(el("span", null, label));
  const cp = el("button", "act", "Copy", { type: "button", "aria-label": "Copy " + label });
  cp.onclick = async () => { toast((await copyText(text)) ? "Prompt copied" : "Copy failed"); };
  head.append(cp);
  b.append(head, el("pre", null, text));
  if (clipped) b.append(el("div", "notice", "Long prompts are clipped in this view. The model received the full text."));
  return b;
}
function kv(pairs) {
  const d = el("div", "kv");
  for (const [k, v] of pairs) if (v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && !v.length)) d.append(el("span", "badge", `${k}: ${Array.isArray(v) ? v.join(", ") : v}`));
  return d;
}
function scoreTable(rows, cols) {
  const wrap = el("div", "tbl-wrap");
  const t = el("table", "tbl");
  const head = el("tr");
  cols.forEach((c) => head.append(el("th", null, c.h)));
  t.append(head);
  const max = Math.max(0.0001, ...rows.map((r) => Number(r.score ?? r.relevance ?? 0)));
  rows.forEach((r, i) => {
    const tr = el("tr");
    for (const c of cols) {
      const td = el("td", c.num ? "num" : null);
      if (c.bar) { const b = el("div", "bar"); const s = el("span"); s.style.width = Math.max(2, Math.round((Number(c.v(r, i)) / max) * 100)) + "%"; b.append(s); td.append(b); }
      else td.textContent = c.v(r, i);
      tr.append(td);
    }
    t.append(tr);
  });
  wrap.append(t);
  return wrap;
}

function stepBody(key, s, trace) {
  const frag = document.createDocumentFragment();
  if (key === "understand") {
    frag.append(kv([["method", s.method === "ai" ? "AI (" + (s.model || "") + ")" : "rules (AI unavailable)"], ["intent", s.result?.intent], ["region", s.result?.region], ["language", s.result?.language],
      ["halal", s.result?.halal_required ? "required" : null], ["avoid", s.result?.avoid_allergens], ["days", s.result?.days], ["near me", s.result?.near_me ? "yes" : null]]));
    if (s.note) frag.append(el("div", "step-sum", s.note));
    const d = el("details");
    d.append(el("summary", null, "Show the prompt and the model output"));
    if (s.system) d.append(promptBlock("System prompt", s.system));
    if (s.user) d.append(promptBlock("User message", s.user));
    if (s.raw) d.append(promptBlock("Model output (JSON)", s.raw));
    if (s.reason) d.append(el("div", "notice", "Why rules were used: " + s.reason));
    frag.append(d);
  } else if (key === "search") {
    frag.append(kv([["searching", s.kind], ["method", s.method === "semantic" ? "semantic (bge-m3 embeddings)" : s.method === "keyword" ? "keyword (embeddings unavailable)" : null], ["rows after SQL filters", s.sql_rows], ["candidates scored", s.candidates]]));
    if (s.filters?.length) { const f = el("div", "kv"); s.filters.forEach((x) => f.append(el("span", "badge", x))); frag.append(el("div", "step-sum", "Hard filters applied before any AI ranking:"), f); }
    if (s.halal_fallback) frag.append(el("div", "notice", "Few verified-halal places existed, so unverified ones were allowed and labelled."));
    if (s.top?.length) {
      const d = el("details");
      d.append(el("summary", null, `Top ${s.top.length} by similarity`));
      d.append(scoreTable(s.top, [{ h: "#", v: (r, i) => i + 1, num: true }, { h: "Place", v: (r) => r.name }, { h: "Score", v: (r) => r.score, num: true }, { h: "", v: (r) => r.score, bar: true }]));
      frag.append(d);
    }
  } else if (key === "rerank") {
    frag.append(kv([["method", s.method === "ai" ? "AI reranker (" + (s.model || "") + ")" : s.method === "skipped" ? "skipped (one candidate)" : "similarity order (reranker unavailable)"], ["inputs", s.inputs]]));
    if (s.note) frag.append(el("div", "step-sum", s.note));
    if (s.results?.length) {
      const d = el("details");
      d.append(el("summary", null, "Show the new ranking"));
      d.append(scoreTable(s.results, [{ h: "New", v: (r, i) => i + 1, num: true }, { h: "Place", v: (r) => r.name }, { h: "Relevance", v: (r) => (r.relevance == null ? "–" : r.relevance), num: true },
        { h: "Was", v: (r) => "#" + r.before, num: true }]));
      frag.append(d);
    }
  } else if (key === "generate") {
    frag.append(kv([["method", s.method === "ai" ? "AI (" + (s.model || "") + ")" : s.method === "template" ? "template (AI unavailable)" : s.method], ["first word", s.ttft_ms != null ? fmtMs(s.ttft_ms) : null], ["characters", s.chars], ["places in prompt", s.context_items]]));
    if (s.note) frag.append(el("div", "step-sum", s.note));
    if (s.prompt) {
      const d = el("details");
      d.append(el("summary", null, `Show the prompt sent to the model (${s.prompt_chars} characters)`));
      d.append(promptBlock("Answer prompt", s.prompt, s.prompt_clipped));
      frag.append(d);
    }
    if (s.reason) frag.append(el("div", "notice", "Why: " + s.reason));
  }
  return frag;
}

function stepSummary(key, s) {
  if (!s) return "";
  if (s.status === "running") return "Working…";
  if (key === "understand" && s.result) return `${s.result.intent || ""}${s.result.region ? " · " + s.result.region : ""}${s.result.halal_required ? " · halal" : ""}${s.result.avoid_allergens?.length ? " · no " + s.result.avoid_allergens.join("/") : ""}`;
  if (key === "search" && s.candidates != null) return `${s.sql_rows} rows after filters → ${s.candidates} candidates`;
  if (key === "rerank" && s.results) return `${s.results.length} kept from ${s.inputs}`;
  if (key === "generate") return s.method === "template" ? "template answer" : s.chars ? `${s.chars} characters` : s.note || "";
  return s.note || "";
}

function renderPipeline(m, ol, finished) {
  const steps = m.trace?.steps || {};
  const list = steps.shortcut ? [{ key: "shortcut", title: "Instant reply" }] : STEPS;
  ol.replaceChildren();
  for (const def of list) {
    let s = steps[def.key];
    let status = s ? (s.status === "start" ? "running" : s.status) : (finished ? "skipped" : "pending");
    if (s && s.status === "start" && finished) status = "failed";
    if (steps.clarify && ["search", "rerank", "generate"].includes(def.key) && !s) status = "skipped";
    const li = el("li", "step"); li.dataset.status = status; li.dataset.step = def.key;
    const dot = el("span", "dot", status === "done" ? "" : status === "failed" ? "!" : status === "skipped" ? "–" : status === "running" ? "…" : String(list.indexOf(def) + 1), { "aria-hidden": "true" });
    if (status === "done") dot.append(icon("check", 14));
    const body = el("div");
    const h = el("div", "step-h");
    h.append(el("b", null, def.title), el("span", "badge " + (status === "failed" ? "bad" : status === "skipped" ? "warn" : ""), status === "done" ? "done" : status));
    if (s?.ms != null) h.append(el("span", "ms", fmtMs(s.ms)));
    body.append(h);
    const sum = stepSummary(def.key, s && { ...s, status });
    if (sum) body.append(el("div", "step-sum", sum));
    if (s && s.status !== "start") body.append(def.key === "shortcut" ? el("div", "step-sum", s.note) : stepBody(def.key, s, m.trace));
    if (status === "skipped" && steps.clarify && def.key === "search") body.append(el("div", "step-sum", steps.clarify.note));
    li.append(dot, body);
    ol.append(li);
  }
}

// One quiet status line above the answer: a live label while generating, "Completed N steps in T" when done.
// Clicking it opens the step details IN PLACE, directly underneath (never off-screen below a long answer).
const STRIP_LABEL = { understand: "Understand", search: "Search", rerank: "Rerank", generate: "Answer", shortcut: "Instant reply" };
const LIVE_LABEL = { understand: "Understanding your question…", search: "Searching the knowledge base…", rerank: "Ranking the best matches…", generate: "Writing the answer…", shortcut: "Replying…" };
function stepStatus(m, key, finished) {
  const steps = m.trace?.steps || {};
  const s = steps[key];
  if (s) return s.status === "start" ? (finished ? "failed" : "running") : s.status;
  if (steps.clarify && ["search", "rerank", "generate"].includes(key)) return "skipped";
  return finished ? "skipped" : "pending";
}
function stripText(m, finished) {
  const steps = m.trace?.steps || {};
  const keys = steps.shortcut ? ["shortcut"] : STEPS.map((x) => x.key);
  const sts = keys.map((k) => stepStatus(m, k, finished));
  const failed = keys.find((k, i) => sts[i] === "failed");
  const running = keys.find((k, i) => sts[i] === "running");
  const t = m.trace?.total;
  if (failed) return { state: "failed", text: "Stopped at: " + STRIP_LABEL[failed] };
  if (!finished) return { state: "running", text: running ? LIVE_LABEL[running] : "Working…" };
  if (steps.shortcut) return { state: "done", text: "Instant reply, no search needed" };
  if (steps.clarify) return { state: "done", text: "Asked a follow-up question" };
  const done = sts.filter((x) => x === "done").length;
  return { state: "done", text: "Completed " + done + " step" + (done === 1 ? "" : "s") + (t ? " in " + fmtMs(t) : "") };
}
function renderStrip(m, strip, finished, open) {
  const { state, text } = stripText(m, finished);
  strip.replaceChildren();
  const ind = el("span", "ind", null, { "aria-hidden": "true" }); ind.dataset.state = state;
  if (state === "done") ind.append(icon("check", 12)); else if (state === "failed") ind.textContent = "!";
  const chev = el("span", "chev"); chev.append(icon("chevron", 14));
  strip.append(ind, el("span", "strip-text", text), chev);
  strip.dataset.state = state;
  strip.setAttribute("aria-label", text + ". " + (open ? "Hide" : "Show") + " details");
}

// ---------------------------------------------------------------- message DOM
function mountUser(m) {
  const row = el("div", "msg user"); row.dataset.id = m.id;
  const b = el("div", "bubble", m.content);
  row.append(b);
  $("#log").append(row);
}
function lastBotId() { const c = activeChat(); for (let i = c.messages.length - 1; i >= 0; i--) if (c.messages[i].role === "assistant") return c.messages[i].id; return null; }

function mountBot(m, streaming) {
  const row = el("div", "msg bot"); row.dataset.id = m.id; row.dataset.testid = "bot-message"; row.setAttribute("data-testid", "bot-message");
  const body = el("div", "body");
  const bubble = el("div", "bubble"); bubble.setAttribute("data-testid", "bot-text");
  const errHost = el("div");
  const cardsHost = el("div");
  const notes = el("div");
  const actions = el("div", "actions");
  // Pipeline (R4): a slim progress strip ABOVE the answer; the full details sit BELOW it, closed until asked for,
  // so the answer stays the focus.
  const pipe = el("div", "pipe"); pipe.setAttribute("data-testid", "pipeline");
  const detailsId = "pd-" + m.id;
  const strip = el("button", "strip", null, { type: "button", "aria-expanded": "false", "aria-controls": detailsId, "data-testid": "pipeline-toggle" });
  const details = el("section", "pipe-details", null, { id: detailsId, "aria-label": "How this answer was made", "data-testid": "pipeline-details" });
  details.hidden = true;
  const ol = el("ol", "steps");
  details.append(ol);
  pipe.append(strip, details);
  body.append(pipe, bubble, errHost, cardsHost, notes, actions);
  row.append(body);
  $("#log").append(row);
  strip.onclick = () => {
    details.hidden = !details.hidden;
    strip.setAttribute("aria-expanded", String(!details.hidden));
    refs.setPipe();
    if (!details.hidden) details.scrollIntoView({ block: "nearest", behavior: "smooth" }); // never leave the opened panel off-screen
  };

  const refs = { row, bubble, errHost, cardsHost, notes, actions, pipe, ol, details, strip, m };
  refs.setText = () => { bubble.innerHTML = renderMd(m.content); bubble.classList.toggle("typing", !m.finished && !!streaming); };
  refs.setPipe = () => { renderStrip(m, strip, !!m.finished, !details.hidden); renderPipeline(m, ol, !!m.finished); };
  refs.setCards = () => renderCards(cardsHost, m.cards);
  refs.setNotes = () => {
    notes.replaceChildren();
    if (m.degraded?.length && !m.error) notes.append(el("div", "notice", "Simplified mode: some AI features were busy, but your halal and allergy filters were still applied."));
    for (const n of m.notices || []) if (n) notes.append(el("div", "notice", n));
  };
  refs.setError = () => {
    errHost.replaceChildren();
    if (!m.error) return;
    const box = el("div", "err-box", null, { role: "alert" });
    box.append(el("span", null, m.error.detail + (m.error.ref ? "  (ref: " + m.error.ref + ")" : "")));
    if (m.error.signin) box.append(el("a", "btn primary", "Sign in with Google", { href: signInUrl("/"), "data-testid": "signin-error" }));
    else {
      const retry = el("button", "btn", "Try again", { type: "button", "data-testid": "retry" });
      retry.onclick = () => regenerate(m.id);
      box.append(retry);
    }
    errHost.append(box);
  };
  refs.setActions = () => buildActions(refs);
  refs.setText(); refs.setCards(); refs.setNotes(); refs.setError(); refs.setPipe(); refs.setActions();
  if (!m.trace || !Object.keys(m.trace.steps || {}).length) pipe.hidden = true;
  return refs;
}

document.addEventListener("click", (e) => { if (!e.target.closest(".menu") && !e.target.closest("[data-share]")) closeMenus(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeMenus(); if (drawerOpen()) closeDrawer(); } });

function buildActions(refs) {
  const { m, actions } = refs;
  actions.replaceChildren();
  if (!m.finished || (!m.content && !m.cards)) return;
  const copy = actBtn("copy", "Copy", { type: "button", "data-testid": "copy" });
  copy.onclick = async () => { const ok = await copyText(toPlain(m.content)); toast(ok ? "Answer copied" : "Couldn't copy. Select the text and copy it manually."); };
  const share = actBtn("share", "Share", { type: "button", "aria-haspopup": "menu", "data-share": "1", "data-testid": "share" });
  share.onclick = (e) => { e.stopPropagation(); const had = actions.querySelector(".menu"); closeMenus(); if (!had) openShareMenu(refs, share); };
  const up = actBtn("up", "", { type: "button", "aria-label": "Good answer", "aria-pressed": String(m.feedback === "up"), "data-testid": "thumb-up" });
  const down = actBtn("down", "", { type: "button", "aria-label": "Bad answer", "aria-pressed": String(m.feedback === "down"), "data-testid": "thumb-down" });
  const rate = async (r) => {
    if (m.feedback === r) return;
    m.feedback = r; up.setAttribute("aria-pressed", String(r === "up")); down.setAttribute("aria-pressed", String(r === "down")); save();
    if (m.request_id) { try { await fetch("/api/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ request_id: m.request_id, rating: r }) }); } catch { /* best effort */ } }
    toast("Thanks for the feedback");
  };
  up.onclick = () => rate("up"); down.onclick = () => rate("down");
  actions.append(copy, share, up, down);
  if (m.id === lastBotId()) {
    const re = actBtn("refresh", "Regenerate", { type: "button", "data-testid": "regenerate" });
    re.onclick = () => regenerate(m.id);
    actions.append(re);
  }
}

// ---------------------------------------------------------------- share (R7)
function conversationUpTo(m) {
  const c = activeChat(); const out = [];
  for (const x of c.messages) { out.push({ role: x.role, content: x.role === "assistant" ? toPlain(x.content) : x.content }); if (x.id === m.id) break; }
  return out.filter((x) => x.content).slice(-20); // the server accepts at most 20 messages
}
function shareTextFor(m) {
  const c = activeChat(); const i = c.messages.findIndex((x) => x.id === m.id);
  const q = i > 0 ? c.messages[i - 1].content : "";
  return `${q ? q + "\n\n" : ""}${toPlain(m.content)}\n\n— cuti2u ${location.origin}`;
}
function openShareMenu(refs, anchor) {
  const { m, actions } = refs;
  const menu = el("div", "menu", null, { role: "menu" });
  const t = el("button", null, "Share text…", { type: "button", role: "menuitem", "data-testid": "share-text" });
  t.onclick = async () => {
    const text = shareTextFor(m);
    closeMenus();
    if (navigator.share) { try { await navigator.share({ title: "cuti2u", text }); return; } catch (e) { if (e.name === "AbortError") return; } }
    toast((await copyText(text)) ? "Copied. Paste it into any chat." : "Couldn't copy");
  };
  const l = el("button", null, "Create a link (valid 30 days)", { type: "button", role: "menuitem", "data-testid": "share-link" });
  l.onclick = async () => {
    l.disabled = true; l.textContent = "Creating link…";
    try {
      const res = await fetch("/api/share", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: activeChat().title, messages: conversationUpTo(m) }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.detail || "Could not create the link.");
      menu.replaceChildren();
      const row = el("div", "linkrow");
      const input = el("input", null, null, { type: "text", readonly: "", "aria-label": "Share link", "data-testid": "share-url" });
      input.value = d.url;
      const cp = el("button", "btn primary", "Copy link", { type: "button" });
      cp.onclick = async () => { toast((await copyText(d.url)) ? "Link copied" : "Couldn't copy"); };
      row.append(el("span", null, "Anyone with this link can read this conversation for 30 days. Don't share anything private."), input, cp);
      menu.append(row);
      input.select(); input.focus();
    } catch (e) { l.disabled = false; l.textContent = "Create a link (valid 30 days)"; toast(e.message || "Could not create the link."); }
  };
  menu.append(t, l);
  actions.append(menu);
  t.focus();
}

// ---------------------------------------------------------------- chat render
function renderChat() {
  const c = activeChat();
  $("#chatTitle").textContent = c ? c.title : "New chat";
  const log = $("#log");
  log.replaceChildren();
  live = null;
  if (!c || !c.messages.length) {
    const hero = el("div", "hero");
    hero.append(el("h2", null, "Where to in Malaysia?"), el("p", "mut", "Plan a trip or find food that fits your halal and allergy needs. Try one of these:"));
    const chips = el("div", "chips");
    SAMPLES.forEach((s) => { const b = el("button", "chip", null, { type: "button", "data-testid": "sample" }); b.append(el("span", null, s), icon("arrow", 16)); b.onclick = () => send(s); chips.append(b); });
    hero.append(chips);
    if (gated) { hero.replaceChildren(el("h2", null, "Sign in to start"), el("p", "mut", "cuti2u asks you to sign in with Google before chatting. Your chats and saved trips then follow you across devices."), el("a", "btn primary", "Sign in with Google", { href: signInUrl("/"), "data-testid": "gate-signin" })); }
    log.append(hero);
    return;
  }
  for (const m of c.messages) { if (m.role === "user") mountUser(m); else mountBot(m, false); }
  log.scrollTop = log.scrollHeight;
}

// ---------------------------------------------------------------- sending (R1)
async function readSSE(res, onEvent) {
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const block = buf.slice(0, i); buf = buf.slice(i + 2);
      const ev = /^event: (\w+)/.exec(block)?.[1];
      const raw = block.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("");
      let d = {}; try { d = JSON.parse(raw || "{}"); } catch { continue; }
      onEvent(ev, d);
    }
  }
}

// Send is disabled while generating (the Stop button takes its place), when offline, and when the box is empty.
function refreshSend() { $("#send").disabled = busy || !navigator.onLine || !$("#q").value.trim(); }
function setBusy(v) {
  busy = v;
  $("#send").hidden = v; $("#stop").hidden = !v;
  document.querySelectorAll(".chip").forEach((b) => { b.disabled = v; }); // sample chips too; typing stays enabled to draft the next question
  refreshSend();
}

function historyFor(chat, beforeIdx) {
  return chat.messages.slice(0, beforeIdx).filter((m) => m.content && !m.error).slice(-8).map((m) => ({ role: m.role, content: toPlain(m.content).slice(0, 1500) }));
}

async function send(text) {
  text = String(text ?? "").trim();
  if (!text || busy) return;
  if (!navigator.onLine) { toast("You're offline. Please reconnect and try again."); return; }
  if (text.length > 1000) { toast("Please keep your message under 1000 characters."); return; }
  let chat = activeChat() || newChat();
  const user = { id: uid(), role: "user", content: text, ts: Date.now() };
  chat.messages.push(user);
  if (chat.title === "New chat") chat.title = text.replace(/\s+/g, " ").slice(0, 40);
  chat.updated = Date.now();
  const q = $("#q"); q.value = ""; autosize(); updateCount();
  renderSidebar(); renderChat(); // shows the user's message; the bot message is mounted by run()
  const bot = { id: uid(), role: "assistant", content: "", cards: null, trace: { steps: {} }, notices: [], ts: Date.now(), finished: false };
  chat.messages.push(bot);
  await run(chat, user, bot);
}

async function run(chat, user, bot) {
  setBusy(true);
  const idx = chat.messages.indexOf(bot);
  const refs = live = mountBotInLog(bot);
  const log = $("#log");
  ctrl = new AbortController();
  const t0 = Date.now();
  refs.pipe.hidden = false; refs.setPipe(); // the strip shows live progress; details stay closed so the answer keeps the focus
  let raf = 0;
  const paint = () => { raf = 0; refs.setText(); if (nearBottom(log)) log.scrollTop = log.scrollHeight; };
  try {
    const payload = JSON.stringify({ message: user.content, history: historyFor(chat, idx - 1), profile, mode, location: loc, session, trip_id: activeTripId() || undefined });
    const post = () => fetch("/api/chat", { method: "POST", signal: ctrl.signal, headers: { "content-type": "application/json" }, body: payload });
    const human = () => ensureHuman().catch((e) => { throw Object.assign(e, { human: true }); }); // Turnstile for guests (R30)
    await human();
    let res = await post();
    if (res.status === 403) { // the pass may have expired server-side: check once more and retry once
      const j = await res.clone().json().catch(() => ({}));
      if (j.code === "human_check_required") { resetHuman(); await human(); res = await post(); }
    }
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      const wait = res.headers.get("retry-after");
      bot.error = { detail: (err.detail || "Something went wrong (" + res.status + ").") + (res.status === 429 && wait ? ` Try again in ${wait}s.` : ""), ref: err.request_id, signin: res.status === 401 };
    } else {
      await readSSE(res, (ev, d) => {
        if (ev === "trace") {
          const prev = bot.trace.steps[d.step] || {};
          bot.trace.steps[d.step] = { ...prev, ...d };
          refs.setPipe();
        } else if (ev === "meta") {
          bot.cards = d.cards; bot.request_id = d.request_id; bot.degraded = d.degraded; bot.query = d.query;
          refs.setCards(); refs.setNotes();
        } else if (ev === "delta") {
          bot.content += d.text;
          if (!raf) raf = requestAnimationFrame(paint);
        } else if (ev === "notice") {
          if (d.detail) bot.notices.push(d.detail);
          if (d.code === "fallback_answer") (bot.degraded = bot.degraded || []).includes("template_answer") || bot.degraded.push("template_answer");
          refs.setNotes();
        } else if (ev === "error") {
          bot.error = { detail: d.detail || "Something went wrong.", ref: d.request_id };
        }
      });
    }
  } catch (e) {
    if (e.name === "AbortError") { bot.notices.push("Stopped."); }
    else if (e.human) bot.error = { detail: e.message, ref: null };
    else bot.error = { detail: navigator.onLine ? "The connection was interrupted." : "You're offline. Please reconnect and try again.", ref: null };
  } finally {
    if (raf) cancelAnimationFrame(raf);
    bot.finished = true;
    bot.trace.total = Date.now() - t0;
    refs.setText(); refs.setCards(); refs.setNotes(); refs.setError(); refs.setPipe(); refs.setActions();
    if (!Object.keys(bot.trace.steps).length) { refs.pipe.hidden = true; refs.details.hidden = true; }
    chat.updated = Date.now();
    save(); renderSidebar(); syncChat(chat);
    setBusy(false); ctrl = null;
    log.scrollTop = log.scrollHeight;
    $("#q").focus();
  }
}
function mountBotInLog(bot) { return mountBot(bot, true); }

function regenerate(botId) {
  if (busy) return;
  const chat = activeChat();
  const i = chat.messages.findIndex((m) => m.id === botId);
  if (i < 1 || chat.messages[i - 1].role !== "user") return;
  const user = chat.messages[i - 1];
  chat.messages.splice(i);
  renderChat();
  const bot = { id: uid(), role: "assistant", content: "", cards: null, trace: { steps: {} }, notices: [], ts: Date.now(), finished: false };
  chat.messages.push(bot);
  run(chat, user, bot);
}


// ---------------------------------------------------------------- location (R12)
// Icon state is shown by colour AND a dot AND the accessible name, never colour alone.
const LOC_LABEL = { off: "off. Press to turn on", loading: "finding your position", on: "on", approx: "on, approximate", outside: "outside Malaysia, not used", error: "unavailable" };
function setLocState(state, extra) {
  const b = $("#locBtn");
  b.dataset.state = state;
  b.setAttribute("aria-label", "Location: " + LOC_LABEL[state] + (extra ? ", " + extra : ""));
  b.title = "Location: " + LOC_LABEL[state];
}
function showLocPop(v) { $("#locPanel").hidden = !v; $("#locBtn").setAttribute("aria-expanded", String(v)); }
function locOff() {
  loc = null;
  setLocState("off");
  showLocPop(false);
  toast("Location off");
}
function locPanel(head, body, warn) {
  showLocPop(true);
  $("#locHead").textContent = head;
  $("#locBody").textContent = body || "";
  const w = $("#locWarn"); w.hidden = !warn; w.textContent = warn || "";
}
const GEO_ERR = {
  1: "Permission denied. Allow location for this site in your browser settings, then press Refresh.",
  2: "Your device could not work out its position. Check that location services are on.",
  3: "Timed out waiting for a position. Try again, ideally with a clear view of the sky or Wi-Fi on.",
};
function locStart() {
  if (!navigator.geolocation) { setLocState("error"); locPanel("Location not available", "", "This browser cannot share a location."); return; }
  setLocState("loading");
  locPanel("Locating…", "Waiting for your device. Your browser may ask for permission.");
  navigator.geolocation.getCurrentPosition(async (p) => {
    const { latitude: lat, longitude: lng, accuracy } = p.coords;
    const when = new Date(p.timestamp).toLocaleTimeString();
    const coords = lat.toFixed(5) + ", " + lng.toFixed(5);
    $("#locMap").href = mapsUrl({ lat, lng });
    const acc = Math.round(accuracy);
    const accTxt = "Accuracy about ±" + (acc >= 1000 ? (acc / 1000).toFixed(1) + " km" : acc + " m");
    let warn = acc > 1000 ? "This is only an approximate position (likely from your network, not GPS), so \"near me\" results may be off." : "";
    let place = "";
    try {
      const res = await fetch("/api/whereami", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lat, lng }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.detail || "lookup failed");
      if (!d.in_malaysia_box) { warn = "This position is outside Malaysia, so it will NOT be used for \"near me\" answers. (If you are in Malaysia, your device or VPN is reporting the wrong place.)"; }
      else if (d.nearest?.length) {
        place = (d.city ? d.city + (d.region ? " (" + d.region + ")" : "") + ". " : "Not near any place in our data. ") + "Nearest in our data: " + d.nearest.map((n) => n.name + " " + n.dist_km + " km").join(" · ");
        if (!d.city && !warn) warn = "You are far from any place in our dataset, so results may be sparse.";
      }
    } catch { place = "Couldn't match your position to a place right now."; }
    if (!warn || !warn.startsWith("This position is outside")) loc = { lat, lng }; else loc = null; // outside Malaysia: server would ignore it, so don't pretend it is on
    setLocState(!loc ? "outside" : acc > 1000 ? "approx" : "on", accTxt.replace("Accuracy about ", "accuracy "));
    locPanel(loc ? "Location on: " + coords : coords, [accTxt, "updated " + when, place].filter(Boolean).join(" · "), warn);
  }, (err) => {
    loc = null; setLocState("error");
    locPanel("Couldn't get your location", "", GEO_ERR[err.code] || "Unknown error.");
  }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
}

// ---------------------------------------------------------------- mode picker (pill + dropdown)
const MODE_DEFS = [
  { id: "auto", icon: "auto", label: "Auto", desc: "I decide from your question" },
  { id: "food", icon: "food", label: "Food", desc: "Restaurants and dishes, halal-aware" },
  { id: "trip", icon: "trip", label: "Trip", desc: "Multi-day itineraries with meals" },
];
function closeModeMenu() { $("#modeMenu").hidden = true; $("#modeBtn").setAttribute("aria-expanded", "false"); }
function setMode(id) {
  const d = MODE_DEFS.find((x) => x.id === id) || MODE_DEFS[0];
  mode = d.id;
  $("#modeIcon").replaceChildren(icon(d.icon, 18)); $("#modeLabel").textContent = d.label;
  $("#modeBtn").setAttribute("aria-label", "Answer mode: " + d.label + ". Press to change");
  $("#modeMenu").querySelectorAll(".mi").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.mode === d.id)));
}
function initModeMenu() {
  const menu = $("#modeMenu");
  for (const d of MODE_DEFS) {
    const b = el("button", "mi", null, { type: "button", role: "menuitemradio", "data-mode": d.id, "aria-checked": "false", "data-testid": "mode-" + d.id });
    const t = el("b"); t.append(icon(d.icon, 16), document.createTextNode(d.label)); b.append(t, el("small", null, d.desc));
    b.onclick = () => { setMode(d.id); closeModeMenu(); $("#q").focus(); };
    menu.append(b);
  }
  setMode(mode);
  const open = () => {
    showLocPop(false);
    menu.hidden = false; $("#modeBtn").setAttribute("aria-expanded", "true");
    (menu.querySelector("[aria-checked=true]") || menu.querySelector(".mi")).focus();
  };
  $("#modeBtn").onclick = (e) => { e.stopPropagation(); if (menu.hidden) open(); else closeModeMenu(); };
  menu.addEventListener("keydown", (e) => {
    const items = [...menu.querySelectorAll(".mi")]; const i = items.indexOf(document.activeElement);
    if (e.key === "ArrowDown") { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
    else if (e.key === "Tab") closeModeMenu();
  });
}

// ---------------------------------------------------------------- account (R26-R29)
const AUTH_ERR = { denied: "Sign-in was cancelled.", expired: "That sign-in expired. Please try again.", exchange: "Google did not accept the sign-in. Please try again.", invalid: "Sign-in could not be verified. Please try again.", unavailable: "Sign-in is temporarily unavailable.", email_unverified: "Your Google email address is not verified." };
function renderAccount() {
  const a = $("#acct"); a.replaceChildren();
  $("#tripsBtn").hidden = !acct.signedIn;
  $("#delAcct").hidden = !acct.signedIn;
  $("#syncNote").textContent = acct.signedIn ? "Chats, trips and your profile sync to your account." : "Chats are saved only in this browser.";
  $("#profNote").textContent = acct.signedIn ? "Saved to your account and applied to every answer as a safety filter." : "Saved in this browser and applied to every answer as a safety filter.";
  if (!acct.ready) return;
  if (acct.signedIn) {
    const row = el("div", "acct-row");
    const who = el("span", "acct-name", acct.user.name || acct.user.email || "Signed in", { "data-testid": "acct-name" });
    who.prepend(icon("user", 16));
    const out = actBtn("logout", "Sign out", { type: "button", "data-testid": "sign-out" });
    out.onclick = async () => {
      out.disabled = true;
      // 1. save anything the server does not have yet; 2. only then end the session and clear this browser
      await flushDeletes(); const r = await flushChats(chats);
      const left = r.failed + pendingDeletes();
      if (left && !(await confirmBox("Some chats are not saved yet", `${left} change${left === 1 ? "" : "s"} could not be saved to your account (are you offline?). If you sign out now, ${left === 1 ? "it" : "they"} will be lost from this browser.`, "Sign out anyway"))) { out.disabled = false; return; }
      try { await signOut(); } catch (e) { toast(e.message); out.disabled = false; return; }
      wipeLocalAccountData();
      location.reload();
    };
    row.append(who, out); a.append(row);
  } else {
    a.append(el("a", "btn primary", "Sign in with Google", { href: signInUrl("/"), "data-testid": "sign-in" }));
  }
}
async function startAccount() {
  const q = new URLSearchParams(location.search);
  if (q.get("auth_error")) { toast(AUTH_ERR[q.get("auth_error")] || "Sign-in failed. Please try again."); history.replaceState(null, "", location.pathname); }
  await loadMe();
  // Whose chats are in this browser? The owner is recorded at sign-in. A mismatch means the session ended (expired, or signed out elsewhere)
  // or another person signed in: those chats must not be shown to, or merged into, the wrong account. Offline = unknown, so keep everything.
  const owner = store.get(LS.owner);
  if (!acct.offline && owner && (!acct.signedIn || owner !== acct.user.id)) { wipeLocalAccountData(); newChat(); }
  if (acct.signedIn) store.set(LS.owner, acct.user.id);
  renderAccount();
  gated = acct.loginRequired && !acct.signedIn;
  $("#q").disabled = gated;
  if (gated) renderChat();
  if (!acct.signedIn) return;
  const sp = acct.profile || { halal: false, vegetarian: false, allergens: [] };
  const serverEmpty = !sp.halal && !sp.vegetarian && !sp.allergens.length;
  if (serverEmpty && (profile.halal || profile.vegetarian || profile.allergens.length)) pushProfile(profile).catch(() => {});
  else if (!serverEmpty) { profile = { halal: !!sp.halal, vegetarian: !!sp.vegetarian, allergens: sp.allergens.filter((x) => ALLERGENS.includes(x)) }; store.set(LS.profile, JSON.stringify(profile)); }
  const r = await mergeChats(chats, uid);
  chats = r.chats;
  if (r.changed) { if (!chats.length) newChat(); save(); if (!busy) { if (!activeChat()) activeId = chats[0]?.id; renderChat(); } }
  renderSidebar();
  await refreshTrips();
}

// ---------------------------------------------------------------- composer + wiring
function autosize() { const q = $("#q"); q.style.height = "auto"; q.style.height = Math.min(q.scrollHeight, 160) + "px"; }
function updateCount() { const n = $("#q").value.length; $("#count").textContent = n > 800 ? `${n}/1000` : ""; refreshSend(); }

function init() {
  loadState();
  if (!chats.length) newChat(); else { activeId = chats[0].id; renderSidebar(); renderChat(); }
  if (storageBlocked) showBanner("Your browser blocks saving, so chats will be lost when you close this tab.");

  $("#pAl").append(...ALLERGENS.map((a) => { const l = el("label"); const i = el("input", null, null, { type: "checkbox", value: a }); l.append(i, " " + a.replace("_", " ")); return l; }));
  $("#f").addEventListener("submit", (e) => { e.preventDefault(); send($("#q").value); });
  $("#q").addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    if (busy) { toast("Please wait for the answer to finish, or press Stop."); return; }
    if (!$("#send").disabled) $("#f").requestSubmit();
  });
  $("#q").addEventListener("input", () => { autosize(); updateCount(); });
  $("#stop").onclick = () => ctrl?.abort();
  $("#newChat").onclick = () => { newChat(); closeDrawer(); $("#q").focus(); };
  $("#menuBtn").onclick = () => (drawerOpen() ? closeDrawer() : openDrawer());
  $("#scrim").onclick = closeDrawer;
  initModeMenu();
  // Location icon: off -> start; otherwise toggle the details popover.
  $("#locBtn").onclick = (e) => {
    e.stopPropagation(); closeModeMenu();
    const st = $("#locBtn").dataset.state;
    if (st === "off" || st === "error") locStart();
    else showLocPop($("#locPanel").hidden);
  };
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#locPanel") && !e.target.closest("#locBtn")) showLocPop(false);
    if (!e.target.closest("#modeMenu") && !e.target.closest("#modeBtn")) closeModeMenu();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!$("#locPanel").hidden) { showLocPop(false); $("#locBtn").focus(); }
    if (!$("#modeMenu").hidden) { closeModeMenu(); $("#modeBtn").focus(); }
  });
  $("#locRefresh").onclick = () => locStart();
  $("#locOff").onclick = () => locOff();
  $("#profBtn").onclick = () => {
    $("#pHalal").checked = profile.halal; $("#pVeg").checked = profile.vegetarian;
    $("#pAl").querySelectorAll("input").forEach((i) => { i.checked = profile.allergens.includes(i.value); });
    $("#prof").returnValue = ""; $("#prof").showModal();
  };
  $("#delAcct").onclick = async () => {
    $("#prof").close();
    if (!(await confirmBox("Delete your account?", "Your account, trips, shared trip links and synced chats are removed for good. Chats stored in this browser stay here.", "Delete everything"))) return;
    try { await deleteAccount(); chats.forEach((c) => { delete c.synced; }); store.del(LS.owner); clearPendingDeletes(); save(); /* kept here as plain guest chats */ toast("Account deleted"); setTimeout(() => location.reload(), 600); } catch (e) { toast(e.message); }
  };
  $("#prof").addEventListener("close", () => {
    if ($("#prof").returnValue !== "save") return;
    profile = { halal: $("#pHalal").checked, vegetarian: $("#pVeg").checked, allergens: [...$("#pAl").querySelectorAll("input:checked")].map((i) => i.value) };
    store.set(LS.profile, JSON.stringify(profile));
    if (acct.signedIn) pushProfile(profile).then(() => toast("Profile saved to your account"), () => toast("Saved here, but it could not sync to your account.")); else toast("Profile saved");
  });
  const net = () => { const off = !navigator.onLine; showBanner(off ? "You're offline. Messages can't be sent until you reconnect." : (storageBlocked ? "Your browser blocks saving, so chats will be lost when you close this tab." : "")); refreshSend(); };
  window.addEventListener("online", net); window.addEventListener("offline", net); net();
  autosize();
  initTrips();
  startAccount();
  window.addEventListener("online", syncAll);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") syncAll(); });
}
init();
