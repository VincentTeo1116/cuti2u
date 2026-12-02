// Interactive map of Malaysia's 16 states for the trip planner (R36). Pure DOM + SVG (no library, nothing fetched: the outlines are in /map-my.js).
// Hover (mouse) or focus (keyboard) shows the state's name in a tooltip; click, Enter or Space toggles it.
// A selected state is darker AND carries a tick (colour is never the only signal). Tiny states get a larger invisible tap target and a dot.
import { PATHS, DRAW_ORDER, VIEWBOX } from "/map-my.js";
import { REGIONS } from "/regions.js";
import { t } from "/i18n.js";

const NS = "http://www.w3.org/2000/svg";
const S = (tag, attrs = {}) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); return e; };
const HIT = { PJY: 7, KUL: 8 }; // KL and Putrajaya sit about 16 map units apart: smaller targets so they do not cover each other

export function createMap({ onToggle }) {
  const wrap = document.createElement("div");
  wrap.className = "pl-map";
  const svg = S("svg", { viewBox: VIEWBOX.join(" "), role: "group", "aria-label": t("Map of Malaysia. Choose one or more states."), focusable: "false" });
  const tip = document.createElement("div");
  tip.className = "pl-tip"; tip.hidden = true; tip.setAttribute("aria-hidden", "true"); // the same text is on each state's accessible name
  wrap.append(svg, tip);
  const nodes = {};
  let coverage = {}, selected = new Set();

  const info = (c) => { const v = coverage[c]; return v ? t("{a} sights, {r} restaurants", { a: v.attractions, r: v.restaurants }) : ""; };
  const showTip = (c, x, y) => {
    tip.replaceChildren();
    const b = document.createElement("strong"); b.textContent = t(REGIONS[c].name);
    tip.append(b);
    const i = info(c);
    if (i) { const s = document.createElement("span"); s.textContent = i; tip.append(s); }
    tip.hidden = false;
    const w = wrap.getBoundingClientRect();
    const px = Math.max(4, Math.min(x - w.left + 12, w.width - tip.offsetWidth - 4));
    const py = Math.max(4, Math.min(y - w.top + 14, w.height - tip.offsetHeight - 4));
    tip.style.left = px + "px"; tip.style.top = py + "px";
  };
  const hideTip = () => { tip.hidden = true; };

  for (const code of DRAW_ORDER) {
    const { d, x, y } = PATHS[code];
    const tiny = REGIONS[code].tiny;
    const g = S("g", { class: "pl-st" + (tiny ? " tiny" : ""), "data-code": code, "data-testid": "map-" + code, tabindex: "0", role: "button", "aria-pressed": "false" });
    g.append(S("path", { d, class: "pl-shape" }));
    if (tiny) { g.append(S("circle", { cx: x, cy: y, r: HIT[code] || 13, class: "pl-hit" }), S("circle", { cx: x, cy: y, r: 3, class: "pl-dot" })); }
    else g.append(S("path", { d: `M${x - 5} ${y} l3.6 4 l6.4 -7.6`, class: "pl-tick" }));
    g.addEventListener("click", () => onToggle(code));
    g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onToggle(code); } });
    g.addEventListener("pointerenter", (e) => { if (e.pointerType !== "touch") showTip(code, e.clientX, e.clientY); });
    g.addEventListener("pointermove", (e) => { if (e.pointerType !== "touch" && !tip.hidden) showTip(code, e.clientX, e.clientY); });
    g.addEventListener("pointerleave", hideTip);
    // keyboard focus shows the name; a tap also focuses the state, but there the tooltip would just stay stuck on screen
    g.addEventListener("focus", () => { if (!g.matches(":focus-visible")) return; const r = g.getBoundingClientRect(); showTip(code, r.left + r.width / 2, r.top + r.height / 2); });
    g.addEventListener("blur", hideTip);
    nodes[code] = g;
    svg.append(g);
  }
  const names = () => { for (const c of Object.keys(nodes)) nodes[c].setAttribute("aria-label", t(REGIONS[c].name) + (info(c) ? ", " + info(c) : "")); };
  names();
  wrap.addEventListener("keydown", (e) => { if (e.key === "Escape" && !tip.hidden) hideTip(); });

  return {
    el: wrap,
    setSelected(set) {
      selected = new Set(set);
      for (const [c, g] of Object.entries(nodes)) { const on = selected.has(c); g.classList.toggle("on", on); g.setAttribute("aria-pressed", on ? "true" : "false"); }
    },
    setCoverage(c) { coverage = c || {}; names(); },
    node: (c) => nodes[c],
  };
}
