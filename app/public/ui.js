// Small shared UI helpers (DOM builder, inline-SVG icons, toast, clipboard, confirm box). No framework, no emoji, no inline styles (CSP).
export const $ = (s, r = document) => r.querySelector(s);
export function el(tag, cls, text, attrs) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  if (attrs) for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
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
  logout: "M10 4H5v16h5|M15 8l4 4-4 4|M9 12h10", close: "M6 6l12 12|M18 6L6 18", back: "M19 12H5|M11 6l-6 6 6 6",
  route: "M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z|M18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4z|M8 17h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1|M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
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
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall back below */ }
  const ta = el("textarea", "sr-copy"); ta.value = text; ta.setAttribute("readonly", ""); document.body.append(ta); ta.select();
  let ok = false; try { ok = document.execCommand("copy"); } catch { ok = false; }
  ta.remove();
  return ok;
}

// Promise-based use of the shared #confirm dialog; restores its default wording afterwards (the chat-delete code relies on it).
export function confirmBox(title, text, okLabel = "Delete") {
  return new Promise((resolve) => {
    const d = $("#confirm");
    const t0 = $("#confTitle").textContent, o0 = $("#confOk").textContent;
    $("#confTitle").textContent = title; $("#confText").textContent = text; $("#confOk").textContent = okLabel;
    d.returnValue = "";
    d.onclose = () => { $("#confTitle").textContent = t0; $("#confOk").textContent = o0; d.onclose = null; resolve(d.returnValue === "ok"); };
    d.showModal();
  });
}

export function closeMenus() { document.querySelectorAll(".menu").forEach((x) => x.remove()); }
