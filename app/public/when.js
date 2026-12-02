// Reads a travel date out of free text (English, Bahasa Melayu, Chinese), relative to today in Malaysia (MYT). PURE: no DOM, no network.
// Used by the Worker so "I am going to Penang next Friday" can be matched with a weather forecast. Deliberately conservative: it returns null
// rather than guess, because a wrong date would show the wrong forecast. Weeks start on Monday.
// Returns { start: "YYYY-MM-DD", end: "YYYY-MM-DD" | null } or null.

const DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const ms = (s) => Date.parse(s + "T00:00:00Z");
export const addDaysISO = (s, n) => iso(ms(s) + n * DAY);
export const todayMYT = (now = Date.now()) => iso(now + 8 * 3600e3);
const dow = (s) => new Date(ms(s)).getUTCDay(); // 0 = Sunday .. 6 = Saturday
export const validISO = (s) => typeof s === "string" && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z")) && iso(ms(s)) === s;

const WEEKDAYS = {
  0: ["sunday", "sun", "ahad", "星期日", "星期天", "周日", "週日", "礼拜天"],
  1: ["monday", "mon", "isnin", "星期一", "周一", "週一", "礼拜一"],
  2: ["tuesday", "tue", "tues", "selasa", "星期二", "周二", "週二", "礼拜二"],
  3: ["wednesday", "wed", "rabu", "星期三", "周三", "週三", "礼拜三"],
  4: ["thursday", "thu", "thur", "thurs", "khamis", "星期四", "周四", "週四", "礼拜四"],
  5: ["friday", "fri", "jumaat", "星期五", "周五", "週五", "礼拜五"],
  6: ["saturday", "sat", "sabtu", "星期六", "周六", "週六", "礼拜六"],
};
const MONTHS = {
  1: ["january", "jan", "januari", "一月", "1月"], 2: ["february", "feb", "februari", "二月", "2月"], 3: ["march", "mar", "mac", "三月", "3月"],
  4: ["april", "apr", "四月", "4月"], 5: ["may", "mei", "五月", "5月"], 6: ["june", "jun", "六月", "6月"], 7: ["july", "jul", "julai", "七月", "7月"],
  8: ["august", "aug", "ogos", "八月", "8月"], 9: ["september", "sep", "sept", "九月", "9月"], 10: ["october", "oct", "oktober", "十月", "10月"],
  11: ["november", "nov", "十一月", "11月"], 12: ["december", "dec", "disember", "十二月", "12月"],
};
const has = (text, words) => words.some((w) => (/^[a-z]+$/.test(w) ? new RegExp("(^|[^a-z])" + w + "([^a-z]|$)").test(text) : text.includes(w)));
const nextDow = (today, target, strictlyAfter = false) => { let n = (target - dow(today) + 7) % 7; if (strictlyAfter && n === 0) n = 7; return addDaysISO(today, n); };
const mondayOf = (s) => addDaysISO(s, -((dow(s) + 6) % 7));

export function parseWhen(input, today = todayMYT()) {
  if (typeof input !== "string" || !validISO(today)) return null;
  const text = input.toLowerCase().slice(0, 600);

  // an explicit date wins: 2026-12-25
  let m = /(^|[^0-9])(20[0-9]{2})-([0-9]{2})-([0-9]{2})([^0-9]|$)/.exec(text);
  if (m && validISO(m[2] + "-" + m[3] + "-" + m[4])) return fix(m[2] + "-" + m[3] + "-" + m[4], null, today);
  // 25/12 or 25-12 (day first, as in Malaysia), optional year
  m = /(^|[^0-9])([0-9]{1,2})[/]([0-9]{1,2})([/]([0-9]{2,4}))?([^0-9]|$)/.exec(text);
  if (m && !/^ *(day|days|hari|天|hour|hours|hr|jam|km|kg|cup|of|portion|bowl)/.test(text.slice(m.index + m[0].length - (m[6] ? m[6].length : 0)))) { const d = +m[2], mo = +m[3]; if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12) { const r = fromDayMonth(d, mo, m[5], today); if (r) return r; } }
  // "5 dec", "5th december", "dec 5", "12月5日"
  for (const [num, names] of Object.entries(MONTHS)) {
    for (const n of names) {
      const a = /^[a-z]+$/.test(n)
        ? new RegExp("(^|[^a-z0-9])([0-9]{1,2})(st|nd|rd|th)? *(of )?" + n + "([^a-z]|$)").exec(text) || new RegExp("(^|[^a-z])" + n + " *([0-9]{1,2})(st|nd|rd|th)?([^0-9]|$)").exec(text)
        : null;
      if (a) { const d = +(a[2]); if (d >= 1 && d <= 31) { const r = fromDayMonth(d, +num, null, today); if (r) return r; } }
    }
    const z = new RegExp("(^|[^0-9])" + (+num) + "月 *([0-9]{1,2}) *[日号號]").exec(text);
    if (z) { const r = fromDayMonth(+z[2], +num, null, today); if (r) return r; }
  }

  // relative words
  if (has(text, ["day after tomorrow", "lusa", "后天", "後天"])) return fix(addDaysISO(today, 2), null, today);
  if (has(text, ["tomorrow", "tmrw", "esok", "besok", "明天", "明日"])) return fix(addDaysISO(today, 1), null, today);
  if (has(text, ["today", "tonight", "hari ini", "malam ini", "今天", "今晚", "今日"])) return fix(today, null, today);
  m = /in ([0-9]{1,2}) days?/.exec(text) || /([0-9]{1,2}) hari lagi/.exec(text) || /([0-9]{1,2}) *天后/.exec(text);
  if (m && +m[1] >= 1 && +m[1] <= 30) return fix(addDaysISO(today, +m[1]), null, today);

  const nextW = has(text, ["next", "depan", "下个", "下個", "下周", "下週", "下星期", "下礼拜"]); // "next ..." / "... depan" / 下周
  // weekend
  if (has(text, ["weekend", "hujung minggu", "周末", "週末", "週末"])) {
    const sat = dow(today) === 6 ? today : dow(today) === 0 ? addDaysISO(today, -1) : nextDow(today, 6);
    const base = nextW ? addDaysISO(mondayOf(today), 12) : sat; // Saturday of next week = Monday of this week + 12
    const start = dow(today) === 0 && !nextW ? today : base;
    return fix(start, addDaysISO(start, dow(start) === 0 ? 0 : 1), today);
  }
  // a named weekday: "friday", "this friday", "next friday", "jumaat depan", "下周五"
  for (const [num, names] of Object.entries(WEEKDAYS)) {
    if (has(text, names)) {
      const target = +num;
      const start = nextW ? addDaysISO(mondayOf(today), 7 + ((target + 6) % 7)) : nextDow(today, target);
      return fix(start, null, today);
    }
  }
  // "next week" / "minggu depan" / 下周
  if (has(text, ["next week", "minggu depan", "下周", "下週", "下星期", "下礼拜"])) { const mon = addDaysISO(mondayOf(today), 7); return fix(mon, addDaysISO(mon, 6), today); }
  if (has(text, ["this week", "minggu ini", "这周", "這週", "本周", "这个星期"])) return fix(today, addDaysISO(mondayOf(today), 6), today);
  return null;
}

function fromDayMonth(d, mo, yearText, today) {
  const ty = +today.slice(0, 4);
  let y = yearText ? +yearText : ty; if (y < 100) y += 2000;
  let s = String(y).padStart(4, "0") + "-" + String(mo).padStart(2, "0") + "-" + String(d).padStart(2, "0");
  if (!validISO(s)) return null;
  if (!yearText && s < today) { s = String(y + 1) + s.slice(4); if (!validISO(s)) return null; } // "5 Jan" said in December means next January
  return fix(s, null, today);
}
function fix(start, end, today) { return validISO(start) && start >= today ? { start, end: end && end > start ? end : null } : null; }
