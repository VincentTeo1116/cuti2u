// Malaysian public holidays and long weekends. PURE (no DOM), shared by the page and the tests.
// SOURCES: "Jadual Hari Kelepasan Am Persekutuan dan Negeri" 2026 and 2027, Bahagian Kabinet, Perlembagaan dan Perhubungan Antara
// Kerajaan, Jabatan Perdana Menteri (HOLIDAY_SOURCES; read and transcribed 3 Dec 2026). School holidays: Kalendar Akademik 2026 and 2027,
// Kementerian Pendidikan Malaysia, as published on the same page (SCHOOL_SOURCES).
// Rows marked "Tertakluk kepada perubahan" (subject to change) and every Islamic-calendar date carry expected: true and are shown as
// "expected". Replacement days (cuti ganti) are NOT in that table: they are worked out with the usual rule (see replacementDays) and are
// always shown as expected. Nothing here comes from memory; to add a year, transcribe that year's official table the same way.
export const HOLIDAY_SOURCES = [
  { year: 2026, url: "https://www.kabinet.gov.my/storage/2025/08/HKA-2026.pdf", checked: "2026-12-03" },
  { year: 2027, url: "https://www.kabinet.gov.my/storage/2026/08/HKA_2027.pdf", checked: "2026-12-03" },
];
export const HOLIDAY_SOURCE = HOLIDAY_SOURCES[1]; // the newest list
export const SCHOOL_SOURCES = [
  { year: 2026, url: "https://www.kabinet.gov.my/storage/2025/10/SS-KPM-Bil.-3-2025-Kalendar-Akademik-2026-1.pdf", checked: "2026-12-03" },
  { year: 2027, url: "https://www.kabinet.gov.my/storage/2026/12/Kalendar-Akademik-Tahun-2027.pdf", checked: "2026-12-03" },
];
export const ALL = "ALL";
const NOT = (...xs) => ({ not: xs });
// [date, English name, Malay name, states ("ALL", a list, or {not:[...]}), expected?, federal?]
const H26 = [
  ["2026-01-01", "New Year's Day", "Tahun Baharu", ["KUL", "LBN", "PJY", "MLK", "NSN", "PHG", "PRK", "PNG", "SBH", "SWK", "SGR"]],
  ["2026-01-14", "Birthday of the Yang di-Pertuan Besar of Negeri Sembilan", "Hari Keputeraan Yang di-Pertuan Besar Negeri Sembilan", ["NSN"]],
  ["2026-01-17", "Isra' and Mi'raj", "Israk dan Mikraj", ["KDH", "NSN", "PLS", "TRG"], true],
  ["2026-02-01", "Federal Territory Day", "Hari Wilayah Persekutuan", ["KUL", "LBN", "PJY"]],
  ["2026-02-01", "Thaipusam", "Hari Thaipusam", ["KUL", "PJY", "JHR", "NSN", "PRK", "PNG", "SGR"]],
  ["2026-02-17", "Chinese New Year", "Tahun Baharu Cina", ALL, false, true],
  ["2026-02-18", "Chinese New Year (second day)", "Tahun Baharu Cina (Hari Kedua)", ALL, false, true],
  ["2026-02-19", "First day of Ramadan", "Awal Ramadan", ["JHR", "KDH"], true],
  ["2026-02-20", "Independence Declaration Day", "Hari Pengisytiharan Tarikh Kemerdekaan", ["MLK"]],
  ["2026-03-04", "Anniversary of the Sultan of Terengganu's coronation", "Hari Ulang Tahun Pertabalan Sultan Terengganu", ["TRG"]],
  ["2026-03-07", "Nuzul Al-Quran", "Hari Nuzul Al-Quran", ["KUL", "LBN", "PJY", "KTN", "PHG", "PRK", "PLS", "PNG", "SGR", "TRG"], true],
  ["2026-03-21", "Hari Raya Aidilfitri", "Hari Raya Puasa", ALL, true, true],
  ["2026-03-22", "Hari Raya Aidilfitri (second day)", "Hari Raya Puasa (Hari Kedua)", ALL, true, true],
  ["2026-03-23", "Birthday of the Sultan of Johor", "Hari Keputeraan Sultan Johor", ["JHR"]],
  ["2026-03-23", "Hari Raya Aidilfitri (third day)", "Hari Raya Puasa (Hari Ketiga)", ["MLK"], true],
  ["2026-03-30", "Birthday of the Governor of Sabah", "Hari Jadi Yang di-Pertua Negeri Sabah", ["SBH"]],
  ["2026-04-03", "Good Friday", "Good Friday", ["SBH", "SWK"]],
  ["2026-04-26", "Birthday of the Sultan of Terengganu", "Hari Keputeraan Sultan Terengganu", ["TRG"]],
  ["2026-05-01", "Labour Day", "Hari Pekerja", ALL, false, true],
  ["2026-05-17", "Birthday of the Raja of Perlis", "Hari Ulang Tahun Keputeraan Raja Perlis", ["PLS"]],
  ["2026-05-22", "Memorial day of the late Sultan Ahmad Shah", "Hari Hol Almarhum Sultan Ahmad Shah", ["PHG"]],
  ["2026-05-26", "Arafah Day", "Hari Arafah", ["KTN", "TRG"], true],
  ["2026-05-27", "Hari Raya Haji", "Hari Raya Qurban", ALL, true, true],
  ["2026-05-28", "Hari Raya Haji (second day)", "Hari Raya Qurban (Hari Kedua)", ["KDH", "KTN", "PLS", "TRG"], true],
  ["2026-05-30", "Harvest Festival (Kaamatan)", "Pesta Kaamatan", ["LBN", "SBH"]],
  ["2026-05-31", "Harvest Festival (Kaamatan, second day)", "Pesta Kaamatan (Hari Kedua)", ["LBN", "SBH"]],
  ["2026-05-31", "Wesak Day", "Hari Wesak", ALL, false, true],
  ["2026-06-01", "Birthday of the Yang di-Pertuan Agong", "Hari Keputeraan Seri Paduka Baginda Yang di-Pertuan Agong", ALL, false, true],
  ["2026-06-01", "Gawai Dayak", "Perayaan Hari Gawai Dayak", ["SWK"]],
  ["2026-06-02", "Gawai Dayak (second day)", "Perayaan Hari Gawai Dayak (Hari Kedua)", ["SWK"]],
  ["2026-06-17", "Awal Muharram (Islamic New Year)", "Awal Muharam (Maal Hijrah)", ALL, true, true],
  ["2026-06-21", "Birthday of the Sultan of Kedah", "Hari Keputeraan Sultan Kedah", ["KDH"]],
  ["2026-07-07", "George Town World Heritage Day", "Hari Ulang Tahun Perisytiharan Tapak Warisan Dunia", ["PNG"]],
  ["2026-07-11", "Birthday of the Governor of Penang", "Hari Jadi Yang di-Pertua Negeri Pulau Pinang", ["PNG"]],
  ["2026-07-21", "Memorial day of the late Sultan Iskandar", "Hari Hol Almarhum Sultan Iskandar", ["JHR"]],
  ["2026-07-22", "Sarawak Independence Day", "Hari Kemerdekaan Sarawak", ["SWK"]],
  ["2026-07-31", "Birthday of the Sultan of Pahang", "Hari Keputeraan Sultan Pahang", ["PHG"]],
  ["2026-08-24", "Birthday of the Governor of Melaka", "Hari Jadi Yang di-Pertua Negeri Melaka", ["MLK"]],
  ["2026-08-25", "Prophet Muhammad's Birthday", "Maulidur Rasul", ALL, true, true],
  ["2026-08-31", "National Day", "Hari Kebangsaan", ALL, false, true],
  ["2026-09-16", "Malaysia Day", "Hari Malaysia", ALL, false, true],
  ["2026-09-29", "Birthday of the Sultan of Kelantan", "Hari Keputeraan Sultan Kelantan", ["KTN"]],
  ["2026-09-30", "Birthday of the Sultan of Kelantan (second day)", "Hari Keputeraan Sultan Kelantan (Hari Kedua)", ["KTN"]],
  ["2026-10-10", "Birthday of the Governor of Sarawak", "Hari Jadi Yang di-Pertua Negeri Sarawak", ["SWK"]],
  ["2026-11-06", "Birthday of the Sultan of Perak", "Hari Keputeraan Sultan Perak", ["PRK"]],
  ["2026-11-08", "Deepavali", "Hari Deepavali", NOT("SWK"), true, true],
  ["2026-12-11", "Birthday of the Sultan of Selangor", "Hari Keputeraan Sultan Selangor", ["SGR"]],
  ["2026-12-24", "Christmas Eve", "Christmas Eve", ["SBH"]],
  ["2026-12-25", "Christmas Day", "Hari Krismas", ALL, false, true],
];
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
// Chinese names (a translation of the official Malay names, as used in Malaysian Chinese media). Unknown names fall back to English.
const ZH = {
  "New Year's Day": "元旦", "Chinese New Year": "农历新年", "Chinese New Year (second day)": "农历新年（第二天）", "Thaipusam": "大宝森节",
  "Federal Territory Day": "联邦直辖区日", "First day of Ramadan": "斋戒月首日", "Isra' and Mi'raj": "先知登霄节", "Nuzul Al-Quran": "可兰经降世日",
  "Hari Raya Aidilfitri": "开斋节", "Hari Raya Aidilfitri (second day)": "开斋节（第二天）", "Hari Raya Aidilfitri (third day)": "开斋节（第三天）",
  "Labour Day": "劳动节", "Arafah Day": "阿拉法日", "Hari Raya Haji": "哈芝节", "Hari Raya Haji (second day)": "哈芝节（第二天）", "Wesak Day": "卫塞节",
  "Birthday of the Yang di-Pertuan Agong": "最高元首诞辰", "Awal Muharram (Islamic New Year)": "伊斯兰新年", "Prophet Muhammad's Birthday": "先知穆罕默德诞辰",
  "National Day": "国庆日", "Malaysia Day": "马来西亚日", "Deepavali": "屠妖节", "Christmas Eve": "平安夜", "Christmas Day": "圣诞节", "Good Friday": "耶稣受难日",
  "Harvest Festival (Kaamatan)": "丰收节", "Harvest Festival (Kaamatan, second day)": "丰收节（第二天）", "Gawai Dayak": "达雅丰收节", "Gawai Dayak (second day)": "达雅丰收节（第二天）",
  "Independence Declaration Day": "马六甲宣布独立纪念日", "George Town World Heritage Day": "乔治市世界文化遗产日", "Sarawak Independence Day": "砂拉越独立日",
  "Memorial day of the late Sultan Iskandar": "已故苏丹依斯干达忌辰", "Memorial day of the late Sultan Ahmad Shah": "已故苏丹阿末沙忌辰",
  "Anniversary of the Sultan of Terengganu's coronation": "登嘉楼苏丹登基纪念日",
};
const ZH_STATE = { Johor: "柔佛", Kedah: "吉打", Kelantan: "吉兰丹", Pahang: "彭亨", Perak: "霹雳", Selangor: "雪兰莪", Terengganu: "登嘉楼", Perlis: "玻璃市", Melaka: "马六甲", Penang: "槟城", Sabah: "沙巴", Sarawak: "砂拉越", "Negeri Sembilan": "森美兰" };
function zhName(en) {
  if (ZH[en]) return ZH[en];
  let m;
  if ((m = /^Replacement holiday for (.+)$/.exec(en))) return "补假（" + zhName(m[1]) + "）";
  if ((m = /^Birthday of the (?:Sultan|Raja|Yang di-Pertuan Besar) of (.+?)( \(second day\))?$/.exec(en)) && ZH_STATE[m[1]]) return ZH_STATE[m[1]] + "统治者诞辰" + (m[2] ? "（第二天）" : "");
  if ((m = /^Birthday of the Governor of (.+)$/.exec(en)) && ZH_STATE[m[1]]) return ZH_STATE[m[1]] + "州元首诞辰";
  return en;
}
// The name to show: Malay (the official name) in Malay, Chinese in Chinese, English otherwise.
export function holidayName(h, lang) { return lang === "ms" ? h.ms : lang === "zh" ? zhName(h.en) : h.en; }

export const STATES = ["JHR", "KDH", "KTN", "KUL", "LBN", "MLK", "NSN", "PHG", "PJY", "PLS", "PNG", "PRK", "SBH", "SGR", "SWK", "TRG"];
// Weekly rest days. Kedah, Kelantan and Terengganu rest on Friday and Saturday; Johor returned to Saturday and Sunday on 1 Jan 2025.
export const FRI_SAT = ["KDH", "KTN", "TRG"];
export const weekendOf = (state) => (FRI_SAT.includes(state) ? [5, 6] : [6, 0]);
export const COVERED = { from: "2026-01-01", to: "2027-12-31" };
const H = [...H26, ...H27];

const applies = (states, s) => states === ALL || (Array.isArray(states) ? states.includes(s) : !states.not.includes(s));
// Holidays observed in one state (or, with no state, the ones observed everywhere).
export function holidaysFor(state) {
  return H.filter(([, , , st]) => (state ? applies(st, state) : st === ALL))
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

// ---------------------------------------------------------------- school holidays (Kementerian Pendidikan Malaysia)
// Group A: schools in Kedah, Kelantan and Terengganu; group B: every other state. Term breaks, plus the extra festive days the ministry
// gives (some only in certain states). Days already public holidays are not repeated here. Busy travel season: shown as a hint only.
const GA = ["KDH", "KTN", "TRG"], GB = STATES.filter((s) => !GA.includes(s));
const T1 = ["Term 1 school break", "Cuti Penggal 1"], MID = ["Mid-year school holidays", "Cuti Pertengahan Tahun"];
const T2 = ["Term 2 school break", "Cuti Penggal 2"], END = ["Year-end school holidays", "Cuti Akhir Persekolahan"];
const XF = (en, ms) => ["Extra school holiday (" + en + ")", "Cuti tambahan sekolah (" + ms + ")"];
const CNY = XF("Chinese New Year", "Tahun Baharu Cina"), RAYA = XF("Hari Raya Aidilfitri", "Hari Raya Puasa"), HAJI = XF("Hari Raya Haji", "Hari Raya Korban");
const WESAK = XF("Wesak Day", "Hari Wesak"), DEEP = XF("Deepavali", "Hari Deepavali");
// [start, end, [English, Malay], states]
const SCHOOL = [
  // 2026 (Kalendar Akademik 2026, Lampiran A, B and C)
  ["2026-02-15", "2026-02-16", CNY, GA], ["2026-02-19", "2026-02-19", CNY, GA], ["2026-02-16", "2026-02-16", CNY, GB], ["2026-02-19", "2026-02-20", CNY, GB],
  ["2026-03-19", "2026-03-19", RAYA, GA], ["2026-03-19", "2026-03-20", RAYA, GB],
  ["2026-03-20", "2026-03-28", T1, GA], ["2026-03-21", "2026-03-29", T1, GB],
  ["2026-05-22", "2026-06-06", MID, GA], ["2026-05-23", "2026-06-07", MID, GB],
  ["2026-08-28", "2026-09-05", T2, GA], ["2026-08-29", "2026-09-06", T2, GB],
  ["2026-11-09", "2026-11-09", DEEP, GA], ["2026-11-10", "2026-11-10", DEEP, GB.filter((s) => s !== "SWK")], ["2026-11-09", "2026-11-09", DEEP, ["SWK"]],
  ["2026-12-04", "2026-12-31", END, GA], ["2026-12-05", "2026-12-31", END, GB],
  // 2027 (Kalendar Akademik Tahun 2027, Lampiran A, B and C)
  ["2027-02-08", "2027-02-08", CNY, ["KTN", "TRG"]], ["2027-02-09", "2027-02-11", CNY, GA], ["2027-02-05", "2027-02-05", CNY, GB], ["2027-02-09", "2027-02-12", CNY, GB],
  ["2027-03-05", "2027-03-13", T1, GA], ["2027-03-06", "2027-03-14", T1, GB], ["2027-03-14", "2027-03-14", RAYA, GA],
  ["2027-05-16", "2027-05-16", HAJI, GA], ["2027-05-18", "2027-05-18", HAJI, ["KDH"]], ["2027-05-19", "2027-05-19", HAJI, GA], ["2027-05-18", "2027-05-19", HAJI, GB],
  ["2027-05-21", "2027-05-21", WESAK, GB],
  ["2027-05-21", "2027-06-05", MID, GA], ["2027-05-22", "2027-06-06", MID, GB],
  ["2027-08-27", "2027-09-04", T2, GA], ["2027-08-28", "2027-09-05", T2, GB],
  ["2027-10-27", "2027-10-27", DEEP, GA], ["2027-10-27", "2027-10-27", DEEP, GB.filter((s) => s !== "SWK")], ["2027-10-29", "2027-10-29", DEEP, GB.filter((s) => s !== "SWK")], ["2027-10-28", "2027-10-28", DEEP, ["SWK"]],
  ["2027-12-03", "2027-12-31", END, GA], ["2027-12-04", "2027-12-31", END, GB],
];
// School-holiday periods of one state, sorted: [{ start, end, en, ms }]
export function schoolHolidaysFor(state) {
  return SCHOOL.filter(([, , , st]) => st.includes(state)).map(([start, end, [en, ms]]) => ({ start, end, en, ms }))
    .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
}
// Is a date inside a school holiday in that state? Returns the period or null.
export function schoolHolidayOn(state, date) { return schoolHolidaysFor(state).find((p) => p.start <= date && date <= p.end) || null; }

// Everything that is special on one day for a set of states (calendar dots, plan days): public holidays (incl. expected replacement
// days) and school holidays, each with the states it applies to.
export function dayInfo(date, states) {
  const hol = new Map(), sch = new Map();
  for (const s of states.filter((x) => STATES.includes(x))) {
    for (const h of [...holidaysFor(s), ...replacementDays(s)]) if (h.date === date) { const k = h.en; if (!hol.has(k)) hol.set(k, { ...h, states: [] }); hol.get(k).states.push(s); }
    const p = schoolHolidayOn(s, date); if (p) { const k = p.en; if (!sch.has(k)) sch.set(k, { ...p, states: [] }); sch.get(k).states.push(s); }
  }
  return { holidays: [...hol.values()], school: [...sch.values()] };
}
