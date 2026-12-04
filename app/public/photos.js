// Place photos: a swipeable strip at the top of an attraction card, and a full-screen viewer (prev/next, zoom, 3-second slideshow).
// Photos are free-licence Wikimedia Commons files, checked by a person and served from our own site (scripts/photos.mjs);
// every photo shows its author and licence. Restaurants have no photos.
import { el, icon } from "/ui.js";
import { t } from "/i18n.js";

let DATA = null, loading = null;
// Loads /photos.json once. Resolves to true when photos are available (cards drawn earlier can then be redrawn).
export function loadPhotos() {
  if (!loading) loading = fetch("/photos.json").then((r) => (r.ok ? r.json() : {})).catch(() => ({})).then((d) => { DATA = d && typeof d === "object" ? d : {}; return Object.keys(DATA).length > 0; });
  return loading;
}
export const photosFor = (id) => (DATA && Object.prototype.hasOwnProperty.call(DATA, id) ? DATA[id] : []);
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const credit = (p) => `${p.author} · ${p.licence}`;
function creditLink(p, cls) {
  const a = el("a", cls, t("Photo: {credit}", { credit: credit(p) }), { href: p.source, target: "_blank", rel: "noopener noreferrer" });
  return a;
}

export const MASCOT_FALLBACK_SRC = "/images/wira-manja-fallback.jpg";

// Fallback card header when a place has no photo: Visit Malaysia 2026 mascots (Wira & Manja) on the Figma emerald green background.
export function photoFallback(name) {
  const fig = el("figure", "ph ph-fallback", null, { "data-testid": "photo-fallback" });
  const img = el("img", null, null, {
    src: MASCOT_FALLBACK_SRC,
    width: "400",
    height: "225",
    loading: "lazy",
    decoding: "async",
    alt: name ? t("Visit Malaysia mascots Wira and Manja for {name}", { name }) : t("Visit Malaysia mascots Wira and Manja"),
  });
  fig.append(img);
  return fig;
}

// The strip on a card: one photo visible, swipe or arrows for the others, dots show where you are. Never moves by itself.
export function photoStrip(id, name) {
  const list = photosFor(id);
  if (!list.length) return null;
  const fig = el("figure", "ph", null, { "data-testid": "photo-strip", "aria-roledescription": t("photos"), "aria-label": t("Photos of {name}", { name }) });
  const track = el("div", "ph-track");
  list.forEach((p, i) => {
    const b = el("button", "ph-slide", null, { type: "button", "aria-label": t("Open photo {n} of {total} full screen", { n: i + 1, total: list.length }), "data-testid": "photo-open" });
    const img = el("img", null, null, { src: p.sm, srcset: `${p.sm} 400w, ${p.src} 960w`, sizes: "(max-width: 600px) 92vw, 320px", width: "400", height: "225", loading: "lazy", decoding: "async", alt: t("{name}, photo {n} of {total}", { name, n: i + 1, total: list.length }) });
    img.addEventListener("error", () => { fig.replaceWith(photoFallback(name)); }, { once: true }); // a photo that fails to load falls back to Wira & Manja
    b.append(img);
    b.onclick = () => openViewer(id, name, i);
    track.append(b);
  });
  fig.append(track);
  const cap = el("figcaption", "ph-cap");
  const cred = creditLink(list[0], "ph-credit");
  cred.setAttribute("data-testid", "photo-credit");
  cap.append(cred);
  fig.append(cap);
  if (list.length > 1) {
    const dots = el("div", "ph-dots", null, { "aria-hidden": "true" });
    list.forEach(() => dots.append(el("span", "ph-dot")));
    const prev = el("button", "ph-nav prev", null, { type: "button", "aria-label": t("Previous photo"), "data-testid": "photo-prev" });
    const next = el("button", "ph-nav next", null, { type: "button", "aria-label": t("Next photo"), "data-testid": "photo-next" });
    prev.append(icon("left", 18)); next.append(icon("right", 18));
    fig.append(prev, next, dots);
    let cur = 0;
    const show = (i) => {
      cur = Math.max(0, Math.min(list.length - 1, i));
      [...dots.children].forEach((d, k) => d.classList.toggle("on", k === cur));
      prev.disabled = cur === 0; next.disabled = cur === list.length - 1;
      cred.textContent = t("Photo: {credit}", { credit: credit(list[cur]) }); cred.href = list[cur].source;
      fig.dataset.index = String(cur);
    };
    const go = (i) => { track.scrollTo({ left: i * track.clientWidth, behavior: reduced() ? "auto" : "smooth" }); show(i); };
    prev.onclick = () => go(cur - 1);
    next.onclick = () => go(cur + 1);
    let raf = 0;
    track.addEventListener("scroll", () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { if (track.clientWidth) show(Math.round(track.scrollLeft / track.clientWidth)); }); }, { passive: true });
    show(0);
  }
  return fig;
}

// ---------------------------------------------------------------- full-screen viewer
let V = null;
function viewer() {
  if (V) return V;
  const d = el("dialog", "viewer", null, { "data-testid": "photo-viewer", "aria-label": t("Photo viewer") });
  const top = el("div", "pv-top");
  const title = el("h2", "pv-title");
  const count = el("span", "pv-count", null, { "data-testid": "viewer-count", "aria-live": "polite" });
  const play = el("button", "pv-btn", null, { type: "button", "data-testid": "viewer-play" });
  const zoom = el("button", "pv-btn", null, { type: "button", "data-testid": "viewer-zoom" });
  const close = el("button", "pv-btn", null, { type: "button", "aria-label": t("Close"), "data-testid": "viewer-close" });
  close.append(icon("close", 20));
  top.append(title, count, play, zoom, close);
  const stage = el("div", "pv-stage");
  const img = el("img", "pv-img", null, { alt: "", "data-testid": "viewer-img" });
  stage.append(img);
  const prev = el("button", "pv-nav prev", null, { type: "button", "aria-label": t("Previous photo"), "data-testid": "viewer-prev" });
  const next = el("button", "pv-nav next", null, { type: "button", "aria-label": t("Next photo"), "data-testid": "viewer-next" });
  prev.append(icon("left", 26)); next.append(icon("right", 26));
  const cap = el("p", "pv-cap");
  d.append(top, stage, prev, next, cap);
  document.body.append(d);
  V = { d, title, count, play, zoom, close, stage, img, prev, next, cap, list: [], name: "", i: 0, timer: 0, zoomed: false };

  const stop = () => { clearInterval(V.timer); V.timer = 0; setPlay(); };
  const setPlay = () => {
    V.play.replaceChildren(icon(V.timer ? "pause" : "play", 20));
    V.play.setAttribute("aria-label", V.timer ? t("Pause slideshow") : t("Play slideshow"));
    V.play.setAttribute("aria-pressed", String(!!V.timer));
    V.play.hidden = V.list.length < 2 || reduced(); // no automatic movement for people who asked for reduced motion
  };
  const setZoom = (z) => {
    V.zoomed = z; V.stage.classList.toggle("zoomed", z);
    V.zoom.replaceChildren(icon(z ? "unzoom" : "zoom", 20));
    V.zoom.setAttribute("aria-label", z ? t("Zoom out") : t("Zoom in"));
    V.zoom.setAttribute("aria-pressed", String(z));
    if (z) requestAnimationFrame(() => { V.stage.scrollLeft = (V.stage.scrollWidth - V.stage.clientWidth) / 2; V.stage.scrollTop = (V.stage.scrollHeight - V.stage.clientHeight) / 2; });
  };
  V.show = (i) => {
    const n = V.list.length;
    V.i = (i + n) % n;
    const p = V.list[V.i];
    V.img.src = p.src;
    V.img.alt = t("{name}, photo {n} of {total}", { name: V.name, n: V.i + 1, total: n });
    V.count.textContent = t("{n} of {total}", { n: V.i + 1, total: n });
    V.cap.replaceChildren(creditLink(p, "pv-credit"));
    V.prev.hidden = V.next.hidden = n < 2;
    setZoom(false);
  };
  V.stop = stop; V.setPlay = setPlay;
  prev.onclick = () => { stop(); V.show(V.i - 1); };
  next.onclick = () => { stop(); V.show(V.i + 1); };
  close.onclick = () => d.close();
  zoom.onclick = () => { stop(); setZoom(!V.zoomed); };
  img.ondblclick = () => { stop(); setZoom(!V.zoomed); };
  play.onclick = () => {
    if (V.timer) return stop();
    V.timer = setInterval(() => V.show(V.i + 1), 3000);
    setPlay();
  };
  // any touch on the photo stops the slideshow; a horizontal swipe (when not zoomed) changes photo
  let sx = null, sy = null;
  stage.addEventListener("pointerdown", (e) => { if (V.timer) stop(); sx = e.clientX; sy = e.clientY; });
  stage.addEventListener("pointerup", (e) => {
    if (sx == null || V.zoomed) return;
    const dx = e.clientX - sx, dy = e.clientY - sy; sx = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) V.show(V.i + (dx < 0 ? 1 : -1));
  });
  d.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") { stop(); V.show(V.i - 1); e.preventDefault(); }
    else if (e.key === "ArrowRight") { stop(); V.show(V.i + 1); e.preventDefault(); }
  });
  d.addEventListener("close", () => { stop(); setZoom(false); document.body.classList.remove("noscroll"); V.opener?.focus?.(); });
  d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
  return V;
}
export function openViewer(id, name, i = 0) {
  const v = viewer();
  v.list = photosFor(id); v.name = name;
  if (!v.list.length) return;
  v.opener = document.activeElement;
  v.title.textContent = name;
  v.stop();
  v.show(i);
  v.setPlay();
  document.body.classList.add("noscroll");
  v.d.showModal();
  v.close.focus();
}
// language switch: redraw labels of an open viewer
export function relocalizeViewer() {
  if (!V) return;
  V.d.setAttribute("aria-label", t("Photo viewer"));
  V.close.setAttribute("aria-label", t("Close"));
  V.prev.setAttribute("aria-label", t("Previous photo")); V.next.setAttribute("aria-label", t("Next photo"));
  if (V.d.open) { V.show(V.i); V.setPlay(); }
}
