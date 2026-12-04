// "Show the waiter" allergy card. Built on the phone from the saved profile; nothing is sent to the server or the AI.
// The part the staff read comes from waiter-text.js (fixed, checked sentences). Everything around it is in the user's own language (t()).
import { $, el, icon, toast, label } from "/ui.js";
import { t, N_ } from "/i18n.js";
import { WAITER_LANGS, DEFAULT_WAITER_LANG, buildCard, cardNeeds, hasNeeds } from "/waiter-text.js";
import { allergenImg, loadIconImage } from "/waiter-icons.js";

const KEY = "cuti2u.waiter.lang";
const RESULT = {
  yes: [N_("The waiter answered yes: it contains something on your list. Choose another dish."), "bad"],
  no: [N_("The waiter answered no. Allergy details can still be wrong, so stay careful."), "ok"],
  unsure: [N_("The waiter is not sure. Ask the cook, or choose another dish."), "warn"],
};
const FONT = '"Plus Jakarta Sans","Microsoft YaHei","PingFang SC","Noto Sans CJK SC","Noto Sans SC",sans-serif';

let st = null; // { profile, allergens, onSaveNeeds, onEdit, wl, answer }
let wake = null, opener = null, wired = false;

function savedWl() { try { const v = localStorage.getItem(KEY); if (WAITER_LANGS.some((l) => l.code === v)) return v; } catch { /* blocked storage */ } return DEFAULT_WAITER_LANG; }
// Keep the screen on while the card is shown (it is held out to someone else). Unsupported or refused: the card still works.
async function keepAwake(on) {
  try {
    if (on) { if (!wake && "wakeLock" in navigator && document.visibilityState === "visible") { wake = await navigator.wakeLock.request("screen"); wake.addEventListener?.("release", () => { wake = null; }); } }
    else if (wake) { const w = wake; wake = null; await w.release(); }
  } catch { wake = null; }
}

export function openWaiterCard(opts) {
  const d = $("#waiter");
  if (!d) return;
  st = { ...opts, wl: savedWl(), answer: null };
  if (!wired) {
    wired = true;
    d.addEventListener("close", () => { keepAwake(false); const o = opener; opener = null; if (o && o.isConnected) o.focus(); });
    document.addEventListener("visibilitychange", () => { if (d.open && document.visibilityState === "visible") keepAwake(true); });
  }
  opener = document.activeElement;
  render();
  if (!d.open) d.showModal();
  keepAwake(true);
  $("#wcTitle")?.focus();
}
// Redraw in the new UI language if the card is open (the staff's part does not change).
export function relocalizeWaiter() { if (st && $("#waiter")?.open) render(); }

function render() {
  const body = $("#waiterBody");
  const needs = cardNeeds(st.profile);
  body.replaceChildren();
  const top = el("div", "wc-top");
  const h = el("h2", null, t("Show this to the waiter"), { id: "wcTitle", tabindex: "-1" });
  const close = el("button", "btn icon wc-close", null, { type: "button", "aria-label": t("Close"), "data-testid": "wc-close" });
  close.append(icon("close", 20)); close.onclick = () => $("#waiter").close();
  top.append(h, close);
  body.append(top);
  if (!hasNeeds(needs)) { body.append(pickForm()); return; }

  // which language the staff read
  const seg = el("div", "wc-langs", null, { role: "radiogroup", "aria-label": t("Card language") });
  const pick = (code) => { st.wl = code; st.answer = null; try { localStorage.setItem(KEY, code); } catch { /* blocked */ } render(); $(`[data-testid=wc-lang-${code}]`)?.focus(); };
  WAITER_LANGS.forEach((L, i) => {
    const on = L.code === st.wl;
    const b = el("button", "wc-lang", L.label, { type: "button", role: "radio", "aria-checked": String(on), tabindex: on ? "0" : "-1", lang: L.code === "zh" ? "zh-Hans" : L.code, "data-testid": "wc-lang-" + L.code });
    b.onclick = () => pick(L.code);
    b.onkeydown = (e) => { if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return; e.preventDefault(); const step = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 1; pick(WAITER_LANGS[(i + step + WAITER_LANGS.length) % WAITER_LANGS.length].code); };
    seg.append(b);
  });
  const langRow = el("div", "wc-langrow"); langRow.append(el("span", "mut", t("Language for the staff")), seg);
  body.append(langRow);

  // the part the staff read
  const c = buildCard(needs, st.wl);
  const card = el("div", "wc-card", null, { lang: c.lang === "zh" ? "zh-Hans" : c.lang, "data-testid": "wc-card" });
  card.append(el("h3", null, c.title));
  if (c.allergic) {
    card.append(el("p", "wc-lead", c.allergic));
    const ul = el("ul", "wc-al");
    for (const a of c.allergens) {
      const li = el("li", null, null, { "data-allergen": a.code });
      const ico = allergenImg(a.code);
      const info = el("div", "wc-al-body");
      info.append(el("strong", null, a.name), el("span", null, a.often));
      if (ico) li.append(ico);
      li.append(info);
      ul.append(li);
    }
    card.append(ul, el("p", "wc-severe", c.severe));
  }
  if (c.halal) {
    const row = el("div", "wc-diet-row", null, { "data-testid": "wc-halal" });
    const ico = allergenImg("halal"); if (ico) row.append(ico);
    row.append(el("p", "wc-diet", c.halal));
    card.append(row);
  }
  if (c.veg) {
    const row = el("div", "wc-diet-row", null, { "data-testid": "wc-veg" });
    const ico = allergenImg("veg"); if (ico) row.append(ico);
    row.append(el("p", "wc-diet", c.veg));
    card.append(row);
  }
  card.append(el("p", "wc-ask", c.ask), el("p", "wc-lead", c.answer));
  const ans = el("div", "wc-answers");
  const thanks = el("p", "wc-thanks", st.answer ? c.thanks : "");
  const res = el("p", "wc-result", null, { role: "status", "data-testid": "wc-result" });
  const show = () => {
    ans.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.k === st.answer)));
    thanks.textContent = st.answer ? c.thanks : "";
    res.className = "wc-result" + (st.answer ? " " + RESULT[st.answer][1] : "");
    res.textContent = st.answer ? t(RESULT[st.answer][0]) : "";
  };
  for (const k of ["yes", "no", "unsure"]) {
    const b = el("button", "wc-ans", c.buttons[k], { type: "button", "data-k": k, "aria-pressed": "false", "data-testid": "wc-ans-" + k });
    b.onclick = () => { st.answer = k; show(); };
    ans.append(b);
  }
  card.append(ans, thanks);
  body.append(card, res);
  show();

  // the user's own language again
  const items = [...(needs.halal ? [t("Halal only")] : []), ...(needs.vegetarian ? [t("Vegetarian")] : []), ...needs.allergens.map((a) => label("allergen", a))];
  const foot = el("div", "wc-foot");
  foot.append(el("p", "mut", t("On this card: {list}", { list: items.join(", ") }), { "data-testid": "wc-summary" }));
  const acts = el("div", "wc-acts");
  const img = el("button", "btn", null, { type: "button", "data-testid": "wc-save-image" }); img.append(icon("download", 16), el("span", null, t("Save as image")));
  img.onclick = () => saveImage(c);
  acts.append(img);
  if (st.onEdit) { const ed = el("button", "btn", null, { type: "button", "data-testid": "wc-edit" }); ed.append(icon("sliders", 16), el("span", null, t("Change what is on the card"))); ed.onclick = () => { $("#waiter").close(); st.onEdit(); }; acts.append(ed); }
  foot.append(acts, el("p", "wc-emergency", t("In an emergency, call 999. This card helps you ask; it does not replace medical advice. Carry your medicine."), { "data-testid": "wc-emergency" }));
  body.append(foot);
}

// No needs saved yet: pick them here (they are saved to the profile, because the same list filters every answer).
function pickForm() {
  const f = el("form", "wc-pick", null, { "data-testid": "wc-pick" });
  f.append(el("p", null, t("Tick what you cannot eat. The card is then written for you in English, Malay and Chinese.")));
  const box = (value, text) => { const l = el("label"); const i = el("input", null, null, { type: "checkbox", value }); l.append(i, document.createTextNode(" " + text)); return l; };
  const diet = el("div", "wc-pick-diet"); diet.append(box("halal", t("Halal only")), box("vegetarian", t("Vegetarian")));
  const fs = el("fieldset"); fs.append(el("legend", null, t("Allergies")));
  const grid = el("div", "al-grid"); grid.append(...st.allergens.map((a) => box(a, label("allergen", a)))); fs.append(grid);
  const go = el("button", "btn primary", t("Show the card"), { type: "submit", "data-testid": "wc-pick-go" });
  f.append(diet, fs, el("p", "mut", t("This is also saved to My profile and used to filter answers.")), go);
  f.onsubmit = (e) => {
    e.preventDefault();
    const on = [...f.querySelectorAll("input:checked")].map((i) => i.value);
    const needs = { halal: on.includes("halal"), vegetarian: on.includes("vegetarian"), allergens: on.filter((v) => st.allergens.includes(v)) };
    if (!hasNeeds(cardNeeds(needs))) { toast(t("Tick at least one item.")); return; }
    st.onSaveNeeds?.(needs);
    st.profile = { ...st.profile, ...needs };
    render(); $("#wcTitle")?.focus();
  };
  return f;
}

// ---------------------------------------------------------------- save as image (for when the app cannot load at the table)
// Splits text so it can wrap: Chinese characters one by one, other words whole.
function tokens(s) { return String(s).match(/[⺀-鿿豈-﫿＀-￯　-〿]|[^\s⺀-鿿豈-﫿＀-￯　-〿]+|\s+/g) || []; }
function wrap(ctx, text, max) {
  const lines = []; let cur = "";
  for (const tk of tokens(text)) {
    const next = cur + tk;
    if (cur && ctx.measureText(next.trimEnd()).width > max && !/^\s+$/.test(tk)) { lines.push(cur.trimEnd()); cur = tk.trimStart(); }
    else cur = next;
  }
  if (cur.trim()) lines.push(cur.trimEnd());
  return lines;
}
export function cardBlocks(c) {
  const b = [{ text: c.title, size: 64, weight: 700, gap: 28 }];
  if (c.allergic) {
    b.push({ text: c.allergic, size: 38, weight: 700, gap: 14 });
    for (const a of c.allergens) { b.push({ text: a.name, size: 46, weight: 700, gap: 4, icon: a.code, indent: 120 }); b.push({ text: a.often, size: 32, weight: 500, gap: 22, mut: true, indent: 120 }); }
    b.push({ text: c.severe, size: 36, weight: 600, gap: 24 });
  }
  if (c.halal) b.push({ text: c.halal, size: 36, weight: 600, gap: 24, icon: "halal", indent: 120 });
  if (c.veg) b.push({ text: c.veg, size: 36, weight: 600, gap: 24, icon: "veg", indent: 120 });
  b.push({ text: c.ask, size: 44, weight: 700, gap: 24 });
  return b;
}
async function saveImage(c) {
  try {
    await document.fonts?.ready;
    const W = 1080, pad = 72, cv = document.createElement("canvas"), ctx = cv.getContext("2d");
    const blocks = cardBlocks(c);
    const icons = {};
    await Promise.all([...new Set(blocks.map((bl) => bl.icon).filter(Boolean))].map(async (code) => { icons[code] = await loadIconImage(code); }));
    const lay = () => {
      let y = pad; const out = []; const imgs = [];
      for (const bl of blocks) {
        const startY = y;
        if (bl.icon && icons[bl.icon]) imgs.push({ img: icons[bl.icon], y: startY + 6 });
        ctx.font = `${bl.weight} ${bl.size}px ${FONT}`;
        for (const line of wrap(ctx, bl.text, W - pad * 2 - (bl.indent || 0))) { y += bl.size * 1.25; out.push({ bl, line, y }); }
        if (bl.icon && icons[bl.icon] && y - startY < 96) y = startY + 96;
        y += bl.gap;
      }
      return { out, imgs, h: y + pad + 40 };
    };
    cv.width = W; let L = lay(); cv.height = Math.ceil(L.h); L = lay(); // resizing resets the context, so lay out again
    ctx.fillStyle = "#fffdf8"; ctx.fillRect(0, 0, W, cv.height);
    ctx.fillStyle = "#145243"; ctx.fillRect(0, 0, W, 16);
    for (const { img, y } of L.imgs) ctx.drawImage(img, pad, y, 96, 96);
    for (const { bl, line, y } of L.out) { ctx.font = `${bl.weight} ${bl.size}px ${FONT}`; ctx.fillStyle = bl.mut ? "#3f4f4c" : "#111c1a"; ctx.fillText(line, pad + (bl.indent || 0), y); }
    ctx.font = `600 28px ${FONT}`; ctx.fillStyle = "#3f4f4c"; ctx.fillText("cuti2u", pad, cv.height - pad + 10);
    const blob = await new Promise((r) => cv.toBlob(r, "image/png"));
    if (!blob) throw new Error("no image");
    const url = URL.createObjectURL(blob);
    const a = el("a", null, null, { href: url, download: `allergy-card-${c.lang}.png` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast(t("Card saved as an image."));
  } catch {
    toast(t("Could not save the image. Take a screenshot instead."));
  }
}
