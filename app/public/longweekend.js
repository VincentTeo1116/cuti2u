// Long-weekend planner: upcoming breaks for the user's home state (public holidays + weekly rest days + replacement days), with
// "bridge" ideas where one or two days of leave make a longer break, and a button that opens the trip planner on those dates.
// Only the home state's name is used (no location). Data: public/holidays.js (official 2027 list; Islamic and replacement days expected).
import { el, icon } from "/ui.js";
import { t, getLang } from "/i18n.js";
import { REGIONS } from "/regions.js";
import { longWeekends, STATES, HOLIDAY_SOURCES, SCHOOL_SOURCES, COVERED, addDays, weekendOf, schoolHolidaysFor, holidayName } from "/holidays.js";

const LOCALE = { en: "en-MY", ms: "ms-MY", zh: "zh-CN" };
const fmt = (iso, opts) => new Intl.DateTimeFormat(LOCALE[getLang()] || "en-MY", { timeZone: "UTC", ...opts }).format(new Date(iso + "T00:00:00Z"));
const dayDate = (iso) => fmt(iso, { weekday: "short", day: "numeric", month: "short" });
const hName = (h) => holidayName(h, getLang()); // the official list is in Malay; English and Chinese names are our translation
export const stateOptions = () => STATES.map((c) => [c, t(REGIONS[c].name)]).sort((a, b) => a[1].localeCompare(b[1]));
// today in Malaysia (UTC+8), as YYYY-MM-DD
const todayMY = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);

let D = null;
// The next real long weekend (no leave needed) for a home state, from today; null when none is listed or no state is set.
export function nextLongWeekend(home, today = todayMY()) {
  if (!STATES.includes(home)) return null;
  return longWeekends(home, today, COVERED.to).find((w) => w.start >= today && !w.leave.length) || null;
}
export const breakDates = (w) => `${dayDate(w.start)} – ${dayDate(w.end)}`;
export const breakName = (w) => hName(w.holidays.find((h) => !h.replacement) || w.holidays[0]);

// opts: { home, onHome(code), onPlan({start, end, days}), today }
export function openLongWeekends(opts) {
  if (!D) { D = el("dialog", "wide lw", null, { "data-testid": "lw", "aria-labelledby": "lwTitle" }); document.body.append(D); D.addEventListener("click", (e) => { if (e.target === D) D.close(); }); }
  const s = { home: STATES.includes(opts.home) ? opts.home : "", leave: true, today: opts.today || todayMY() };
  const render = () => {
    const head = el("div", "lw-head");
    head.append(el("h2", null, t("Long weekends"), { id: "lwTitle" }));
    const x = el("button", "icon", null, { type: "button", "aria-label": t("Close"), "data-testid": "lw-close" }); x.append(icon("close")); x.onclick = () => D.close();
    head.append(x);
    const ctl = el("div", "lw-ctl");
    const lab = el("label", "lw-state");
    lab.append(el("span", null, t("Your home state")));
    const sel = el("select", null, null, { "data-testid": "lw-state" });
    sel.append(el("option", null, t("Choose…"), { value: "" }), ...stateOptions().map(([c, n]) => el("option", null, n, { value: c })));
    sel.value = s.home;
    sel.onchange = () => { s.home = sel.value; opts.onHome?.(s.home); render(); D.querySelector("[data-testid=lw-state]")?.focus(); };
    lab.append(sel);
    const lv = el("label", "lw-leave");
    const cb = el("input", null, null, { type: "checkbox", "data-testid": "lw-leave" }); cb.checked = s.leave;
    cb.onchange = () => { s.leave = cb.checked; render(); D.querySelector("[data-testid=lw-leave]")?.focus(); };
    lv.append(cb, document.createTextNode(" " + t("Include ideas that need 1–2 days of leave")));
    ctl.append(lab, lv);
    const body = el("div", "lw-body");
    if (!s.home) body.append(el("p", "mut", t("Choose your home state: holidays and weekends differ between states."), { "data-testid": "lw-empty" }));
    else {
      const rest = weekendOf(s.home);
      body.append(el("p", "mut lw-week", rest[0] === 5 ? t("Weekend in {state}: Friday and Saturday.", { state: t(REGIONS[s.home].name) }) : t("Weekend in {state}: Saturday and Sunday.", { state: t(REGIONS[s.home].name) })));
      const list = longWeekends(s.home, s.today, COVERED.to).filter((w) => w.start >= s.today && (s.leave || !w.leave.length));
      if (!list.length) body.append(el("p", "mut", t("No more long weekends in our holiday list."), { "data-testid": "lw-none" }));
      const ul = el("ul", "lw-list");
      const horizon = addDays(s.today, 365);
      for (const w of list) {
        const li = el("li", "lw-item" + (w.leave.length ? " bridge" : ""), null, { "data-testid": "lw-item", "data-start": w.start, "data-end": w.end });
        const top = el("div", "lw-top");
        top.append(el("b", "lw-dates", `${dayDate(w.start)} – ${dayDate(w.end)}`), el("span", "badge", t("{n} days", { n: w.days })));
        if (w.leave.length) top.append(el("span", "badge warn", w.leave.length === 1 ? t("1 day of leave") : t("{n} days of leave", { n: w.leave.length }), { "data-testid": "lw-leave-badge" }));
        if (schoolHolidaysFor(s.home).some((p) => p.start <= w.end && w.start <= p.end)) top.append(el("span", "badge", t("School holidays: busier"), { "data-testid": "lw-school", title: t("Schools are on holiday on some of these days, so places are often busier and prices higher.") }));
        if (w.expected) top.append(el("span", "badge", t("Expected date"), { title: t("Islamic holidays and replacement days can change.") }));
        li.append(top);
        const seen = new Set();
        const names = w.holidays.filter((h) => !seen.has(h.date + h.en) && seen.add(h.date + h.en))
          .map((h) => `${hName(h)} (${dayDate(h.date)})${h.replacement ? " · " + t("expected") : ""}`);
        li.append(el("p", "lw-hols", names.join("; ")));
        if (w.leave.length) li.append(el("p", "lw-leave-days", t("Take leave on: {days}", { days: w.leave.map(dayDate).join(", ") })));
        if (w.start <= horizon) {
          const b = el("button", "act", null, { type: "button", "data-testid": "lw-plan" });
          b.append(icon("trip", 16), document.createTextNode(t("Plan a trip for these dates")));
          b.onclick = () => { D.close(); opts.onPlan?.({ start: w.start, end: w.end, days: Math.min(w.days, 14) }); };
          li.append(b);
        }
        ul.append(li);
      }
      body.append(ul);
    }
    const src = el("p", "mut lw-src");
    src.append(document.createTextNode(t("Public holidays from the official lists of the Prime Minister's Department; school holidays from the Ministry of Education calendar. Islamic holidays and replacement days are expected and can change: check the official list before booking.") + " "));
    const links = (list, label, id) => list.forEach((x, i) => { if (i) src.append(", "); src.append(el("a", null, t(label, { year: x.year }), { href: x.url, target: "_blank", rel: "noopener noreferrer", "data-testid": id })); });
    links(HOLIDAY_SOURCES, "Public holidays {year}", "lw-source"); src.append(" · "); links(SCHOOL_SOURCES, "School calendar {year}", "lw-school-source");
    D.replaceChildren(head, ctl, body, src);
  };
  render();
  if (!D.open) D.showModal();
  (s.home ? D.querySelector("[data-testid=lw-close]") : D.querySelector("[data-testid=lw-state]")).focus();
  return D;
}
