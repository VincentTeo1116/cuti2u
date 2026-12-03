// Trip planner dialog (R36). Wide screens: map + form side by side. Phones: three steps (states -> airports -> dates and budget), same fields, same checks.
// All validation is the shared /plan.js (the Worker re-checks with the very same function), so the form can never accept what the server refuses.
// Resolves to the validated plan, or null when the user cancels.
import { el } from "/ui.js";
import { t, N_, getLang } from "/i18n.js";
import { REGIONS, REGION_CODES } from "/regions.js";
import { GATEWAYS, GATEWAY } from "/gateways.js";
import { validatePlan, orderStates, todayMY, addDays, dayNumber, LIMITS } from "/plan.js";
import { createMap } from "/mapview.js";
import { createCalendar } from "/datepicker.js";
import { dayInfo, holidayName } from "/holidays.js";

// Every message the server or this form can produce, keyed by the stable error code (the scanner reads N_ calls, t() fills the {placeholders}).
const ERR = {
  states_required: N_("Choose at least one state."), states_too_many: N_("Choose at most {max} states."), states_invalid: N_("Please choose states from the map."),
  from_required: N_("Choose where you arrive."), from_invalid: N_("Please choose an airport from the list."), to_invalid: N_("Please choose an airport from the list."),
  date_invalid: N_("Enter a real date, like 25/12/2026."), start_past: N_("The start date is in the past."), start_far: N_("Choose a date within the next year."),
  end_before_start: N_("The end date must not be before the start date."), end_needs_start: N_("Choose a start date first."), trip_too_long: N_("Trips can be at most {max} days."),
  days_invalid: N_("Days must be a whole number from 1 to {max}."), days_mismatch: N_("Days must match your dates ({n})."), days_lt_states: N_("You need at least one day for each state ({n})."),
  budget_invalid: N_("Enter the budget as a whole number, like 1500."), budget_low: N_("The budget must be at least RM{min}."), budget_high: N_("The budget can be at most RM{max}."),
};
const STEP_FIELDS = [["states"], ["from", "to"], ["start", "end", "days", "budget"]];
const STEP_NAMES = [N_("States"), N_("Airports"), N_("Dates and budget")];

let coverage = null;
const loadCoverage = async () => {
  if (coverage) return coverage;
  try { const r = await fetch("/api/coverage"); if (r.ok) coverage = (await r.json()).regions || null; } catch { /* the map works without the counts */ }
  return coverage || {};
};

// "25/12/2026", "25-12-2026", "25.12.2026" or "2026-12-25" -> "2026-12-25". Anything else is returned unchanged so the shared validator reports it.
export function parseDate(text) {
  const x = String(text || "").trim();
  let m = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/.exec(x);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(x);
  return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : x;
}
const display = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso);
const shortName = (g) => t(g.name).replace(/\s*[(（].*[)）]\s*$/, "");

export function openPlanner({ initial = {} } = {}) {
  return new Promise((resolve) => {
    const today = todayMY();
    const maxDate = addDays(today, LIMITS.horizonDays);
    const s = { states: new Set(initial.states || []), from: initial.from || "", to: initial.to || "", startText: initial.start ? display(initial.start) : "", endText: initial.end ? display(initial.end) : "", days: initial.days ? String(initial.days) : "", budget: initial.budget ? String(initial.budget) : "", step: 0, touched: new Set(), attempted: false };
    const wide = matchMedia("(min-width: 760px)");

    const d = document.createElement("dialog");
    d.className = "planner"; d.setAttribute("aria-labelledby", "plTitle"); d.dataset.testid = "planner";
    document.body.append(d);
    let finished = false;
    const end = (plan) => { if (finished) return; finished = true; d.close(); d.remove(); wide.removeEventListener("change", layout); resolve(plan); };
    d.addEventListener("cancel", (e) => { e.preventDefault(); end(null); });

    // ---------------------------------------------------------------- pieces
    const map = createMap({ onToggle: (c) => toggle(c) });
    const tags = el("div", "pl-tags", null, { "aria-live": "polite", "data-testid": "pl-tags" });
    const chips = el("div", "pl-chips", null, { role: "group", "aria-label": t("States") });
    const errBox = (f) => el("p", "pl-err", null, { id: "plErr-" + f, "aria-live": "polite", "data-testid": "err-" + f });
    const E = { states: errBox("states"), from: errBox("from"), to: errBox("to"), start: errBox("start"), end: errBox("end"), days: errBox("days"), budget: errBox("budget") };

    const mkSelect = (id, test) => el("select", "pl-input", null, { id, "data-testid": test });
    const selFrom = mkSelect("plFrom", "pl-from"), selTo = mkSelect("plTo", "pl-to");
    const fill = (sel, first) => {
      sel.replaceChildren(el("option", null, first, { value: "" }));
      for (const [label, east] of [[t("Peninsular Malaysia"), false], [t("East Malaysia (Borneo)"), true]]) {
        const og = el("optgroup", null, null, { label });
        for (const g of GATEWAYS.filter((x) => REGIONS[x.region].east === east)) og.append(el("option", null, t(g.name), { value: g.id }));
        sel.append(og);
      }
    };
    fill(selFrom, t("Choose where you arrive...")); fill(selTo, t("Same as where you arrive"));
    selFrom.value = s.from; selTo.value = s.to;

    const inStart = el("input", "pl-input", null, { id: "plStart", type: "text", inputmode: "numeric", autocomplete: "off", placeholder: t("DD/MM/YYYY"), maxlength: "10", "data-testid": "pl-start" });
    const inEnd = el("input", "pl-input", null, { id: "plEnd", type: "text", inputmode: "numeric", autocomplete: "off", placeholder: t("DD/MM/YYYY"), maxlength: "10", "data-testid": "pl-end" });
    const inDays = el("input", "pl-input", null, { id: "plDays", type: "text", inputmode: "numeric", autocomplete: "off", maxlength: "2", "data-testid": "pl-days" });
    const inBudget = el("input", "pl-input", null, { id: "plBudget", type: "text", inputmode: "numeric", pattern: "[0-9]*", autocomplete: "off", maxlength: "6", placeholder: t("Optional"), "data-testid": "pl-budget" });
    inStart.value = s.startText; inEnd.value = s.endText; inDays.value = s.days; inBudget.value = s.budget;
    // Holiday dots for the states chosen on the map; with none chosen yet, the holidays observed in every state.
    const stName = (c) => t(REGIONS[c].name).replace(/ \(.*\)$/, "");
    const hName = (h) => holidayName(h, getLang());
    const calInfo = (iso) => {
      const chosen = [...s.states].filter((c) => REGIONS[c]);
      const st = chosen.length ? chosen : REGION_CODES;
      const x = dayInfo(iso, st);
      const where = (list) => (list.length === st.length ? "" : " (" + list.map(stName).join(", ") + ")");
      const hol = x.holidays.filter((h) => chosen.length || h.states.length === st.length);
      const sch = chosen.length ? x.school : [];
      return {
        holidays: hol.map((h) => hName(h) + (h.expected ? " · " + t("expected") : "") + where(h.states)),
        school: sch.length ? [t("School holidays") + where([...new Set(sch.flatMap((p) => p.states))])] : [],
      };
    };
    const cal = createCalendar({ info: calInfo, min: today, max: addDays(maxDate, LIMITS.maxDays), start: parseDate(s.startText), end: parseDate(s.endText), onChange: (a, b) => { s.startText = display(a); s.endText = b ? display(b) : ""; inStart.value = s.startText; inEnd.value = s.endText; touch("start"); touch("end"); sync(); } });
    const clearDates = el("button", "act", t("Clear dates"), { type: "button", "data-testid": "pl-clear-dates" });
    const preview = el("p", "pl-preview", null, { "aria-live": "polite", "data-testid": "pl-preview" });
    const note = el("p", "mut pl-note", t("The budget counts food and attraction fees per person for the whole trip. Hotels, flights and transport are not included."));

    const field = (id, text, input, err, hint) => { const w = el("div", "pl-field"); w.append(el("label", null, text, { for: id }), input); if (hint) w.append(hint); w.append(err); return w; };
    const hintDays = el("p", "pl-hint mut");
    const budgetWrap = el("div", "pl-money"); budgetWrap.append(el("span", null, "RM", { "aria-hidden": "true" }), inBudget);

    // ---------------------------------------------------------------- sections (one per phone step)
    const s1 = el("section", "pl-s pl-s1"), s2 = el("section", "pl-s pl-s2"), s3 = el("section", "pl-s pl-s3");
    s1.append(el("h3", null, t("Where do you want to go?")), el("p", "mut", t("Tap or click the states you want to visit. You can choose more than one.")), map.el, el("p", "mut pl-cap", t("Not to scale: Peninsular Malaysia is enlarged and East Malaysia is drawn closer, to fit the screen.")), tags, chips, E.states);
    s2.append(el("h3", null, t("Where do you arrive and leave?")), el("p", "mut", t("The trip starts at the airport you arrive at and ends at the one you leave from.")), field("plFrom", t("Arrive at"), selFrom, E.from), field("plTo", t("Leave from"), selTo, E.to), preview);
    const dates = el("div", "pl-dates"); dates.append(field("plStart", t("Start date"), inStart, E.start), field("plEnd", t("End date"), inEnd, E.end));
    s3.append(el("h3", null, t("When, and how much?")), el("p", "mut", t("Dates and budget are optional.")), dates, cal.el, clearDates, field("plDays", t("Number of days"), inDays, E.days, hintDays), field("plBudget", t("Budget per person (RM)"), budgetWrap, E.budget), note);
    const body = el("div", "pl-body"); body.append(s1, s2, s3);

    const head = el("header", "pl-head");
    const title = el("h2", null, t("Plan a trip"), { id: "plTitle", tabindex: "-1" });
    const stepLbl = el("p", "pl-stepl mut", null, { "aria-live": "polite", "data-testid": "pl-step" });
    head.append(title, stepLbl);
    const bar = el("div", "pl-bar", null, { "aria-hidden": "true" }); bar.append(el("i"));
    const foot = el("footer", "pl-foot");
    const bCancel = el("button", "btn", t("Cancel"), { type: "button", "data-testid": "pl-cancel" });
    const bBack = el("button", "btn", t("Back"), { type: "button", "data-testid": "pl-back" });
    const bNext = el("button", "btn primary", t("Next"), { type: "button", "data-testid": "pl-next" });
    const bGo = el("button", "btn primary", t("Plan my trip"), { type: "button", "data-testid": "pl-submit" });
    foot.append(bCancel, el("span", "pl-sp"), bBack, bNext, bGo);
    d.append(head, bar, body, foot);

    // ---------------------------------------------------------------- state -> view
    const touch = (f) => s.touched.add(f);
    const startISO = () => (s.startText ? parseDate(s.startText) : "");
    const endISO = () => (s.endText ? parseDate(s.endText) : "");
    const raw = () => ({ states: [...s.states], from: s.from, to: s.to, start: startISO(), end: endISO(), days: s.days, budget: s.budget });
    const derivedDays = () => { const a = startISO(), b = endISO(); return dayNumber(a) !== null && dayNumber(b) !== null && b >= a ? dayNumber(b) - dayNumber(a) + 1 : null; };

    function toggle(c) {
      s.states.has(c) ? s.states.delete(c) : s.states.add(c);
      touch("states"); sync();
    }
    function renderStates() {
      map.setSelected(s.states); cal.refresh();
      tags.replaceChildren();
      for (const c of REGION_CODES.filter((x) => s.states.has(x))) {
        const b = el("button", "pl-tag", t(REGIONS[c].name), { type: "button", "aria-label": t("Remove {name}", { name: t(REGIONS[c].name) }) });
        b.append(el("span", null, "×", { "aria-hidden": "true" }));
        b.onclick = () => toggle(c);
        tags.append(b);
      }
      if (!s.states.size) tags.append(el("span", "mut", t("No state chosen yet.")));
      chips.replaceChildren();
      for (const c of [...REGION_CODES].sort((a, b) => t(REGIONS[a].name).localeCompare(t(REGIONS[b].name)))) {
        const cv = (coverage || {})[c];
        const b = el("button", "pl-chip", null, { type: "button", "aria-pressed": String(s.states.has(c)), "data-testid": "chip-" + c });
        b.append(el("span", null, t(REGIONS[c].name)));
        if (cv) b.append(el("small", "mut", t("{a} sights", { a: cv.attractions })));
        b.onclick = () => toggle(c);
        chips.append(b);
      }
    }
    function renderPreview() {
      const okStates = [...s.states].filter((c) => REGIONS[c]);
      if (!okStates.length || !s.from) { preview.textContent = okStates.length ? t("Choose where you arrive to see the route.") : ""; return; }
      const to = s.to || s.from;
      const o = orderStates({ states: okStates, from: s.from, to });
      const parts = [shortName(GATEWAY[s.from]), ...o.order.map((c) => t(REGIONS[c].name)), shortName(GATEWAY[to])];
      preview.replaceChildren(el("strong", null, t("Route") + ": "), document.createTextNode(parts.join("  →  ")));
      if (o.flights) preview.append(el("span", "pl-flight", t("This route includes a flight between Peninsular Malaysia and Borneo, which is not included in the plan.")));
    }
    function errorsNow() {
      const v = validatePlan(raw(), { today });
      const by = {};
      for (const e of v.errors) by[e.field] ||= e;
      // a field only shows its error after it was visited, or after the user tried to continue
      const out = {};
      for (const [f, e] of Object.entries(by)) if (s.attempted || s.touched.has(f)) out[f] = e;
      return { v, by, out };
    }
    const msg = (e) => t(ERR[e.code] || N_("Please check this field."), { max: e.code === "states_too_many" ? LIMITS.maxStates : e.code === "budget_high" ? LIMITS.maxBudget : LIMITS.maxDays, min: LIMITS.minBudget, n: e.code === "days_lt_states" ? s.states.size : derivedDays() });
    const inputOf = { states: null, from: selFrom, to: selTo, start: inStart, end: inEnd, days: inDays, budget: inBudget };
    function renderErrors() {
      const { out } = errorsNow();
      for (const f of Object.keys(E)) {
        E[f].textContent = out[f] ? msg(out[f]) : "";
        const i = inputOf[f];
        if (i) { i.setAttribute("aria-invalid", out[f] ? "true" : "false"); if (out[f]) i.setAttribute("aria-describedby", "plErr-" + f); else i.removeAttribute("aria-describedby"); }
      }
      map.el.classList.toggle("bad", !!out.states);
    }
    function renderDays() {
      const n = derivedDays();
      if (n !== null) { s.days = String(n); inDays.value = s.days; }
      inDays.readOnly = n !== null;
      hintDays.textContent = n !== null ? t("Worked out from your dates.") : startISO() && dayNumber(startISO()) !== null && /^\d+$/.test(s.days) && +s.days >= 1 ? t("Ends on {date}.", { date: display(addDays(startISO(), Math.min(+s.days, LIMITS.maxDays) - 1)) }) : (s.days ? "" : t("Leave empty and we suggest {n} days for your states.", { n: Math.min(LIMITS.maxDays, Math.max(2, s.states.size * 2 || 2)) }));
    }
    function sync() { renderDays(); renderStates(); renderPreview(); renderErrors(); layoutButtons(); }

    // ---------------------------------------------------------------- phone steps vs wide layout
    function layout() {
      const w = wide.matches;
      d.classList.toggle("wide", w);
      [s1, s2, s3].forEach((x, i) => { x.hidden = !w && i !== s.step; });
      title.textContent = t("Plan a trip");
      stepLbl.textContent = w ? "" : t("Step {n} of 3: {name}", { n: s.step + 1, name: t(STEP_NAMES[s.step]) });
      bar.hidden = w; bar.firstChild.style.width = ((s.step + 1) / 3) * 100 + "%";
      layoutButtons();
    }
    function layoutButtons() {
      const w = wide.matches;
      bBack.hidden = w || s.step === 0;
      bNext.hidden = w || s.step === 2;
      bGo.hidden = !w && s.step !== 2;
    }
    function firstBad(fields) { const { by } = errorsNow(); return fields.find((f) => by[f]); }
    function focusField(f) { const x = f === "states" ? map.node(REGION_CODES[0]) : inputOf[f]; x?.focus(); }
    function goStep(n) { s.step = Math.max(0, Math.min(2, n)); layout(); body.scrollTop = 0; title.focus(); }
    bNext.onclick = () => {
      STEP_FIELDS[s.step].forEach(touch); sync();
      const bad = firstBad(STEP_FIELDS[s.step]);
      if (bad) { focusField(bad); return; }
      goStep(s.step + 1);
    };
    bBack.onclick = () => goStep(s.step - 1);
    bCancel.onclick = () => end(null);
    bGo.onclick = () => {
      s.attempted = true; sync();
      const { v, by } = errorsNow();
      if (!v.ok) {
        const order = ["states", "from", "to", "start", "end", "days", "budget"];
        const bad = order.find((f) => by[f]) || v.errors[0].field;
        const step = STEP_FIELDS.findIndex((fs) => fs.includes(bad));
        if (!wide.matches && step >= 0 && step !== s.step) goStep(step);
        focusField(bad);
        return;
      }
      end(v.plan);
    };

    // ---------------------------------------------------------------- inputs
    selFrom.onchange = () => { s.from = selFrom.value; touch("from"); sync(); };
    selTo.onchange = () => { s.to = selTo.value; touch("to"); sync(); };
    const digits = (i, max) => { const v = i.value.replace(/\D/g, "").slice(0, max); if (v !== i.value) i.value = v; return v; };
    inBudget.oninput = () => { s.budget = digits(inBudget, 6); sync(); }; inBudget.onblur = () => { touch("budget"); sync(); };
    inDays.oninput = () => { if (inDays.readOnly) return; s.days = digits(inDays, 2); sync(); }; inDays.onblur = () => { touch("days"); sync(); };
    const dateInput = (inp, key, f) => {
      inp.oninput = () => { s[key] = inp.value.replace(/[^\d/.\-]/g, "").slice(0, 10); if (s[key] !== inp.value) inp.value = s[key]; cal.set(startISO(), endISO()); sync(); };
      inp.onblur = () => { touch(f); sync(); };
    };
    dateInput(inStart, "startText", "start"); dateInput(inEnd, "endText", "end");
    clearDates.onclick = () => { s.startText = s.endText = ""; inStart.value = inEnd.value = ""; cal.set("", ""); sync(); inStart.focus(); };
    for (const i of [inStart, inEnd, inDays, inBudget]) i.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); wide.matches || s.step < 2 ? bNext.hidden ? bGo.click() : bNext.click() : bGo.click(); } });
    wide.addEventListener("change", layout);

    // ---------------------------------------------------------------- open
    sync(); layout();
    d.showModal();
    title.focus();
    loadCoverage().then((c) => { if (!finished) { map.setCoverage(c); renderStates(); } });
  });
}
