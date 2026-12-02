// Calendar for choosing a trip's start and end date (R36). Own component (no library): month grid, range highlight, month names and weekdays in the chosen language,
// keyboard use (arrows, PageUp/PageDown, Home/End), past dates and dates beyond the limit are disabled. Dates are plain "YYYY-MM-DD" strings; no timezone maths happens here.
import { el, icon } from "/ui.js";
import { t, getLang } from "/i18n.js";
import { dayNumber, addDays } from "/plan.js";

const LOCALE = { en: "en-MY", ms: "ms-MY", zh: "zh-CN" };
const fmt = (iso, opts) => new Intl.DateTimeFormat(LOCALE[getLang()] || "en-MY", { ...opts, timeZone: "UTC" }).format(new Date(iso + "T00:00:00Z"));
const pad = (n) => String(n).padStart(2, "0");
const monthOf = (iso) => iso.slice(0, 7);
const monthShift = (ym, k) => { const [y, m] = ym.split("-").map(Number); const d = new Date(Date.UTC(y, m - 1 + k, 1)); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`; };
const weekdayMon0 = (iso) => (new Date(iso + "T00:00:00Z").getUTCDay() + 6) % 7; // Monday = 0

export function createCalendar({ min, max, start = "", end = "", onChange }) {
  let s = start, e = end, view = monthOf(s || min), cursor = s || min;
  const root = el("div", "cal", null, { "data-testid": "calendar" });
  const head = el("div", "cal-head");
  const prev = el("button", "icon", null, { type: "button", "aria-label": t("Previous month"), "data-testid": "cal-prev" }); prev.append(icon("back", 18));
  const next = el("button", "icon", null, { type: "button", "aria-label": t("Next month"), "data-testid": "cal-next" }); next.append(icon("arrow", 18));
  const title = el("div", "cal-title", null, { "aria-live": "polite" });
  head.append(prev, title, next);
  const wd = el("div", "cal-wd", null, { "aria-hidden": "true" });
  const grid = el("div", "cal-grid", null, { role: "group" });
  root.append(head, wd, grid);

  const inRange = (iso) => iso >= min && iso <= max;
  function draw() {
    title.textContent = fmt(view + "-01", { month: "long", year: "numeric" });
    grid.setAttribute("aria-label", title.textContent);
    wd.replaceChildren(...Array.from({ length: 7 }, (_, i) => el("span", null, fmt(addDays("2024-01-01", i), { weekday: "short" }))));
    prev.disabled = monthShift(view, -1) < monthOf(min);
    next.disabled = monthShift(view, 1) > monthOf(max);
    grid.replaceChildren();
    const first = view + "-01", lead = weekdayMon0(first);
    const total = new Date(Date.UTC(+view.slice(0, 4), +view.slice(5), 0)).getUTCDate();
    for (let i = 0; i < lead; i++) grid.append(el("span", "cal-pad"));
    const tabDay = cursor && monthOf(cursor) === view ? cursor : (inRange(first) ? first : min);
    for (let n = 1; n <= total; n++) {
      const iso = `${view}-${pad(n)}`;
      const b = el("button", "cal-day", String(n), { type: "button", "data-date": iso, "data-testid": "cal-day", tabindex: iso === tabDay ? "0" : "-1" });
      b.setAttribute("aria-label", fmt(iso, { weekday: "long", day: "numeric", month: "long", year: "numeric" }));
      if (!inRange(iso)) b.disabled = true;
      const isStart = iso === s, isEnd = iso === e;
      if (isStart) b.classList.add("sel", "sel-start");
      if (isEnd) b.classList.add("sel", "sel-end");
      if (s && e && iso > s && iso < e) b.classList.add("mid");
      if (isStart || isEnd) b.setAttribute("aria-pressed", "true");
      b.onclick = () => pick(iso);
      b.onkeydown = (ev) => key(ev, iso);
      grid.append(b);
    }
  }
  function pick(iso) {
    if (!s || (s && e) || iso < s) { s = iso; e = ""; } // a new range starts; a second click on a later day completes it
    else e = iso;
    cursor = iso; draw(); focusDay(iso);
    onChange?.(s, e);
  }
  function focusDay(iso) {
    cursor = iso < min ? min : iso > max ? max : iso;
    if (monthOf(cursor) !== view) { view = monthOf(cursor); draw(); }
    else { grid.querySelectorAll(".cal-day").forEach((b) => { b.tabIndex = b.dataset.date === cursor ? 0 : -1; }); }
    grid.querySelector(`[data-date="${cursor}"]`)?.focus();
  }
  function key(ev, iso) {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[ev.key];
    if (step) { ev.preventDefault(); focusDay(addDays(iso, step)); return; }
    if (ev.key === "PageUp" || ev.key === "PageDown") {
      ev.preventDefault();
      const ym = monthShift(monthOf(iso), ev.key === "PageUp" ? -1 : 1), last = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5), 0)).getUTCDate();
      focusDay(`${ym}-${pad(Math.min(+iso.slice(8), last))}`); return;
    }
    if (ev.key === "Home" || ev.key === "End") { ev.preventDefault(); focusDay(addDays(iso, ev.key === "Home" ? -weekdayMon0(iso) : 6 - weekdayMon0(iso))); }
  }
  prev.onclick = () => { view = monthShift(view, -1); cursor = ""; draw(); };
  next.onclick = () => { view = monthShift(view, 1); cursor = ""; draw(); };
  draw();

  return {
    el: root,
    // called when the typed fields change: show that range (and its month) without firing onChange
    set(a, b) { s = a || ""; e = b || ""; if (s && dayNumber(s) !== null && s >= min && s <= max) { view = monthOf(s); cursor = s; } draw(); },
  };
}
