// Splits chosen stops into days so that every day stays inside ONE area (never "Kudat, Sandakan, Tawau and Semporna" in one day).
// 1. Stops within radiusKm of an area's lead belong to that area (best-ranked stop leads it).
// 2. Each area is topped up with other candidates from the same neighbourhood, so a good area can fill several days.
// 3. Areas are given days best first (most relevant stops win), then visited nearest to nearest so travel between days is short.
// A state with too few places for the requested days returns fewer days (honest) instead of padding a day with far-away stops.
export const DAY_RADIUS_KM = 35;

const centre = (list) => ({ lat: list.reduce((s, x) => s + x.lat, 0) / list.length, lng: list.reduce((s, x) => s + x.lng, 0) / list.length });
function nearestOrder(list, dist) {
  const pool = [...list]; let cur = pool.shift(); const out = [cur];
  while (pool.length) { pool.sort((a, b) => dist(cur.lat, cur.lng, a.lat, a.lng) - dist(cur.lat, cur.lng, b.lat, b.lng)); cur = pool.shift(); out.push(cur); }
  return out;
}

// chosen: the best stops in rank order. pool: every candidate in rank order (used only to top up an area). Returns an array of days, each an array of stops.
export function groupDays(chosen, pool, days, perDay, dist, radiusKm = DAY_RADIUS_KM, pinIds = []) {
  if (!chosen.length || days < 1) return [];
  const hubs = [];
  chosen.forEach((r, i) => {
    const h = hubs.find((x) => dist(x.lead.lat, x.lead.lng, r.lat, r.lng) <= radiusKm);
    if (h) { h.members.push(r); h.score += 1 / (i + 1); } else hubs.push({ lead: r, members: [r], score: 1 / (i + 1) });
  });
  const taken = new Set(chosen.map((r) => r.id)), cap = perDay * days;
  for (const h of hubs) for (const r of pool) {
    if (h.members.length >= cap) break;
    if (!taken.has(r.id) && dist(h.lead.lat, h.lead.lng, r.lat, r.lng) <= radiusKm) { h.members.push(r); taken.add(r.id); }
  }
  for (const h of hubs) if (h.members.some((r) => pinIds.includes(r.id))) h.score += 1000; // a place the question names is always visited
  hubs.sort((a, b) => b.score - a.score);
  const picked = []; let left = days;
  for (const h of hubs) {
    if (left <= 0) break;
    const n = Math.min(left, Math.ceil(h.members.length / perDay));
    picked.push({ n, members: h.members.slice(0, n * perDay) });
    left -= n;
  }
  // visit the areas nearest to nearest, starting from the best one
  const order = []; const rest = picked.slice(); let cur = rest.shift(); order.push(cur);
  while (rest.length) { const c = centre(cur.members); rest.sort((a, b) => { const ca = centre(a.members), cb = centre(b.members); return dist(c.lat, c.lng, ca.lat, ca.lng) - dist(c.lat, c.lng, cb.lat, cb.lng); }); cur = rest.shift(); order.push(cur); }
  const out = [];
  for (const a of order) {
    const sorted = nearestOrder(a.members, dist), size = Math.ceil(sorted.length / a.n);
    for (let i = 0; i < a.n; i++) { const day = sorted.slice(i * size, (i + 1) * size); if (day.length) out.push(day); }
  }
  return out;
}
