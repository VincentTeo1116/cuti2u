// Interactive sun bear mascot controller: 6 expression states + weather & long-weekend tip bubble.
import { $, el } from "/ui.js";
import { t } from "/i18n.js";
import { REGIONS } from "/regions.js";
import { nextLongWeekend, breakName } from "/longweekend.js";
import { todayMY } from "/plan.js";

const IMAGES = {
  idle: "/images/chatbox.webp",
  thinking: "/images/chatbox-thinking.webp",
  listening: "/images/chatbox-listening.webp",
  camera: "/images/chatbox-camera.webp",
  happy: "/images/chatbox-happy.webp",
  alert: "/images/chatbox-alert.webp",
};

const WX_CACHE = new Map(); // region/coords -> { ts, data }
let curState = "idle";
let revertTimer = 0;
let tipTimer = 0;

export function setMascot(state, durationMs = 0) {
  const m = $("#chatMascot");
  if (!m || !IMAGES[state]) return;
  clearTimeout(revertTimer);
  curState = state;
  m.dataset.state = state;
  m.classList.toggle("thinking", state === "thinking");
  for (const img of m.querySelectorAll("img[data-pose]")) {
    img.hidden = img.dataset.pose !== state;
  }
  if (durationMs > 0) {
    revertTimer = setTimeout(() => {
      if (curState === state) setMascot("idle");
    }, durationMs);
  }
}

function daysBetween(isoA, isoB) {
  const a = new Date(isoA + "T00:00:00Z").getTime();
  const b = new Date(isoB + "T00:00:00Z").getTime();
  return Math.round((b - a) / 86400000);
}

async function fetchWeatherTip(region, loc) {
  const key = loc ? `${loc.lat.toFixed(2)},${loc.lng.toFixed(2)}` : region;
  if (!key) return null;
  const cached = WX_CACHE.get(key);
  if (cached && Date.now() - cached.ts < 900000) return cached.data;
  try {
    const qs = loc ? `lat=${encodeURIComponent(loc.lat)}&lng=${encodeURIComponent(loc.lng)}` : `region=${encodeURIComponent(region)}`;
    const r = await fetch(`/api/weather?${qs}`);
    if (!r.ok) return null;
    const d = await r.json();
    const today = Array.isArray(d?.days) ? d.days[0] : null;
    WX_CACHE.set(key, { ts: Date.now(), data: today });
    return today;
  } catch { return null; }
}

function weatherLine(placeName, w) {
  if (!w) return "";
  const pop = Number(w.pop);
  const rainPm = w.win?.pm != null ? w.win.pm : pop;
  if (Number.isFinite(rainPm) && rainPm >= 50) {
    return t("{place} today: rain likely ({pct}%), remember an umbrella.", { place: placeName, pct: rainPm });
  }
  if (Number.isFinite(w.tmax)) {
    return t("{place} today: around {temp}°C, great for exploring.", { place: placeName, temp: Math.round(w.tmax) });
  }
  return "";
}

export function initMascot({ getHome, getLocation }) {
  const m = $("#chatMascot");
  const tip = $("#mascotTip");
  if (!m || !tip) return;

  const hideTip = () => { clearTimeout(tipTimer); tip.hidden = true; m.setAttribute("aria-expanded", "false"); };
  const showTip = async () => {
    clearTimeout(tipTimer);
    const home = getHome();
    const loc = getLocation();
    const region = home || loc?.region || "";
    const placeName = region && REGIONS[region] ? t(REGIONS[region].name) : t("Malaysia");
    const lines = [];

    if (region) {
      const lw = nextLongWeekend(region);
      if (lw) {
        const diff = daysBetween(todayMY(), lw.start);
        if (diff > 0) lines.push(t("Next long weekend in {place}: {days} days away ({name}).", { place: placeName, days: diff, name: breakName(lw) }));
        else lines.push(t("Long weekend in {place} is happening now ({name})!", { place: placeName, name: breakName(lw) }));
      }
      const w = await fetchWeatherTip(region, loc);
      const wl = weatherLine(placeName, w);
      if (wl) lines.push(wl);
    }
    if (!lines.length) {
      lines.push(t("Tip: set your Home state in Personalization or share your location for weather & long weekend reminders!"));
    }

    tip.replaceChildren(...lines.map((txt) => el("p", null, txt)));
    tip.hidden = false;
    m.setAttribute("aria-expanded", "true");
    tipTimer = setTimeout(hideTip, 6500);
  };

  m.onclick = (e) => {
    e.stopPropagation();
    if (tip.hidden) showTip(); else hideTip();
  };
  document.addEventListener("click", (e) => {
    if (!tip.hidden && !m.contains(e.target) && !tip.contains(e.target)) hideTip();
  });

  // Watch Voice and Snap-to-Story dialogs so mascot reacts automatically when opened/closed
  const watchDialog = (id, pose) => {
    const d = $(id);
    if (!d) return;
    new MutationObserver(() => {
      if (d.open) setMascot(pose);
      else if (curState === pose) setMascot("idle");
    }).observe(d, { attributes: true, attributeFilter: ["open"] });
  };
  watchDialog("#voice", "listening");
  watchDialog("#tour", "camera");
  document.addEventListener("cuti2u:mascot-happy", () => setMascot("happy", 3200));
}
