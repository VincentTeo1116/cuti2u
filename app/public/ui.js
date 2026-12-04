// Small shared UI helpers (DOM builder, inline-SVG icons, toast, clipboard, confirm box). No framework, no emoji, no inline styles (CSP).
import { t, N_ } from "/i18n.js";
export const $ = (s, r = document) => r.querySelector(s);
export function el(tag, cls, text, attrs) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  if (attrs) for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

export function googleSignInLink(href, testId) {
  const link = el("a", "btn primary google-signin", null, { href, ...(testId ? { "data-testid": testId } : {}) });
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 48 48"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("focusable", "false");
  const paths = [
    ["#4285F4", "M43.6 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11c-.5 2.7-2 4.9-4.3 6.4v5.3h6.9c4-3.7 6-9.2 6-15.7z"],
    ["#34A853", "M24 44c5.4 0 9.9-1.8 13.2-4.8l-6.9-5.3c-1.8 1.2-4.1 2-6.3 2-4.9 0-9.1-3.3-10.6-7.7H6.3v5.5C9.6 39.9 16.3 44 24 44z"],
    ["#FBBC05", "M13.4 28.2c-.4-1.2-.7-2.7-.7-4.2s.3-3 .7-4.2v-5.5H6.3C4.8 17.2 4 20.5 4 24s.8 6.8 2.3 9.7l5.5-4.3 1.6-1.2z"],
    ["#EA4335", "M24 10.1c3 0 5.7 1.1 7.8 3.1l5.8-5.8C34.1 4.2 29.4 2 24 2 16.3 2 9.6 6.1 6.3 12.3l7.1 5.5c1.5-4.4 5.7-7.7 10.6-7.7z"],
  ];
  for (const [fill, d] of paths) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("fill", fill); path.setAttribute("d", d); svg.append(path);
  }
  link.append(svg, el("span", null, t("Sign in with Google")));
  return link;
}

const SVGNS = "http://www.w3.org/2000/svg";
export const ICONS = {
  copy: "M9 9h11v11H9z|M5 15V4h11", share: "M12 15V3|M7 8l5-5 5 5|M5 13v7h14v-7",
  up: "M7 11v9H4v-9z|M7 11l4-7c1.5 0 2.5 1 2.5 2.5V9h5.5a1.5 1.5 0 0 1 1.5 1.8l-1.3 7a2 2 0 0 1-2 1.7H7",
  refresh: "M20 11a8 8 0 1 0-2.3 5.7|M20 4v7h-7", pencil: "M4 20h4L19 9l-4-4L4 16z", trash: "M5 7h14|M9 7V4h6v3|M7 7l1 13h8l1-13",
  plus: "M12 5v14|M5 12h14", sliders: "M4 7h10|M18 7h2|M4 17h2|M10 17h10|M14 5v4|M6 15v4", menu: "M4 6h16|M4 12h16|M4 18h16",
  chevron: "M6 9l6 6 6-6", check: "M5 12l5 5 9-10", send: "M12 19V5|M5 12l7-7 7 7", arrow: "M5 12h14|M13 6l6 6-6 6",
  pin: "M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z|M12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  auto: "M12 3v4|M12 17v4|M3 12h4|M17 12h4|M6 6l2.5 2.5|M15.5 15.5L18 18|M18 6l-2.5 2.5|M8.5 15.5L6 18",
  food: "M7 3v8|M4 3v5a3 3 0 0 0 6 0V3|M7 11v10|M17 3c-2 2-3 5-3 8h3v10",
  trip: "M9 4L4 6v14l5-2 6 2 5-2V4l-5 2z|M9 4v14|M15 6v14",
  bookmark: "M6 4h12v17l-6-4-6 4z", user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z|M4 21c0-4 4-6 8-6s8 2 8 6",
  logout: "M10 4H5v16h5|M15 8l4 4-4 4|M9 12h10", close: "M6 6l12 12|M18 6L6 18", gear: "M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z|M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0", camera: "M4 8h3l2-3h6l2 3h3v11H4z|M8.5 13a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0", back: "M19 12H5|M11 6l-6 6 6 6",
  route: "M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z|M18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4z|M8 17h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1|M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  print: "M7 9V3h10v6|M7 17H4v-7h16v7h-3|M7 14h10v7H7z", calendar: "M4 6h16v14H4z|M4 10h16|M8 3v5|M16 3v5",
  swap: "M4 8h14|M14 4l4 4-4 4|M20 16H6|M10 12l-4 4 4 4", left: "M15 5l-7 7 7 7", right: "M9 5l7 7-7 7", play: "M8 5v14l11-7z", pause: "M8 5v14|M16 5v14",
  zoom: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z|M20 20l-4-4|M11 8v6|M8 11h6", unzoom: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z|M20 20l-4-4|M8 11h6", list: "M9 6h11|M9 12h11|M9 18h11|M4 6h.01|M4 12h.01|M4 18h.01",
  mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z|M5 11a7 7 0 0 0 14 0|M12 18v3|M8 21h8", stop: "M7 7h10v10H7z",
  expand: "M4 9V4h5|M20 9V4h-5|M4 15v5h5|M20 15v5h-5",
  download: "M12 4v11|M7 11l5 5 5-5|M5 20h14", sun: "M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8|M12 2v2|M12 20v2|M4.9 4.9l1.4 1.4|M17.7 17.7l1.4 1.4|M2 12h2|M20 12h2|M4.9 19.1l1.4-1.4|M17.7 6.3l1.4-1.4", cloud: "M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9.5 4 4 0 0 1 17 18z", rain: "M7 15a4 4 0 0 1-.5-8A6 6 0 0 1 18 6.5 4 4 0 0 1 17 15z|M8 18l-1 3|M12 18l-1 3|M16 18l-1 3", storm: "M7 14a4 4 0 0 1-.5-8A6 6 0 0 1 18 5.5 4 4 0 0 1 17 14z|M12 11l-2 4h4l-2 4", ticket: "M3 9a2 2 0 0 0 0 6v3h18v-3a2 2 0 0 1 0-6V6H3z|M13 6v12", grip: "M9 5h.01|M15 5h.01|M9 12h.01|M15 12h.01|M9 19h.01|M15 19h.01",
};
export function icon(name, size = 18) {
  const s = document.createElementNS(SVGNS, "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: size, height: size, fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", focusable: "false" })) s.setAttribute(k, v);
  const down = name === "down";
  if (down) s.setAttribute("class", "flip");
  for (const d of (ICONS[down ? "up" : name] || "").split("|")) { const p = document.createElementNS(SVGNS, "path"); p.setAttribute("d", d); s.append(p); }
  return s;
}
export function actBtn(name, text, attrs) { const b = el("button", "act", null, attrs); b.append(icon(name, 16)); if (text) b.append(document.createTextNode(text)); return b; }

let toastTimer;
export function toast(msg) {
  const box = $("#toast");
  box.textContent = msg;
  box.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove("show"), 2600);
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall back below */ }
  const ta = el("textarea", "sr-copy"); ta.value = text; ta.setAttribute("readonly", ""); document.body.append(ta); ta.select();
  let ok = false; try { ok = document.execCommand("copy"); } catch { ok = false; }
  ta.remove();
  return ok;
}

// Promise-based use of the shared #confirm dialog; restores its default wording afterwards (the chat-delete code relies on it).
export function confirmBox(title, text, okLabel = t("Delete")) {
  return new Promise((resolve) => {
    const d = $("#confirm");
    const t0 = $("#confTitle").textContent, o0 = $("#confOk").textContent; // restored afterwards, so the language in force then is kept
    $("#confTitle").textContent = title; $("#confText").textContent = text; $("#confOk").textContent = okLabel;
    d.returnValue = "";
    d.onclose = () => { $("#confTitle").textContent = t0; $("#confOk").textContent = o0; d.onclose = null; resolve(d.returnValue === "ok"); };
    d.showModal();
  });
}

// Placeholder rows shown while something loads. Decorative (aria-hidden); the caller says "Loading" to assistive tech with a .sr text.
export function skeleton(rows = 3, kind = "row") {
  const w = el("div", "skel-wrap", null, { "aria-hidden": "true", "data-testid": "skeleton" });
  for (let i = 0; i < rows; i++) w.append(el("div", "skel skel-" + kind));
  return w;
}
export function closeMenus() { document.querySelectorAll(".menu").forEach((x) => { x._off?.(); x.remove(); }); }

// Places a popover next to its button, in the viewport (position: fixed), so the chat's scroll area and the message box can never cover it.
// Rule: a button in the lower half of the screen opens its menu ABOVE it, a button in the upper half opens it BELOW; if that side is too tight the other side is used,
// and the menu scrolls inside itself when neither side fits. It follows scrolling, resizing and its own content changes, and cleans up after itself.
export function placeMenu(menu, anchor) {
  const GAP = 8, EDGE = 8;
  const place = () => {
    if (!menu.isConnected || !anchor.isConnected) { off(); return; }
    const a = anchor.getBoundingClientRect(), vh = window.innerHeight, vw = window.innerWidth;
    menu.style.maxHeight = "";
    const natural = menu.offsetHeight, w = menu.offsetWidth;
    const room = { up: a.top - GAP - EDGE, down: vh - a.bottom - GAP - EDGE };
    let dir = a.top + a.height / 2 > vh / 2 ? "up" : "down";
    if (room[dir] < natural && room[dir === "up" ? "down" : "up"] > room[dir]) dir = dir === "up" ? "down" : "up";
    const h = Math.min(natural, Math.max(120, room[dir]));
    menu.style.maxHeight = h + "px";
    menu.style.top = (dir === "up" ? a.top - GAP - h : a.bottom + GAP) + "px";
    menu.style.left = Math.max(EDGE, Math.min(a.left, vw - w - EDGE)) + "px";
    menu.dataset.dir = dir;
  };
  const ro = new ResizeObserver(place);
  // The height is capped to the space available, so a menu that is capped cannot report that its content grew: also watch the content itself
  const mo = new MutationObserver(place);
  anchor.setAttribute("aria-expanded", "true"); // the button looks 'open' while its menu is showing
  const off = () => { anchor.removeAttribute("aria-expanded"); ro.disconnect(); mo.disconnect(); window.removeEventListener("scroll", place, true); window.removeEventListener("resize", place); };
  menu._off = off;
  ro.observe(menu); mo.observe(menu, { childList: true, subtree: true, characterData: true }); window.addEventListener("scroll", place, true); window.addEventListener("resize", place);
  place();
}

// Enumerations the UI prints raw (dataset categories, cuisines, allergens): English display text -> translation; anything unknown is shown as is.
const KNOWN = {
  category: [N_("modern city"), N_("nature"), N_("religious cultural"), N_("heritage"), N_("market"), N_("shopping"), N_("wildlife"), N_("museum art"), N_("adventure"), N_("beach"), N_("theme park"), N_("island")],
  cuisine: [N_("chinese"), N_("indian"), N_("mamak"), N_("western"), N_("malay"), N_("nyonya"), N_("peranakan"), N_("fusion"), N_("vegetarian"), N_("japanese"), N_("korean"), N_("cafe"), N_("dessert"), N_("seafood"), N_("thai"), N_("middle eastern"), N_("indigenous")],
  allergen: [N_("peanut"), N_("shellfish"), N_("fish"), N_("egg"), N_("dairy"), N_("gluten"), N_("soy"), N_("tree nut"), N_("sesame")],
};
export function label(kind, value) {
  const k = String(value).replace(/_/g, " ");
  return KNOWN[kind]?.includes(k) ? t(k) : k;
}
