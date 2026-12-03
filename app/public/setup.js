// First-time setup wizard (R31, R32): language -> nickname -> food needs -> home state (optional) -> travel-style quiz -> result. Skippable at every step.
// Food needs are asked in a FIXED step and are never inferred from the quiz: halal/vegetarian/allergens are safety filters, the quiz only nudges ranking.
// Returns a promise: { profile: {lang,name,halal,vegetarian,allergens,style,use_style}, status: "done" | "skipped" }. The caller saves it.
import { el } from "/ui.js";
import { t, setLang, LANGS, detectBrowserLang } from "/i18n.js";
import { BANK } from "/quiz-bank.js";
import { stateOptions } from "/longweekend.js";
import { AXES, AXIS_KEYS, pickQuestions, pickDeeper, scoreAnswers, headline, hasStyle } from "/quizcore.js";

const QUIZ_LEN = 8;
const DEEP_LEN = 6;
const NAME_MAX = 30;

export function openSetup({ profile = {}, signedInName = "", allergens = [], labelAllergen = (a) => a, startAt = "lang", rng = Math.random } = {}) {
  return new Promise((resolve) => {
    const only = startAt === "quiz"; // "Retake" from the profile: just the quiz and the result
    const steps = only ? ["quiz", "result"] : ["lang", "name", "food", "home", "quiz", "result"];
    const s = {
      step: steps.indexOf(startAt) >= 0 ? steps.indexOf(startAt) : 0,
      lang: profile.lang || detectBrowserLang(),
      name: profile.name || String(signedInName || "").trim().split(/\s+/)[0] || "",
      halal: !!profile.halal, vegetarian: !!profile.vegetarian, allergens: [...(profile.allergens || [])],
      qs: pickQuestions(BANK, QUIZ_LEN, rng), qi: -1, answers: {}, order: {}, round: 1, deepDone: false,
      style: profile.style || null, useStyle: profile.use_style !== false, err: "", home: profile.home || null,
    };
    s.qs1 = s.qs; // the first round, restored when the extra round ends
    setLang(s.lang);

    const d = document.createElement("dialog");
    d.className = "setup"; d.setAttribute("aria-labelledby", "setupTitle");
    document.body.append(d);
    let finished = false;
    const out = (status) => ({
      profile: { lang: s.lang, name: s.name, halal: s.halal, vegetarian: s.vegetarian, allergens: s.allergens, style: status === "done" && hasStyle(s.style) ? s.style : (profile.style || null), use_style: s.useStyle, home: s.home },
      status,
    });
    const end = (status) => { if (finished) return; finished = true; const r = out(status); d.close(); d.remove(); resolve(r); };
    d.addEventListener("cancel", (e) => { e.preventDefault(); end("skipped"); }); // Escape = "skip for now", never a trap
    d.addEventListener("close", () => end("skipped"));

    const stepName = () => steps[s.step];
    const go = (n) => { s.step = Math.max(0, Math.min(steps.length - 1, n)); s.err = ""; render(); };
    const next = () => { if (stepName() === "name") { s.name = s.name.trim().replace(/\s+/g, " ").replace(/[<>&"']/g, "").slice(0, NAME_MAX); if (!s.name) { s.err = t("Please enter a nickname, or press Skip for now."); render(); return; } } if (stepName() === "quiz") s.qi = -1; go(s.step + 1); };

    function head(title) {
      const box = el("div", "setup-head");
      box.append(el("p", "setup-step mut", t("Step {n} of {total}", { n: s.step + 1, total: steps.length })));
      box.append(el("h2", null, title, { id: "setupTitle", tabindex: "-1" }));
      return box;
    }
    function foot({ back = true, nextLabel = t("Next"), onNext = next, hideNext = false } = {}) {
      const f = el("div", "dlg-actions setup-actions");
      const skip = el("button", "linkbtn", t("Skip for now"), { type: "button", "data-testid": "setup-skip" }); skip.onclick = () => end("skipped");
      f.append(skip, el("span", "spacer"));
      if (back && s.step > 0) { const b = el("button", "btn", t("Back"), { type: "button", "data-testid": "setup-back" }); b.onclick = () => go(s.step - 1); f.append(b); }
      if (!hideNext) { const n = el("button", "btn primary", nextLabel, { type: "button", "data-testid": "setup-next" }); n.onclick = onNext; f.append(n); }
      return f;
    }

    function viewLang() {
      const fs = el("fieldset", "choices"); fs.append(el("legend", "sr", t("Language")));
      for (const l of LANGS) {
        const lab = el("label", "choice"); const r = el("input", null, null, { type: "radio", name: "lang", value: l.code, "data-testid": "setup-lang-" + l.code });
        r.checked = s.lang === l.code;
        r.onchange = () => { s.lang = l.code; setLang(l.code); render(r); }; // the whole wizard switches language at once
        lab.append(r, el("span", null, l.label)); fs.append(lab);
      }
      return [head(t("Choose your language")), el("p", "mut", t("You can change this any time in My profile.")), fs, foot()];
    }

    function viewName() {
      const lab = el("label", "field", null); lab.append(el("span", null, t("Nickname")));
      const i = el("input", null, null, { type: "text", maxlength: String(NAME_MAX), autocomplete: "nickname", "data-testid": "setup-name", "aria-describedby": "setupNameHint" });
      i.value = s.name; i.oninput = () => { s.name = i.value; };
      i.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); next(); } };
      lab.append(i);
      const nodes = [head(t("What should we call you?")), lab, el("p", "mut", t("Shown in your sidebar and greeting. Use a nickname, not your full name."), { id: "setupNameHint" })];
      if (s.err) nodes.push(el("p", "setup-err", s.err, { role: "alert" }));
      nodes.push(foot());
      return nodes;
    }

    function viewFood() {
      const mk = (label, key, testid) => { const l = el("label"); const c = el("input", null, null, { type: "checkbox", "data-testid": testid }); c.checked = s[key]; c.onchange = () => { s[key] = c.checked; }; l.append(c, " " + label); return l; };
      const fs = el("fieldset"); fs.append(el("legend", null, t("Allergies (tick all that apply)")));
      const grid = el("div", "al-grid");
      for (const a of allergens) { const l = el("label"); const c = el("input", null, null, { type: "checkbox", value: a }); c.checked = s.allergens.includes(a); c.onchange = () => { s.allergens = c.checked ? [...new Set([...s.allergens, a])] : s.allergens.filter((x) => x !== a); }; l.append(c, " " + labelAllergen(a)); grid.append(l); }
      fs.append(grid);
      return [head(t("Any food needs?")), el("p", "mut", t("We apply these to every answer as a safety filter. Leave everything unticked if none apply.")),
        mk(t("Halal only"), "halal", "setup-halal"), mk(t("Vegetarian"), "vegetarian", "setup-veg"), fs,
        el("p", "mut small", t("Halal and allergen details may be unverified. Always confirm with the restaurant.")), foot()];
    }

    // Optional: only the state name, used for long weekends (holidays and weekends differ by state). No location is asked or kept.
    function viewHome() {
      const lab = el("label", "setup-home");
      lab.append(el("span", null, t("Home state")));
      const sel = el("select", null, null, { "data-testid": "setup-home" });
      sel.append(el("option", null, t("Prefer not to say"), { value: "" }), ...stateOptions().map(([c, n]) => el("option", null, n, { value: c })));
      sel.value = s.home || "";
      sel.onchange = () => { s.home = sel.value || null; };
      lab.append(sel);
      return [head(t("Where do you live?")), el("p", "mut", t("Optional. We use only your state to show your long weekends, because public holidays and weekends differ between states.")), lab, foot()];
    }

    function viewQuiz() {
      if (s.qi < 0) {
        const start = () => { s.qi = 0; render(); };
        return [head(t("A quick taste test")), el("p", null, t("{n} short questions about places and food. They only nudge your results, and you can adjust the outcome afterwards.", { n: s.qs.length })), foot({ nextLabel: t("Start"), onNext: start })];
      }
      const q = s.qs[s.qi];
      const opts = s.order[q.id] || (s.order[q.id] = rng() < 0.5 ? [0, 1] : [1, 0]); // option order is shuffled so "A" is not always the same side
      const h = head(t(q.q)); h.querySelector(".setup-step").textContent = s.round === 2 ? t("Extra question {n} of {total}", { n: s.qi + 1, total: s.qs.length }) : t("Question {n} of {total}", { n: s.qi + 1, total: s.qs.length });
      const bar = el("progress", "setup-bar", null, { max: String(s.qs.length), "aria-label": t("Quiz progress") }); bar.value = s.qi + 1;
      const answer = (v) => { s.answers[q.id] = v; if (s.qi + 1 < s.qs.length) { s.qi += 1; render(); } else finishQuiz(); };
      const list = el("div", "quiz-opts");
      for (const k of opts) { const o = q.opts[k]; const b = el("button", "btn choice-btn", t(o.text), { type: "button", "data-testid": "quiz-opt" }); b.onclick = () => answer(o.v); list.append(b); }
      const either = el("button", "btn choice-btn quiet", t("Either / not sure"), { type: "button", "data-testid": "quiz-either" }); either.onclick = () => answer(0);
      list.append(either);
      const f = foot({ back: false, hideNext: true });
      const back = el("button", "btn", t("Back"), { type: "button", "data-testid": "setup-back" }); back.onclick = () => { if (s.round === 2 && s.qi === 0) { s.round = 1; s.qs = s.qs1; s.qi = -1; go(steps.indexOf("result")); } else { s.qi -= 1; render(); } };
      f.insertBefore(back, f.querySelector(".spacer").nextSibling);
      return [h, bar, list, f];
    }
    function finishQuiz() { s.style = scoreAnswers(BANK, s.answers).style; s.qi = -1; s.deepDone = s.round === 2; s.round = 1; s.qs = s.qs1; go(steps.indexOf("result")); }
    // Optional second round: more questions on the axes the first answers left unsure. Everything is scored together, so the sliders are recomputed from all answers.
    function startDeeper() { const more = pickDeeper(BANK, s.answers, DEEP_LEN, rng); if (!more.length) return; s.qs = more; s.round = 2; s.qi = 0; go(steps.indexOf("quiz")); }

    function viewResult() {
      if (!s.style) s.style = Object.fromEntries(AXIS_KEYS.map((a) => [a, 0]));
      const title = el("p", "setup-style", null, { "data-testid": "style-title", "aria-live": "polite" });
      const paint = () => { title.textContent = headline(s.style).map((x) => t(x)).join(" · "); };
      paint();
      const rows = el("div", "axes");
      for (const ax of AXIS_KEYS) {
        const A = AXES[ax]; const row = el("div", "axis");
        const sl = el("input", null, null, { type: "range", min: "-100", max: "100", step: "10", "aria-label": t("{left} or {right}", { left: t(A.left), right: t(A.right) }), "data-testid": "axis-" + ax });
        sl.value = String(Math.round((s.style[ax] || 0) * 100));
        const text = () => { const v = Number(sl.value); sl.setAttribute("aria-valuetext", v <= -30 ? t("Leans towards {side}", { side: t(A.left) }) : v >= 30 ? t("Leans towards {side}", { side: t(A.right) }) : t("In the middle")); };
        text(); sl.oninput = () => { s.style[ax] = Number(sl.value) / 100; text(); paint(); };
        row.append(el("span", "axl", t(A.left)), el("span", "axr", t(A.right)), sl); rows.append(row);
      }
      const useL = el("label"); const use = el("input", null, null, { type: "checkbox", "data-testid": "use-style" }); use.checked = s.useStyle; use.onchange = () => { s.useStyle = use.checked; };
      useL.append(use, " " + t("Use my travel style to rank places and food"));
      const canDeepen = !s.deepDone && Object.keys(s.answers).length > 0 && pickDeeper(BANK, s.answers, DEEP_LEN, () => 0.5).length > 0;
      const deepBox = canDeepen ? el("div", "deeper") : null;
      if (deepBox) { const bt = el("button", "btn", t("Sharpen my result ({n} more questions)", { n: DEEP_LEN }), { type: "button", "data-testid": "quiz-deeper" }); bt.onclick = startDeeper; deepBox.append(bt, el("p", "mut small", t("Optional. The sliders will be recalculated from all your answers."))); }
      return [head(t("Your travel style")), title, el("p", "mut", t("Based on your answers. Drag any slider to adjust it.")), ...(deepBox ? [deepBox] : []), rows, useL,
        el("p", "mut small", t("This is about your taste in places and food, not a personality test. It never changes your halal or allergy filters.")),
        foot({ nextLabel: t("Finish"), onNext: () => end("done") })];
    }

    const VIEWS = { lang: viewLang, name: viewName, food: viewFood, home: viewHome, quiz: viewQuiz, result: viewResult };
    function render(keep) {
      d.replaceChildren(...VIEWS[stepName()]());
      const target = keep && d.contains(keep) ? keep : d.querySelector("[data-testid=setup-name], .choice-btn, #setupTitle");
      (target || d).focus?.();
    }
    render();
    d.showModal();
    d.querySelector("input:checked, [data-testid=setup-name], #setupTitle")?.focus();
  });
}
