// Read-only shared trip viewer (R25). Everything is written with textContent; nothing from the server is parsed as HTML.
import { t, N_ } from "/i18n.js";
import { placeUrl, routeUrl } from "/maps.js";
import { dateLabel } from "/tripviz.js";
import { getLang } from "/i18n.js";
import { loadTripWeather, paintWeather, fillWeatherBox } from "/weatherui.js";
const id = location.pathname.split("/").pop();
const $ = (s) => document.querySelector(s);
const HALAL = { jakim_certified: N_("JAKIM certified"), muslim_owned: N_("Muslim-owned"), pork_free: N_("Pork-free, not certified"), non_halal: N_("Non-halal"), unknown: N_("Halal unverified") };
function mk(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

try {
  const res = await fetch("/api/trip-share/" + encodeURIComponent(id));
  if (!res.ok) throw new Error(res.status === 404 ? t("This trip link does not exist or has expired.") : t("Could not load this trip. Please try again later."));
  const d = await res.json();
  document.title = d.name + " · cuti2u";
  $("#title").textContent = d.name;
  $("#meta").textContent = [d.region, t("Shared on {created} · expires {expires}", { created: String(d.created_at || "").slice(0, 10), expires: String(d.expires_at || "").slice(0, 10) })].filter(Boolean).join(" · ");
  const b = d.budget;
  if (b && b.priced) $("#budget").textContent = b.unknown ? t("Rough cost per person: RM{min}–RM{max} ({priced} priced, {unknown} with no price in our data).", b) : t("Rough cost per person: RM{min}–RM{max} ({priced} priced).", b);
  const LOCALE = { en: "en-MY", ms: "ms-MY", zh: "zh-CN" }[getLang()] || "en-MY";
  const hasPos = (p) => Number.isFinite(p.lat) && Number.isFinite(p.lng);
  const routeLink = (stops, label) => {
    const m = routeUrl(stops); if (!m) return null;
    const a = mk("a", "btn primary route-btn", label); a.href = typeof m === "string" ? m : m.url; a.target = "_blank"; a.rel = "noopener noreferrer"; a.dataset.testid = "route-link";
    return { a, truncated: Boolean(m && m.truncated) };
  };
  const scheduled = d.places.filter((p) => p.day && hasPos(p)).sort((a, c) => a.day - c.day); // already in the saved order inside a day (sort is stable)
  const all = scheduled.length >= 2 ? routeLink(scheduled, t("Open the whole route in Google Maps")) : null;
  if (all) { const row = mk("div", "route-row"); row.append(all.a); if (all.truncated) row.append(mk("div", "mut", t("Google Maps accepts at most 9 middle stops, so the link skips some."))); $("#budget").after(row); }
  const groups = new Map();
  for (const p of d.places) { const k = p.day || 0; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
  const host = $("#places");
  for (const k of [...groups.keys()].sort((a, c) => (a || 99) - (c || 99))) {
    const dh = mk("h3", "daylabel", k ? [t("Day {n}", { n: k }), dateLabel(d.start_date, k, LOCALE)].filter(Boolean).join(" · ") : t("Places"));
    if (k) dh.dataset.wxDay = String(k);
    host.append(dh);
    const dayStops = groups.get(k).filter(hasPos);
    const dl = k && dayStops.length >= 1 ? routeLink(dayStops, t("Open day {n} in Google Maps", { n: k })) : null;
    if (dl) { const row = mk("div", "route-row"); row.append(dl.a); if (dl.truncated) row.append(mk("div", "mut", t("Google Maps accepts at most 9 middle stops, so the link skips some."))); host.append(row); }
    const ul = mk("ul", "plist");
    for (const p of groups.get(k)) {
      const li = mk("li", "prow");
      const top = mk("div", "prow-top");
      top.append(mk("b", null, p.name));
      top.append(mk("span", "mut", [p.type === "restaurant" ? t("Food") : t("Sight"), p.city, p.tier === "maybe" ? t("Maybe") : t("Must-go"), p.visited ? t("Visited") : "", p.price ? (p.price.max > 0 ? `RM${p.price.min}–${p.price.max}` : t("Free")) : ""].filter(Boolean).join(" · ")));
      li.append(top);
      if (p.type === "restaurant") li.append(mk("div", "mut", t(HALAL[p.halal_status] || HALAL.unknown)));
      if (Number.isFinite(p.lat) && Number.isFinite(p.lng)) {
        const a = mk("a", "act", t("Open in Maps"));
        a.href = placeUrl(p); a.target = "_blank"; a.rel = "noopener noreferrer";
        li.append(a);
      }
      ul.append(li);
    }
    host.append(ul);
  }
  if (!d.places.length) host.append(mk("p", "mut", t("This trip has no places yet.")));
  // weather for the trip days (only with a start date); shown after the page, and a missing forecast just means no chips
  if (d.start_date && d.places.some((p) => p.day)) {
    const box = mk("div", "wx-box"); box.dataset.testid = "wx-box"; box.setAttribute("aria-live", "polite"); host.before(box);
    loadTripWeather(d.places.map((p) => ({ day: p.day, lat: p.lat, lng: p.lng })), d.start_date).then((wx) => { paintWeather(host, wx, {}); fillWeatherBox(box, wx, { region: null, start_date: d.start_date }, []); });
  }
} catch (e) {
  $("#title").textContent = t("Link not available");
  $("#meta").textContent = "";
  const er = $("#err"); er.hidden = false; er.textContent = e.message || t("Could not load this trip.");
}
