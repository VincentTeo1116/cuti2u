// Malaysian public holidays and long weekends. PURE (no DOM), shared by the page and the tests.
// SOURCE: "Jadual Hari Kelepasan Am Persekutuan dan Negeri 2027", Bahagian Kabinet, Perlembagaan dan Perhubungan Antara Kerajaan,
// Jabatan Perdana Menteri: https://www.kabinet.gov.my/storage/2026/08/HKA_2027.pdf (read and transcribed 3 Dec 2026).
// Rows marked "Tertakluk kepada perubahan" (subject to change) and every Islamic-calendar date carry expected: true and are shown as
// "expected". Replacement days (cuti ganti) are NOT in that table: they are worked out with the usual rule (see replacementDays) and are
// always shown as expected. Nothing here comes from memory; to add a year, transcribe that year's official table the same way.
export const HOLIDAY_SOURCE = { year: 2027, url: "https://www.kabinet.gov.my/storage/2026/08/HKA_2027.pdf", checked: "2026-12-03" };
export const ALL = "ALL";
const NOT = (...xs) => ({ not: xs });
// [date, English name, Malay name, states ("ALL", a list, or {not:[...]}), expected?, federal?]
const H27 = [
  ["2027-01-01", "New Year's Day", "Tahun Baharu", ["KUL", "LBN", "PJY", "MLK", "NSN", "PHG", "PRK", "PNG", "SBH", "SWK", "SGR"]],
  ["2027-01-06", "Isra' and Mi'raj", "Israk dan Mikraj", ["KDH", "NSN", "PLS", "TRG"], true],
  ["2027-01-14", "Birthday of the Yang di-Pertuan Besar of Negeri Sembilan", "Hari Keputeraan Yang di-Pertuan Besar Negeri Sembilan", ["NSN"]],
  ["2027-01-22", "Thaipusam", "Hari Thaipusam", ["KUL", "PJY", "JHR", "NSN", "PRK", "PNG", "SGR"]],
  ["2027-02-01", "Federal Territory Day", "Hari Wilayah Persekutuan", ["KUL", "LBN", "PJY"]],
  ["2027-02-06", "Chinese New Year", "Tahun Baharu Cina", ALL, false, true],
  ["2027-02-07", "Chinese New Year (second day)", "Tahun Baharu Cina (Hari Kedua)", ALL, false, true],
  ["2027-02-08", "First day of Ramadan", "Awal Ramadan", ["JHR", "KDH"], true],
  ["2027-02-20", "Independence Declaration Day", "Hari Pengisytiharan Tarikh Kemerdekaan", ["MLK"]],
  ["2027-02-24", "Nuzul Al-Quran", "Hari Nuzul Al-Quran", ["KUL", "LBN", "PJY", "KTN", "PHG", "PRK", "PLS", "PNG", "SGR", "TRG"], true],
  ["2027-03-04", "Anniversary of the Sultan of Terengganu's coronation", "Hari Ulang Tahun Pertabalan Sultan Terengganu", ["TRG"]],
  ["2027-03-10", "Hari Raya Aidilfitri", "Hari Raya Puasa", ALL, true, true],
  ["2027-03-11", "Hari Raya Aidilfitri (second day)", "Hari Raya Puasa (Hari Kedua)", ALL, true, true],
  ["2027-03-12", "Hari Raya Aidilfitri (third day)", "Hari Raya Puasa (Hari Ketiga)", ["MLK"], true],
  ["2027-03-23", "Birthday of the Sultan of Johor", "Hari Keputeraan Sultan Johor", ["JHR"]],
  ["2027-03-26", "Good Friday", "Good Friday", ["SBH", "SWK"]],
  ["2027-03-30", "Birthday of the Governor of Sabah", "Hari Jadi Yang di-Pertua Negeri Sabah", ["SBH"]],
  ["2027-04-26", "Birthday of the Sultan of Terengganu", "Hari Keputeraan Sultan Terengganu", ["TRG"]],
  ["2027-05-01", "Labour Day", "Hari Pekerja", ALL, false, true],
  ["2027-05-16", "Arafah Day", "Hari Arafah", ["KTN", "TRG"], true],
  ["2027-05-17", "Hari Raya Haji", "Hari Raya Qurban", ALL, true, true],
  ["2027-05-17", "Birthday of the Raja of Perlis", "Hari Ulang Tahun Keputeraan Raja Perlis", ["PLS"]],
  ["2027-05-18", "Hari Raya Haji (second day)", "Hari Raya Qurban (Hari Kedua)", ["KTN", "TRG", "KDH", "PLS"], true],
  ["2027-05-20", "Wesak Day", "Hari Wesak", ALL, false, true],
  ["2027-05-22", "Memorial day of the late Sultan Ahmad Shah", "Hari Hol Almarhum Sultan Ahmad Shah", ["PHG"]],
  ["2027-05-30", "Harvest Festival (Kaamatan)", "Pesta Kaamatan", ["LBN", "SBH"]],
  ["2027-05-31", "Harvest Festival (Kaamatan, second day)", "Pesta Kaamatan (Hari Kedua)", ["LBN", "SBH"]],
  ["2027-06-01", "Gawai Dayak", "Perayaan Hari Gawai Dayak", ["SWK"]],
  ["2027-06-02", "Gawai Dayak (second day)", "Perayaan Hari Gawai Dayak (Hari Kedua)", ["SWK"]],
  ["2027-06-06", "Awal Muharram (Islamic New Year)", "Awal Muharam (Maal Hijrah)", ALL, true, true],
  ["2027-06-07", "Birthday of the Yang di-Pertuan Agong", "Hari Keputeraan Seri Paduka Baginda Yang di-Pertuan Agong", ALL, false, true],
  ["2027-06-20", "Birthday of the Sultan of Kedah", "Hari Keputeraan Sultan Kedah", ["KDH"]],
  ["2027-07-07", "George Town World Heritage Day", "Hari Ulang Tahun Perisytiharan Tapak Warisan Dunia", ["PNG"]],
  ["2027-07-10", "Birthday of the Governor of Penang", "Hari Jadi Yang di-Pertua Negeri Pulau Pinang", ["PNG"]],
  ["2027-07-11", "Memorial day of the late Sultan Iskandar", "Hari Hol Almarhum Sultan Iskandar", ["JHR"]],
  ["2027-07-22", "Sarawak Independence Day", "Hari Kemerdekaan Sarawak", ["SWK"]],
  ["2027-07-30", "Birthday of the Sultan of Pahang", "Hari Keputeraan Sultan Pahang", ["PHG"]],
  ["2027-08-15", "Prophet Muhammad's Birthday", "Maulidur Rasul", ALL, true, true],
  ["2027-08-24", "Birthday of the Governor of Melaka", "Hari Jadi Yang di-Pertua Negeri Melaka", ["MLK"]],
  ["2027-08-31", "National Day", "Hari Kebangsaan", ALL, false, true],
  ["2027-09-16", "Malaysia Day", "Hari Malaysia", ALL, false, true],
  ["2027-09-29", "Birthday of the Sultan of Kelantan", "Hari Keputeraan Sultan Kelantan", ["KTN"]],
  ["2027-09-30", "Birthday of the Sultan of Kelantan (second day)", "Hari Keputeraan Sultan Kelantan (Hari Kedua)", ["KTN"]],
  ["2027-10-09", "Birthday of the Governor of Sarawak", "Hari Jadi Yang di-Pertua Negeri Sarawak", ["SWK"]],
  ["2027-10-28", "Deepavali", "Hari Deepavali", NOT("SWK"), true, true],
  ["2027-11-05", "Birthday of the Sultan of Perak", "Hari Keputeraan Sultan Perak", ["PRK"]],
  ["2027-12-11", "Birthday of the Sultan of Selangor", "Hari Keputeraan Sultan Selangor", ["SGR"]],
  ["2027-12-24", "Christmas Eve", "Christmas Eve", ["SBH"]],
  ["2027-12-25", "Christmas Day", "Hari Krismas", ALL, false, true],
  ["2027-12-26", "Isra' and Mi'raj", "Israk dan Mikraj", ["KDH", "NSN", "PLS", "TRG"], true],
];
export const STATES = ["JHR", "KDH", "KTN", "KUL", "LBN", "MLK", "NSN", "PHG", "PJY", "PLS", "PNG", "PRK", "SBH", "SGR", "SWK", "TRG"];
// Weekly rest days. Kedah, Kelantan and Terengganu rest on Friday and Saturday; Johor returned to Saturday and Sunday on 1 Jan 2025.
export const FRI_SAT = ["KDH", "KTN", "TRG"];
export const weekendOf = (state) => (FRI_SAT.includes(state) ? [5, 6] : [6, 0]);
export const COVERED = { from: "2027-01-01", to: "2027-12-31" };

const applies = (states, s) => states === ALL || (Array.isArray(states) ? states.includes(s) : !states.not.includes(s));
// Holidays observed in one state (or, with no state, the ones observed everywhere).
export function holidaysFor(state) {
  return H27.filter(([, , , st]) => (state ? applies(st, state) : st === ALL))
    .map(([date, en, ms, , expected = false, federal = false]) => ({ date, en, ms, expected, federal }));
}
const D = (s) => new Date(s + "T00:00:00Z");
export const iso = (d) => d.toISOString().slice(0, 10);
export const addDays = (s, n) => { const d = D(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
export const dow = (s) => D(s).getUTCDay();

// Replacement days: a holiday on the first weekly rest day (Sunday; Friday in Kedah, Kelantan and Terengganu) moves to the next
// working day that is not already a holiday. Worked out by rule, so always "expected": the authorities announce the real ones.
export function replacementDays(state) {
  const hs = holidaysFor(state);
  const taken = new Set(hs.map((h) => h.date));
  const rest = weekendOf(state);
  const first = FRI_SAT.includes(state) ? 5 : 0;
  const out = [];
  for (const h of hs) {
    if (dow(h.date) !== first) continue;
    let d = addDays(h.date, 1);
    while (rest.includes(dow(d)) || taken.has(d)) d = addDays(d, 1);
    taken.add(d);
    out.push({ date: d, en: `Replacement holiday for ${h.en}`, ms: `Cuti ganti ${h.ms}`, expected: true, replacement: true, for: h.date });
  }
  return out;
}

// Long weekends for a state between two dates: every run of 3+ days off (rest days, holidays, replacement days) that contains at least
// one holiday, plus "bridge" ideas where 1 or 2 days of leave join days off into a break of 4+ days. Sorted by start date.
export function longWeekends(state, from = COVERED.from, to = COVERED.to, { maxLeave = 2 } = {}) {
  if (!STATES.includes(state)) return [];
  const lo = from < COVERED.from ? COVERED.from : from, hi = to > COVERED.to ? COVERED.to : to;
  if (lo > hi) return [];
  const all = [...holidaysFor(state), ...replacementDays(state)];
  const byDate = new Map();
  for (const h of all) { if (!byDate.has(h.date)) byDate.set(h.date, []); byDate.get(h.date).push(h); }
  const rest = weekendOf(state);
  const off = (d) => rest.includes(dow(d)) || byDate.has(d);
  // days off as runs, looking a little past the window so a run that crosses its edge is whole
  const runs = [];
  for (let d = addDays(lo, -7); d <= addDays(hi, 7); d = addDays(d, 1)) {
    if (!off(d)) continue;
    const last = runs[runs.length - 1];
    if (last && addDays(last.end, 1) === d) last.end = d; else runs.push({ start: d, end: d });
  }
  const len = (a, b) => Math.round((D(b) - D(a)) / 86400000) + 1;
  const hol = (a, b) => { const r = []; for (let d = a; d <= b; d = addDays(d, 1)) for (const h of byDate.get(d) || []) r.push(h); return r; };
  const out = [];
  for (const r of runs) {
    const hs = hol(r.start, r.end);
    if (hs.length && len(r.start, r.end) >= 3) out.push({ start: r.start, end: r.end, days: len(r.start, r.end), leave: [], holidays: hs, expected: hs.some((h) => h.expected) });
  }
  // bridges: join neighbouring runs across a gap of up to maxLeave working days, when at least one side has a holiday
  for (let i = 0; i + 1 < runs.length; i++) {
    const a = runs[i], b = runs[i + 1];
    const gap = len(a.end, b.start) - 2;
    if (gap < 1 || gap > maxLeave) continue;
    const hs = hol(a.start, b.end);
    const days = len(a.start, b.end);
    if (!hs.length || days < 4) continue;
    const leave = []; for (let d = addDays(a.end, 1); d < b.start; d = addDays(d, 1)) leave.push(d);
    out.push({ start: a.start, end: b.end, days, leave, holidays: hs, expected: hs.some((h) => h.expected) });
  }
  return out.filter((w) => w.end >= lo && w.start <= hi).sort((x, y) => (x.start < y.start ? -1 : x.start > y.start ? 1 : x.leave.length - y.leave.length));
}
