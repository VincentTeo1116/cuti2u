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

// info(iso) (optional) -> { holidays: [text], school: [text] } for that day, or null. Holidays get a dot, school holidays a thin bar.
// The names show on hover (title), and on tap or keyboard focus in the line under the calendar (phones cannot hover);
// a second line lists the holidays inside the chosen dates.
export function createCalendar({ min, max, start = "", end = "", onChange, info = null }) {
  let s = start, e = end, view = monthOf(s || min), cursor = s || min;
  const root = el("div", "cal", null, { "data-testid": "calendar" });
  const head = el("div", "cal-head");
  const prev = el("button", "icon", null, { type: "button", "aria-label": t("Previous month"), "data-testid": "cal-prev" }); prev.append(icon("back", 18));
  const next = el("button", "icon", null, { type: "button", "aria-label": t("Next month"), "data-testid": "cal-next" }); next.append(icon("arrow", 18));
  const title = el("div", "cal-title", null, { "aria-live": "polite" });
  head.append(prev, title, next);
  const wd = el("div", "cal-wd", null, { "aria-hidden": "true" });
  const grid = el("div", "cal-grid", null, { role: "group" });
  const note = el("p", "cal-note", null, { "aria-live": "polite", "data-testid": "cal-note" });
  const legend = el("p", "cal-legend mut", null, { "data-testid": "cal-legend" });
  const hols = el("p", "cal-hols", null, { "data-testid": "cal-hols" });
  root.append(head, wd, grid, note, legend, hols);
  const infoOf = (iso) => { const x = info?.(iso); return x && (x.holidays.length || x.school.length) ? x : null; };
  const describe = (iso, x) => fmt(iso, { weekday: "short", day: "numeric", month: "short" }) + ": " + [...x.holidays, ...x.school].join(" · ");
  const showNote = (iso) => { const x = infoOf(iso); note.textContent = x ? describe(iso, x) : ""; };
  function drawRange() {
    // only for real dates (the fields may hold a half-typed or impossible one such as 30/02), and at most 60 days
    const ok = (x) => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) && dayNumber(x) !== null;
    if (!info || !ok(s) || (e && !ok(e))) { hols.textContent = ""; return; }
    const last = e || s, found = [];
    for (let d = s, i = 0; d <= last && i < 60 && found.length < 12; d = addDays(d, 1), i++) { const x = info(d); if (x?.holidays.length) found.push(fmt(d, { day: "numeric", month: "short" }) + ": " + x.holidays.join("; ")); }
    hols.textContent = found.length ? t("Holidays on your dates: {list}", { list: found.join(" · ") }) : "";
  }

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
    legend.replaceChildren();
    if (info) { const k = (cls, txt) => { const w = el("span", "cal-key"); w.append(el("span", cls, null, { "aria-hidden": "true" }), txt); return w; }; legend.append(k("cal-dot", t("Public holiday")), k("cal-bar", t("School holidays"))); }
    drawRange();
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
      const x = infoOf(iso);
      if (x) {
        if (x.holidays.length) { b.classList.add("hol"); b.append(el("span", "cal-dot", null, { "aria-hidden": "true" })); }
        if (x.school.length) { b.classList.add("sch"); b.append(el("span", "cal-bar", null, { "aria-hidden": "true" })); }
        b.title = [...x.holidays, ...x.school].join("\n");
        b.setAttribute("aria-label", b.getAttribute("aria-label") + ". " + [...x.holidays, ...x.school].join(". "));
        b.dataset.info = x.holidays.length ? "holiday" : "school";
      }
      b.onmouseenter = b.onfocus = () => showNote(iso);
      b.onclick = () => pick(iso);
      b.onkeydown = (ev) => key(ev, iso);
      grid.append(b);
    }
  }
  function pick(iso) {
    if (!s || (s && e) || iso < s) { s = iso; e = ""; } // a new range starts; a second click on a later day completes it
    else e = iso;
    cursor = iso; draw(); focusDay(iso); showNote(iso);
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
    // the chosen states changed: redraw the marks (the info function reads them)
    refresh() { note.textContent = ""; draw(); },
  };
}
