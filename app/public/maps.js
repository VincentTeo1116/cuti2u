// Google Maps links (R35). PURE, no imports: shared by the pages (cards, trips, shared trip) and the Worker (route links in src/lib/tripcalc.js).
// Why not a bare coordinate pin: our coordinates were drafted from model knowledge and can be a few hundred metres off, which drops the pin on
// the wrong building and shows no business listing. Searching by NAME + CITY finds the real listing (hours, photos, reviews, directions);
// our coordinates are kept only to centre the map so that a chain's wrong branch is unlikely to win.
// The "/@lat,lng,17z" part is not in Google's documented URL spec; if it ever stops working, set BIAS_TO_COORDS to false (one line) to use the documented format.
const BIAS_TO_COORDS = true;
const SEARCH = "https://www.google.com/maps/search/";

const clean = (s) => String(s ?? "")
  .replace(/[\u0000-\u001F\u007F|<>"]/g, " ")   // control characters and characters that break URLs or the "|" waypoint separator
  .replace(/\([^)]*\)/g, " ")                    // "Wong Ah Wah Restaurant (Jalan Alor)" -> brackets confuse search
  .replace(/\s+/g, " ").trim();
const nameOf = (p) => clean(typeof p?.name === "object" && p.name ? p.name.en : p?.name);
const validCoords = (p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lng) && p.lat >= 0.5 && p.lat <= 7.7 && p.lng >= 99 && p.lng <= 120; // Malaysia

// "Name, City, Malaysia" (the city is skipped when the name already contains it). "" when the place has no name.
export function placeQuery(p) {
  const name = nameOf(p);
  if (!name) return "";
  const city = clean(p?.city);
  const parts = [name];
  if (city && !name.toLowerCase().includes(city.toLowerCase())) parts.push(city);
  parts.push("Malaysia");
  return parts.join(", ");
}

// A link that opens one place on Google Maps.
export function placeUrl(p) {
  const q = placeQuery(p);
  if (!q) return validCoords(p) ? SEARCH + "?api=1&query=" + encodeURIComponent(p.lat + "," + p.lng) : SEARCH; // no name at all: last resort is the pin
  if (BIAS_TO_COORDS && validCoords(p)) return SEARCH + encodeURIComponent(q) + "/@" + p.lat.toFixed(5) + "," + p.lng.toFixed(5) + ",17z";
  return SEARCH + "?api=1&query=" + encodeURIComponent(q);
}

// Text for one stop in a directions link (origin, destination or waypoint): the name query, else the coordinates.
export function stopText(p) {
  const q = placeQuery(p);
  if (q) return q;
  return validCoords(p) ? p.lat + "," + p.lng : "";
}
