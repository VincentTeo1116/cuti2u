// Read-only shared trip viewer (R25). Everything is written with textContent; nothing from the server is parsed as HTML.
import { t, N_ } from "/i18n.js";
import { placeUrl } from "/maps.js";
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
  const groups = new Map();
  for (const p of d.places) { const k = p.day || 0; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
  const host = $("#places");
  for (const k of [...groups.keys()].sort((a, c) => (a || 99) - (c || 99))) {
    host.append(mk("h3", "daylabel", k ? t("Day {n}", { n: k }) : t("Places")));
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
} catch (e) {
  $("#title").textContent = t("Link not available");
  $("#meta").textContent = "";
  const er = $("#err"); er.hidden = false; er.textContent = e.message || t("Could not load this trip.");
}
