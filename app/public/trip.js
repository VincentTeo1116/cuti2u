// Read-only shared trip viewer (R25). Everything is written with textContent; nothing from the server is parsed as HTML.
const id = location.pathname.split("/").pop();
const $ = (s) => document.querySelector(s);
const HALAL = { jakim_certified: "JAKIM certified", muslim_owned: "Muslim-owned", pork_free: "Pork-free, not certified", non_halal: "Non-halal", unknown: "Halal unverified" };
function mk(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

try {
  const res = await fetch("/api/trip-share/" + encodeURIComponent(id));
  if (!res.ok) throw new Error(res.status === 404 ? "This trip link does not exist or has expired." : "Could not load this trip. Please try again later.");
  const d = await res.json();
  document.title = d.name + " · cuti2u";
  $("#title").textContent = d.name;
  $("#meta").textContent = [d.region, "Shared on " + String(d.created_at || "").slice(0, 10), "expires " + String(d.expires_at || "").slice(0, 10)].filter(Boolean).join(" · ");
  const b = d.budget;
  if (b && b.priced) $("#budget").textContent = `Rough cost per person: RM${b.min}–RM${b.max} (${b.priced} priced${b.unknown ? ", " + b.unknown + " with no price in our data" : ""}).`;
  const groups = new Map();
  for (const p of d.places) { const k = p.day || 0; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
  const host = $("#places");
  for (const k of [...groups.keys()].sort((a, c) => (a || 99) - (c || 99))) {
    host.append(mk("h3", "daylabel", k ? "Day " + k : "Places"));
    const ul = mk("ul", "plist");
    for (const p of groups.get(k)) {
      const li = mk("li", "prow");
      const top = mk("div", "prow-top");
      top.append(mk("b", null, p.name));
      top.append(mk("span", "mut", [p.type === "restaurant" ? "Food" : "Sight", p.city, p.tier === "maybe" ? "Maybe" : "Must-go", p.visited ? "Visited" : "", p.price ? (p.price.max > 0 ? `RM${p.price.min}–${p.price.max}` : "Free") : ""].filter(Boolean).join(" · ")));
      li.append(top);
      if (p.type === "restaurant") li.append(mk("div", "mut", HALAL[p.halal_status] || HALAL.unknown));
      if (Number.isFinite(p.lat) && Number.isFinite(p.lng)) {
        const a = mk("a", "act", "Open in Maps");
        a.href = `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`; a.target = "_blank"; a.rel = "noopener noreferrer";
        li.append(a);
      }
      ul.append(li);
    }
    host.append(ul);
  }
  if (!d.places.length) host.append(mk("p", "mut", "This trip has no places yet."));
} catch (e) {
  $("#title").textContent = "Link not available";
  $("#meta").textContent = "";
  const er = $("#err"); er.hidden = false; er.textContent = e.message || "Could not load this trip.";
}
