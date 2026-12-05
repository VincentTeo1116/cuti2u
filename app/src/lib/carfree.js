// Car-free trips ("tak nak bawa kereta", "no car", "不开车"): plan around public transport, using only the transit data in our database.
// Approved design (4 Dec 2026): prefer stops near a bus/train stop, hide far ones only when enough are left, keep short trips around the
// state's main town, keep meals close, and say how to reach each stop. Per-state "getting there" tips are general and hand-written:
// no times, fares, route numbers or schedules (we have no verified timetable data).

const EN = /(^|[^a-z])((no|without( a| my)?|don'?t have( a)?|do not have( a)?|haven'?t got( a)?) car|car[- ]?free|car[- ]?less|(don'?t|do not|can'?t|cannot|won'?t|not going to|dont) (want to |wanna |like to )?drive|not driving|public transport|public transit|by (bus|train|lrt|mrt|monorail|ktm|ets|komuter)|(take|taking|use|using) (the |a )?(bus|train|lrt|mrt|monorail|ktm|ets|komuter|public transport))([^a-z]|$)/i;
const MS = /(^|[^a-z])((tak|tidak|x|tk|taknak|xnak|takde|tak de|tiada|tanpa)\s*(nak\s*|mahu\s*|mau\s*|ada\s*|reti\s*)?(bawa\s*|pandu\s*|memandu\s*|drive\s*|naik\s*|guna\s*|ada\s*)?kereta(?!\s*api)|(tak|tidak|x|tk)\s*(nak\s*|mahu\s*|mau\s*|reti\s*)?(pandu|memandu|drive)|pengangkutan awam|naik (bas|tren|keretapi|kereta api|lrt|mrt|ktm|ets|komuter|monorel)|guna (bas|tren|lrt|mrt|ktm|komuter))([^a-z]|$)/i;
const ZH = /没车|沒車|没有车|沒有車|无车|無車|不开车|不開車|不想开车|不想開車|不会开车|不會開車|不自驾|不自駕|公共交通|大众交通|大眾交通|(搭|坐|乘)(巴士|公车|公車|火车|火車|地铁|地鐵|轻快铁|輕快鐵|捷运|捷運)/;
export function saysCarFree(text) {
  if (typeof text !== "string") return false;
  const s = text.slice(0, 600);
  return EN.test(s) || MS.test(s) || ZH.test(s);
}

export const WALK_M = 1500;   // within this of a stop: walk from the bus/train stop
export const RIDE_M = 5000;   // within this: a short Grab/taxi ride from the stop; beyond (or no stop): needs Grab/taxi
export const HUB_KM = 40;     // short trips stay within this of the main town
const MIN_LEFT = 4;           // a filter is applied only if at least this many places are left (never an empty plan)

// the main town a car-free visitor arrives at (lat, lng). null: the state's sights are spread out with no single base.
export const HUBS = {
  KTN: { name: "Kota Bharu", at: [6.125, 102.238] }, TRG: { name: "Kuala Terengganu", at: [5.329, 103.137] },
  KUL: { name: "Kuala Lumpur", at: [3.147, 101.695] }, PNG: { name: "George Town", at: [5.414, 100.329] },
  MLK: { name: "Melaka City", at: [2.196, 102.248] }, JHR: { name: "Johor Bahru", at: [1.463, 103.761] },
  PRK: { name: "Ipoh", at: [4.597, 101.090] }, SBH: { name: "Kota Kinabalu", at: [5.980, 116.073] },
  SWK: { name: "Kuching", at: [1.553, 110.359] }, NSN: { name: "Seremban", at: [2.726, 101.938] },
  PJY: { name: "Putrajaya", at: [2.926, 101.696] }, PLS: { name: "Kangar", at: [6.441, 100.198] },
  LBN: { name: "Labuan town", at: [5.280, 115.247] }, KDH: null, PHG: null, SGR: null,
};

// General, hand-written tips for reaching each state and getting around without a car. Kept deliberately general (no times or prices).
export const GETTING_THERE = {
  KTN: "Fly to Kota Bharu (Sultan Ismail Petra Airport), take an express bus to Kota Bharu, or take the KTM East Coast train to Wakaf Bharu near Kota Bharu. In town, use Grab or the local buses from the Kota Bharu bus station.",
  TRG: "Fly to Kuala Terengganu (Sultan Mahmud Airport) or take an express bus to Kuala Terengganu. Islands such as Redang and Perhentian are reached by boat from the jetties at Merang and Kuala Besut. In town, use Grab or walk.",
  KUL: "Kuala Lumpur is easy without a car: LRT, MRT, Monorail, KTM Komuter and Rapid KL buses cover most sights, and KLIA Ekspres runs from the airport. Grab fills the gaps.",
  PNG: "Fly to Penang International Airport, or take the ETS train or an express bus to Butterworth and the ferry across to George Town. Rapid Penang buses and Grab cover the island; the old town is best on foot.",
  MLK: "Take an express bus to Melaka Sentral. There is no train station in the city, so use Grab or local buses into town; the heritage area is best on foot.",
  JHR: "Fly to Johor Bahru (Senai Airport), take an express bus to Larkin Sentral, or take a KTM train to JB Sentral. Use Grab or local buses in town; places outside Johor Bahru usually need Grab or a taxi.",
  KDH: "For Langkawi, fly to Langkawi or take the ferry from Kuala Perlis or Kuala Kedah, then use Grab or a taxi on the island. For Alor Setar, take the ETS train or an express bus, or fly to Alor Setar.",
  PRK: "Take the ETS train or an express bus to Ipoh. Use Grab or local buses around Ipoh; the old town is best on foot.",
  PHG: "Take an express bus to Kuantan or to Cameron Highlands (Tanah Rata), or fly to Kuantan. Use Grab, taxis or local tours to reach places outside town.",
  SBH: "Fly to Kota Kinabalu. Use Grab or buses in the city; Kinabalu Park and other places further out are reached by express bus, shared minivan or a tour.",
  SWK: "Fly to Kuching (or Miri for northern Sarawak). Use Grab or buses in Kuching; Bako and Semenggoh are usually reached by bus, Grab or a tour.",
  SGR: "KTM Komuter, LRT and MRT reach much of Selangor from Kuala Lumpur; use Grab for places away from the lines.",
  NSN: "Take a KTM Komuter or ETS train, or an express bus, to Seremban. Port Dickson and other places outside town need Grab, a taxi or a local bus.",
  PJY: "Take KLIA Transit or the MRT to Putrajaya Sentral, then use the local buses or Grab between the sights.",
  PLS: "Take a KTM train or an express bus to Arau, Kangar or Padang Besar. Ferries for Langkawi leave from Kuala Perlis. Use Grab or a taxi in between.",
  LBN: "Fly to Labuan, or take the ferry from Kota Kinabalu or Menumbok. Use Grab or a taxi on the island.",
};

const hasStop = (r) => !!r.transit_name && r.transit_type !== "None" && Number.isFinite(r.transit_m);
export function access(r) {
  if (!hasStop(r) || r.transit_m > RIDE_M) return { kind: "grab" };
  // OpenStreetMap often names a bus stop after a landmark ("Restoran Kapitan"): say it is a bus stop, so it is not read as a restaurant
  const stop = r.transit_type === "Bus stop" && !/bus|bas|stop|hentian|terminal|stesen|station|巴士/i.test(r.transit_name) ? r.transit_name + " bus stop" : r.transit_name;
  return { kind: r.transit_m <= WALK_M ? "walk" : "short_ride", stop, type: r.transit_type, m: r.transit_m };
}

// Narrows the candidate rows for a car-free trip. Returns { rows, notes, no_data }. Places the user named (pinIds) are always kept.
export function carFreeRows(rows, { region, days, pinIds = [], want = MIN_LEFT, dist }) {
  const notes = [];
  const keep = (r) => pinIds.includes(r.id);
  const withStop = rows.filter(hasStop);
  const no_data = rows.length > 0 && withStop.length === 0; // e.g. Johor, Labuan, Putrajaya: we have no transport details yet
  let out = rows;
  const near = out.filter((r) => keep(r) || (hasStop(r) && r.transit_m <= RIDE_M));
  if (near.length >= MIN_LEFT && near.length < out.length) { out = near; notes.push(`car-free: within ${RIDE_M / 1000} km of a bus or train stop`); }
  const hub = HUBS[region];
  if (hub && (days || 1) <= 2) {
    const around = out.filter((r) => keep(r) || (Number.isFinite(r.lat) && dist(hub.at[0], hub.at[1], r.lat, r.lng) <= HUB_KM));
    if (around.length >= Math.max(MIN_LEFT, Math.min(want, 6)) && around.length < out.length) { out = around; notes.push(`car-free: around ${hub.name} (within ${HUB_KM} km)`); }
  }
  return { rows: out, notes, no_data };
}

// small ranking nudge: walkable from a stop first, then a short ride (applied after relevance scoring, before the AI rerank)
export function carFreeBoost(rows, method) {
  const w = method === "semantic" ? 0.04 : 0.4;
  const idx = new Map(rows.map((r, i) => [r, i]));
  for (const r of rows) { const a = access(r).kind; r.score = (Number.isFinite(r.score) ? r.score : 0) + (a === "walk" ? w : a === "short_ride" ? w / 2 : 0); }
  rows.sort((a, b) => b.score - a.score || idx.get(a) - idx.get(b));
}
