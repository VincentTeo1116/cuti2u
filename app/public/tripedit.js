// The trip editor in My trips > Places: places grouped under day headers, reorder by dragging the grip (mouse, touch, pen) or with the up/down
// buttons (keyboard, screen readers, small screens), and cross from one day to another the same way. The order itself is pure (tripviz.js).
import { el, icon, actBtn } from "/ui.js";
import { t, getLang } from "/i18n.js";
import { buildFlat, flatToItems, moveTo, moveStep, insertIndexFor, dateLabel } from "/tripviz.js";

const LOCALE = () => ({ en: "en-MY", ms: "ms-MY", zh: "zh-CN" }[getLang()] || "en-MY");

// entries: the trip's places in server order. makeRow(entry) builds the row with its own controls (tier, day, visited, swap, remove).
// save(items) persists [{id, day}] in the new order (the caller reloads the trip afterwards).
export function renderPlanEditor(entries, { start, makeRow, save }) {
  let flat = buildFlat(entries);
  const ul = el("ul", "plan-list", null, { "data-testid": "plan-list" });
  const rows = new Map();

  const nameOf = (e) => e.place?.name || t("place");
  const commit = async (next) => { flat = next; render(); await save(flatToItems(flat)); };

  const render = () => {
    ul.replaceChildren(); rows.clear();
    flat.forEach((x, i) => {
      if (x.t === "h") {
        const hasAfter = flat[i + 1] && flat[i + 1].t === "e";
        const li = el("li", "plan-head", null, { "data-testid": "day-head", "data-day": x.day === null ? "none" : String(x.day), ...(x.day ? { "data-wx-day": String(x.day) } : {}) });
        const label = x.day ? [t("Day {n}", { n: x.day }), dateLabel(start, x.day, LOCALE())].filter(Boolean).join(" · ") : t("Not scheduled yet");
        li.append(el("h3", "daylabel", label));
        if (!hasAfter) li.append(el("span", "mut plan-empty", t("Drop a place here")));
        ul.append(li);
        return;
      }
      const row = makeRow(x.e);
      row.dataset.entry = x.e.id;
      const grip = el("button", "grip", null, { type: "button", tabindex: "-1", "aria-hidden": "true", "data-testid": "drag-handle", title: t("Drag to reorder") });
      grip.append(icon("grip", 18));
      row.prepend(grip);
      const ctl = row.querySelector(".prow-ctl");
      const up = actBtn("up", "", { type: "button", "aria-label": t("Move {name} up", { name: nameOf(x.e) }), "data-testid": "move-up" });
      const down = actBtn("down", "", { type: "button", "aria-label": t("Move {name} down", { name: nameOf(x.e) }), "data-testid": "move-down" });
      up.onclick = () => commit(moveStep(flat, x.e.id, -1));
      down.onclick = () => commit(moveStep(flat, x.e.id, 1));
      if (ctl) ctl.append(up, down);
      grip.onpointerdown = (ev) => drag(ev, row, x.e.id, grip);
      rows.set(x.e.id, row);
      ul.append(row);
    });
  };

  // Pointer drag: the row follows the pointer, a line shows where it would land, release to drop. Esc or a cancelled pointer puts it back.
  const drag = (ev, row, id, grip) => {
    if (ev.button !== undefined && ev.button !== 0) return;
    ev.preventDefault();
    grip.setPointerCapture?.(ev.pointerId);
    const others = [...ul.children].filter((c) => c !== row);
    const mids = others.map((c) => { const r = c.getBoundingClientRect(); return r.top + r.height / 2; });
    const startY = ev.clientY;
    const line = el("li", "drop-line", null, { "aria-hidden": "true", "data-testid": "drop-line" });
    // the list scrolls while a place is held near its top or bottom edge, so a place can travel past what fits on screen
    const sc = (() => { for (let n = ul.parentElement; n && n !== document.body; n = n.parentElement) { const o = getComputedStyle(n).overflowY; if ((o === "auto" || o === "scroll") && n.scrollHeight > n.clientHeight) return n; } return document.scrollingElement; })();
    const s0 = sc.scrollTop, shift = () => sc.scrollTop - s0; // positions were measured before any scrolling
    let idx = insertIndexFor(mids, ev.clientY);
    const place = () => { idx = Math.max(1, insertIndexFor(mids, lastY + shift())); ul.insertBefore(line, others[idx] || null); };
    const follow = () => { row.style.transform = `translateY(${lastY - startY + shift()}px)`; };
    let lastY = ev.clientY, raf = 0;
    const tick = () => {
      const box = sc === document.scrollingElement ? { top: 0, bottom: innerHeight } : sc.getBoundingClientRect();
      const top = Math.max(box.top, 0), bottom = Math.min(box.bottom, innerHeight), edge = 56;
      const v = Math.abs(lastY - startY) < 12 ? 0 : lastY > bottom - edge ? Math.min(18, (lastY - (bottom - edge)) / 3 + 4) : lastY < top + edge ? -Math.min(18, (top + edge - lastY) / 3 + 4) : 0;
      if (v) { const before = sc.scrollTop; sc.scrollTop += v; if (sc.scrollTop !== before) { follow(); place(); } }
      raf = requestAnimationFrame(tick);
    };
    row.classList.add("dragging");
    place(); raf = requestAnimationFrame(tick);
    const move = (e) => { lastY = e.clientY; follow(); place(); };
    const end = (e, cancel) => {
      grip.removeEventListener("pointermove", move); grip.removeEventListener("pointerup", up); grip.removeEventListener("pointercancel", cancelled); document.removeEventListener("keydown", esc);
      cancelAnimationFrame(raf); row.classList.remove("dragging"); row.style.transform = ""; line.remove();
      if (!cancel) { const next = moveTo(flat, id, idx); if (next.map((x) => x.t === "e" ? x.e.id : x.day).join() !== flat.map((x) => x.t === "e" ? x.e.id : x.day).join()) commit(next); }
    };
    const up = (e) => end(e, false), cancelled = (e) => end(e, true);
    const esc = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); end(e, true); } };
    grip.addEventListener("pointermove", move); grip.addEventListener("pointerup", up); grip.addEventListener("pointercancel", cancelled); document.addEventListener("keydown", esc);
  };

  render();
  return ul;
}
