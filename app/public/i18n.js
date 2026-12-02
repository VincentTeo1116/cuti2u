// UI language (R31). The KEY IS THE ENGLISH TEXT: t("New chat") returns "New chat" in English and the entry from lang/ms.js or lang/zh.js otherwise.
// A missing translation falls back to English (never to an empty string), and tests/unit_v6.test.mjs fails when a t("...") text has no entry.
//   JS:    t("Rename chat {name}", { name })        placeholders are {word}
//   HTML:  <span data-t>New chat</span>              element text is the key
//          <textarea data-t-attr="aria-label placeholder" aria-label="Your message" placeholder="Ask ...">   listed attributes are keys
import ms from "/lang/ms.js";
import zh from "/lang/zh.js";
import msSetup from "/lang/ms.setup.js";
import zhSetup from "/lang/zh.setup.js";
import msPlan from "/lang/ms.plan.js";
import zhPlan from "/lang/zh.plan.js";
import msTrip from "/lang/ms.trip.js";
import zhTrip from "/lang/zh.trip.js";

export const LANGS = [
  { code: "en", label: "English" },
  { code: "ms", label: "Bahasa Melayu" },
  { code: "zh", label: "中文" },
];
// setup wizard / quiz strings live in their own files; they are merged here so one t() lookup finds everything
const DICT = { ms: { ...ms, ...msSetup, ...msPlan, ...msTrip }, zh: { ...zh, ...zhSetup, ...zhPlan, ...zhTrip } };
const CODES = LANGS.map((l) => l.code);
let lang = "en";
const listeners = [];

export const isLang = (l) => CODES.includes(l);
export function detectBrowserLang() {
  const l = String((typeof navigator !== "undefined" && (navigator.languages?.[0] || navigator.language)) || "en").toLowerCase();
  if (l.startsWith("zh")) return "zh";
  if (l.startsWith("ms") || l.startsWith("id")) return "ms"; // Indonesian readers understand Bahasa Melayu far better than English-only text
  return "en";
}
export const getLang = () => lang;
// Marks an English text that is translated later (gettext "N_"): use it in module-level constants, then call t(text) where it is rendered. Returns the text unchanged.
export const N_ = (s) => s;

export function t(key, vars) {
  let s = (lang !== "en" && DICT[lang] && DICT[lang][key]) || key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return s;
}

// Translate every marked element under root. The English original is remembered so switching back works.
export function applyDom(root = document) {
  for (const n of root.querySelectorAll("[data-t]")) {
    if (n.dataset.tSrc === undefined) n.dataset.tSrc = n.textContent.trim();
    n.textContent = t(n.dataset.tSrc);
  }
  for (const n of root.querySelectorAll("[data-t-attr]")) {
    for (const a of n.dataset.tAttr.split(/\s+/).filter(Boolean)) {
      const k = "tSrc" + a.replace(/(^|-)([a-z])/g, (_, __, c) => c.toUpperCase());
      if (n.dataset[k] === undefined) n.dataset[k] = n.getAttribute(a) || "";
      n.setAttribute(a, t(n.dataset[k]));
    }
  }
}

export function setLang(l) {
  lang = isLang(l) ? l : "en";
  if (typeof document !== "undefined") {
    document.documentElement.lang = lang === "zh" ? "zh-Hans" : lang;
    applyDom();
    // each page's own <title> and meta description are the keys (the share/trip/404 pages have different ones)
    const ti = document.querySelector("title"), md = document.querySelector('meta[name="description"]');
    if (ti) { if (ti.dataset.tSrc === undefined) ti.dataset.tSrc = ti.textContent.trim(); document.title = t(ti.dataset.tSrc); }
    if (md) { if (md.dataset.tSrc === undefined) md.dataset.tSrc = md.getAttribute("content") || ""; md.setAttribute("content", t(md.dataset.tSrc)); }
  }
  for (const fn of listeners) { try { fn(lang); } catch { /* a broken listener must not block the others */ } }
}
// Register a re-render callback; it runs after every setLang().
export const onLangChange = (fn) => { listeners.push(fn); };

// The language chosen at setup, read synchronously from the saved profile so the very first paint is already in the right language.
export function savedLang() {
  try { const l = JSON.parse(localStorage.getItem("cuti2u.profile.v1") || "null")?.lang; if (isLang(l)) return l; } catch { /* blocked or corrupt storage */ }
  return detectBrowserLang();
}
