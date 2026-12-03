import { findLexicon, usesWord, CHECKED_CATS } from "./lexicon.js";
// Speak-For-Me meaning checks (R39). Shared by the Worker and the browser (no DOM, no network), the same way plan.js is shared.
// The model returns a structured intent plus the Malay sentence. This code then checks, with plain rules and no further AI call:
//   C1 source -> intent : every number, price, time, negation, qualifier, direction, takeaway and capitalised name the tourist typed is in the intent;
//   C2 intent -> Malay  : every part of the intent is really in the Malay (spans, quantities with multiplicity, qualifier counts, price, directions).
// Result: ok | review (nothing failed but some part cannot be checked by rules) | mismatch (something was lost or changed).
// The lexicons cover common cases only; anything they cannot read becomes "review", never "ok". The user's confirmation is the final gate.

export const LEVELS = ["less", "none", "more", "half", "normal"];
export const DIRS = ["left", "right", "straight", "uturn", "stop", "reverse"];

// ---------- number words -> digits (English, Malay, Chinese) ----------
const EN_UNIT = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const EN_TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const MS_UNIT = { satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, lapan: 8, delapan: 8, sembilan: 9 };
const ZH_D = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const W = (o) => Object.keys(o).join("|");
const CLASSIFIER = "cawan|gelas|bungkus|pinggan|mangkuk|botol|biji|keping|ekor|tin|kotak|pek|set|helai|pasang|orang|kilo|plate";

function parseZh(m) {
  let total = 0, cur = 0;
  for (const ch of m) {
    if (ZH_D[ch] !== undefined) cur = ZH_D[ch];
    else if (ch === "十") { total += (cur || 1) * 10; cur = 0; }
    else if (ch === "百") { total += (cur || 1) * 100; cur = 0; }
  }
  return total + cur;
}
// "一" inside common words is not a number (一起 together, 一点 a bit ...); 十分 is "very" unless it is 十分钟 (ten minutes)
const ZH_SKIP_AFTER = /^[起样下点些直定般边会路共切]/;
function zhIsWord(m, str, off) {
  const next = str.slice(off + m.length, off + m.length + 1), prev = str.slice(Math.max(0, off - 1), off);
  if (m === "一" && (ZH_SKIP_AFTER.test(next) || /[统唯第万]/.test(prev))) return true;
  if (m === "十" && next === "分" && str.slice(off + 2, off + 3) !== "钟") return true;
  return false;
}

export function toDigits(text) {
  let s = " " + String(text) + " ";
  s = s.replace(/[零一二两三四五六七八九十百]+/g, (m, off, str) => (zhIsWord(m, str, off) ? m : " " + parseZh(m) + " "));
  s = s.replace(new RegExp(`\\b(${W(EN_TENS)})[ -](${W(EN_UNIT)})\\b`, "gi"), (m, a, b) => " " + (EN_TENS[a.toLowerCase()] + EN_UNIT[b.toLowerCase()]) + " ");
  s = s.replace(/\ba dozen\b/gi, " 12 ");
  s = s.replace(new RegExp(`\\b(${W(EN_TENS)}|${W(EN_UNIT)})\\b`, "gi"), (m) => " " + (EN_TENS[m.toLowerCase()] ?? EN_UNIT[m.toLowerCase()]) + " ");
  s = s.replace(new RegExp(`\\b(${W(MS_UNIT)}) puluh(?: (${W(MS_UNIT)}))?\\b`, "gi"), (m, a, b) => " " + (MS_UNIT[a.toLowerCase()] * 10 + (b ? MS_UNIT[b.toLowerCase()] : 0)) + " ");
  s = s.replace(new RegExp(`\\b(${W(MS_UNIT)}) belas\\b`, "gi"), (m, a) => " " + (10 + MS_UNIT[a.toLowerCase()]) + " ");
  s = s.replace(/\bsepuluh\b/gi, " 10 ").replace(/\bsebelas\b/gi, " 11 ").replace(/\bseratus\b/gi, " 100 ");
  s = s.replace(new RegExp(`\\b(${W(MS_UNIT)})\\b`, "gi"), (m) => " " + MS_UNIT[m.toLowerCase()] + " ");
  s = s.replace(new RegExp(`\\bse(${CLASSIFIER})\\b`, "gi"), (m, c) => " 1 " + c + " ");
  s = s.replace(/(\d),(\d{3})\b/g, "$1$2");
  return s.replace(/\s+/g, " ");
}
const numbersIn = (s) => [...String(s).matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));

// ---------- money, time, takeaway, negation, qualifiers, directions, names ----------
const MONEY = /(?:\brm|\bmyr|\$|\busd\b)\s?(\d+(?:\.\d{1,2})?)|(\d+(?:\.\d{1,2})?)\s?(?:ringgit\b|rm\b|块|令吉|元|dollars?\b|bucks?\b)|(\d+)\s?sen\b/gi;
export function moneyIn(s) {
  return [...String(s).matchAll(MONEY)].map((m) => (m[3] ? Number(m[3]) / 100 : Number(m[1] ?? m[2])));
}
const TIME = /\b\d{1,2}[:.]\d{2}\b|\b\d{1,2}\s?(?:am|pm|a\.m\.|p\.m\.)|\bpukul\s?\d|\d\s?点|\b(?:noon|midnight|tengah hari|tengah malam|o'clock)\b/i;
const DAY = /\b(?:today|tonight|tomorrow|yesterday|monday|tuesday|wednesday|thursday|friday|saturday|sunday|weekend|hari ini|malam ini|esok|besok|semalam|lusa|isnin|selasa|rabu|khamis|jumaat|sabtu|ahad)\b|今天|今晚|明天|后天|昨天|星期|礼拜|周[一二三四五六日天]/i;
const TAKEAWAY = /\btake ?away\b|\btake ?out\b|\bto go\b|\b(?:bungkus|tapau|ta pau|bawa balik)\b|打包|外带|带走/i;
const DINE_IN = /\b(?:dine[- ]?in|eat here|have it here)\b|\bmakan (?:di )?sini\b|堂食|这里吃|在这吃/i;
const TAKEAWAY_MS = /\b(?:bungkus|tapau|ta pau|bawa balik)\b|\btake ?away\b/i;
const DINE_IN_MS = /\bmakan (?:di )?sini\b/i;

// Phrases that contain a negation word but are not a negative request ("no problem", 不好意思 = excuse me)
// also question tags: "boleh tak?" / "or not?" / A-not-A questions (可不可以, 有没有) ask, they do not refuse
const NOT_NEG = /\bno (?:problem|worries)\b|\bno\.?\s?\d|\bnot sure\b|\bor not\b|\b[a-z]+ tak\s*(?=[?？]|$)|([一-鿿])[不没]\1|不好意思|不客气|不错|差不多|不用谢|没关系|没问题/gim;
const NEG = /\b(?:no|not|don'?t|do not|doesn'?t|without|never|none|avoid|nothing)\b|n't\b|\b(?:tak|tidak|jangan|tanpa|bukan|usah|taknak|xnak)\b|[不没别別无無勿]|走(?=[冰糖甜辣青奶])/i;
const NEG_MS = /\b(?:tak|tidak|jangan|tanpa|bukan|usah|kosong|taknak|xnak)\b/i;

const SRC_LEVEL = {
  less: /\bless\b|\b(?:a )?little(?: bit)?\b(?! more)|\b(?:kurang|sedikit)\b|\bsikit\b(?! lagi)|少/i,
  none: /\bno\s+(?!problem|worries)[a-z]|\bwithout\b|\b(?:zero|0)[ -]?sugar\b|\bsugar[- ]?free\b|\b(?:tanpa|kosong)\b|\btak\s?(?:nak|mahu|mau|payah|letak|guna|pakai|perlu)\b|\btidak\s?(?:mahu|mau|perlu)\b|\bjangan\s?(?:letak|bubuh|tambah|guna|pakai|masuk)\b|无糖|不要|不加|走(?=[冰糖甜辣青奶])|免/i,
  more: /\b(?:more|extra|additional)\b|\b(?:lebih|tambah|banyak)\b|多(?!少)|加(?!坡|油|拿大)/i,
  half: /\bhalf\b|\b(?:separuh|setengah)\b|半/i,
};
const MS_LEVEL = {
  less: /\bkurang(?: sikit| sedikit)?\b|\b(?:sikit|sedikit)\b(?! lagi)/gi,
  none: /\b(?:tanpa|kosong|taknak|xnak)\b|\btak\s?(?:nak|mahu|mau|payah|letak|guna|pakai|perlu|usah|pedas|manis)\b|\btidak\s?(?:mahu|mau|perlu|payah)\b|\bjangan\s?(?:letak|bubuh|tambah|guna|pakai|masuk|bagi)\b/gi,
  more: /\b(?:lebih|tambah|extra|banyak)\b/gi,
  half: /\b(?:separuh|setengah)\b/gi,
};
const SRC_DIR = {
  left: /\bleft\b|\bkiri\b|左/i, right: /\bright\b|\bkanan\b|右/i, straight: /\bstraight\b|\b(?:terus|lurus)\b|直走|直行/i,
  uturn: /\bu[- ]?turn\b|\bturn (?:back|around)\b|\b(?:pusing|patah) balik\b|掉头|调头/i, stop: /\bstop\b|\b(?:berhenti|turun)\b|停/i,
  reverse: /\breverse\b|\bgo back\b|\b(?:undur|gostan)\b|倒车/i,
};
const MS_DIR = {
  left: /\bkiri\b/i, right: /\bkanan\b/i, straight: /\b(?:terus|lurus)\b/i, uturn: /\bu[- ]?turn\b|\b(?:pusing|patah) balik\b|\bpusing\b/i,
  stop: /\bberhenti\b|\bstop\b|\bturun\b|\bsini\b/i, reverse: /\b(?:undur|gostan)\b|\bpatah balik\b/i,
};
const CAPS_SKIP = new Set(["OK", "AM", "PM", "RM", "MYR", "USD", "NO", "I", "A"]);
const allCaps = (s) => [...new Set([...String(s).matchAll(/\b[A-Z][A-Z0-9&]{1,}\b/g)].map((m) => m[0]).filter((w) => !CAPS_SKIP.has(w) && !/^(?:RM|MYR|USD)\d/.test(w)))]; // RM12 is a price, not a name like KLCC
const NAME_SKIP = /^(?:I|I'm|Can|Could|Please|Thank|Thanks|Hello|Hi|Boss|Uncle|Auntie|Aunty|Sorry|Excuse|How|What|Where|When|Is|Are|Do|Does|My|The|One|Two|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Boleh|Saya|Tolong|Terima)$/;
function capNames(s) {
  const out = [];
  for (const m of String(s).matchAll(/(?<![.!?]\s)(?<!^)\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)/g)) if (!NAME_SKIP.test(m[1])) out.push(m[1]);
  return [...new Set(out)];
}

// Food words: if the tourist's item contains the key, its Malay form should contain the value (review only: variants exist)
const FOOD = [
  [/面包|\bbread\b/i, /\broti\b/i], [/\bcoffee\b|咖啡/i, /\bkopi\b/i], [/\btea\b|茶/i, /\bteh\b/i], [/\bice[d]?\b(?! ?cream)|冰/i, /\bais\b|\bpeng\b/i],
  [/\bmilk\b(?! ?tea)|牛奶/i, /\bsusu\b/i], [/\brice\b|饭/i, /\bnasi\b/i], [/\bnoodles?\b|面(?!包)/i, /\b(?:mee|mi|mihun|bihun|kuey ?teow|kuetiau|laksa)\b/i],
  [/\bchicken\b|鸡/i, /\bayam\b/i], [/\bbeef\b|牛肉/i, /\bdaging\b/i], [/\bfish\b|鱼/i, /\bikan\b/i], [/\beggs?\b|蛋/i, /\btelur\b/i],
  [/\bwater\b|水(?!果)/i, /\bair\b/i], [/\b(?:prawns?|shrimps?)\b|虾/i, /\budang\b/i],
];
// A pork dish must stay pork: turning 烧肉饭 (roast pork rice) into "nasi ayam" orders a different dish (and matters to Muslim stalls).
const PORK_SRC = /\bpork\b|\bbacon\b|\bham\b|\bchar ?siu\b|\bsiu ?yuk\b|\bsiew ?yuk\b|猪(?!肠粉)|烧肉|叉烧|腊肉|五花肉|肉骨茶/i;
const PORK_MS = /\bbabi\b|\bcha[r]? ?si(?:u|ew)\b|\bsi(?:u|ew) ?yo?(?:uk|ke|rk)\b|\bsio ?bak\b|\bbak ?kut ?teh\b|\blap ?che(?:o|u)ng\b|\bbacon\b|\bham\b/i;

const fold = (s) => String(s).toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const CJK = /[㐀-鿿]/;
const has = (hay, needle) => { const n = fold(needle); if (!n) return true; return CJK.test(n) ? fold(hay).includes(n) : (" " + fold(hay) + " ").includes(" " + n + " "); };
const count = (s, re) => [...String(s).matchAll(re)].length;
// the words that carry meaning in a Malay phrase: not numbers, measure words or qualifier words (those are checked separately)
const FILLER = new Set("satu dua tiga empat lima enam tujuh lapan sembilan sepuluh belas puluh se tak nak tidak mahu tanpa jangan kosong kurang lebih tambah banyak sikit sedikit separuh yang dan lagi pun je ya ke tu ni ini itu saya boleh mangkuk cawan gelas pinggan piring biji batang cucuk keping hidangan bungkus tapau".split(" "));
const contentWords = (s) => fold(s).split(" ").filter((w) => w.length >= 3 && !FILLER.has(w) && !/^\d/.test(w));

// ---------- intent shape (the model's output is never trusted as is) ----------
const str = (v, n = 120) => (typeof v === "string" ? v.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, n) : "");
const pair = (o) => (o && typeof o === "object" && (str(o.src) || str(o.ms)) ? { src: str(o.src), ms: str(o.ms) } : null);
const pairs = (a) => (Array.isArray(a) ? a.map(pair).filter(Boolean).slice(0, 6) : []);
// source (optional): what the tourist typed. Parts of the intent that the tourist's words do not support are dropped, because the
// checks below trust the intent: the model has filled "price": {"amount": 0} when no price was said (the checks then demanded "RM0"
// in the Malay), added takeaway to a plain order, invented directions, marked qualifiers the tourist never used, copied examples
// from its instructions ("KLCC", "pukul 3 petang", "milk tea or plain tea?") and invented quantities.
export function sanitizeIntent(raw, source = null) {
  const r = raw && typeof raw === "object" ? raw : {};
  const src = source == null ? null : String(source);
  const said = (re) => src == null || re.test(src.replace(NOT_NEG, " ").replace(/多少/g, " "));
  const levelSaid = (lv) => lv === "normal" || (lv === "none" ? said(SRC_LEVEL.none) || said(NEG) : said(SRC_LEVEL[lv]));
  const items = (Array.isArray(r.items) ? r.items : []).slice(0, 10).map((it) => ({
    src: str(it?.src, 80), ms: str(it?.ms, 80),
    qty: it?.qty == null || it.qty === "" || !Number.isFinite(Number(it.qty)) ? null : Math.max(0, Math.min(999, Math.round(Number(it.qty)))),
    mods: (Array.isArray(it?.mods) ? it.mods : []).slice(0, 6).map((m) => ({ attr: str(m?.attr, 30).toLowerCase(), level: LEVELS.includes(m?.level) && levelSaid(m.level) ? m.level : "normal", ms: str(m?.ms, 60) })).filter((m) => m.attr || m.ms),
  })).filter((it) => it.src || it.ms);
  const p = Array.isArray(r.price) ? r.price[0] : r.price;
  const amount = p && typeof p === "object" ? Number(p.amount) : NaN;
  const out = {
    items,
    takeaway: r.takeaway === true && said(TAKEAWAY) ? true : r.takeaway === false && said(DINE_IN) ? false : null,
    destination: pair(r.destination),
    directions: [...new Set((Array.isArray(r.directions) ? r.directions : []).filter((d) => DIRS.includes(d) && said(SRC_DIR[d])))],
    price: Number.isFinite(amount) && amount >= 0 && (src == null || numbersIn(toDigits(src)).some((n) => Math.abs(n - amount) < 0.005)) ? { amount: Math.round(amount * 100) / 100, currency: str(p.currency, 8) || "MYR", ms: str(p.ms, 40) } : null,
    datetime: pair(r.datetime),
    negations: pairs(r.negations),
    other: pairs(r.other),
    ambiguous: (Array.isArray(r.ambiguous) ? r.ambiguous : []).map((q) => str(q, 200)).filter(Boolean).slice(0, 3),
  };
  return src == null ? out : groundIn(src, out);
}

const DRINK = /\b(?:tea|teh|coffee|kopi|milo|drink|minum|air)\b|茶|咖啡|美禄|饮|喝/i;
// true when most of the words (or Chinese characters) of text appear in what the tourist typed
function supported(source, text) {
  const s = fold(source), t = fold(text);
  if (!t) return true;
  if (CJK.test(t)) { const cs = [...t].filter((c) => CJK.test(c)); return cs.filter((c) => s.includes(c)).length >= 0.6 * cs.length; }
  const ws = t.split(" ").filter((w) => w.length >= 2);
  return !ws.length || ws.filter((w) => (" " + s + " ").includes(" " + w + " ")).length >= 0.6 * ws.length;
}
function groundIn(source, intent) {
  const said = numbersIn(toDigits(source));
  const ok = (x) => supported(source, x.src);
  // qty 1 only when this item says "one" ("a coffee", 一杯, satu): the model has given "teh tarik" qty 1 in "roti telur two, teh tarik"
  const one = (t) => /\b(?:one|a|an|single|satu|sebiji|secawan|segelas|sepinggan|semangkuk|sebungkus|sekeping|seekor)\b|一|(?<![\d.])1(?![\d.])/i.test(t);
  const items = intent.items.filter(ok).map((it) => ({ ...it, qty: it.qty == null || (it.qty === 1 ? one(it.src) : said.includes(it.qty)) ? it.qty : null }));
  const itemSrc = new Set(items.map((i) => fold(i.src)));
  return {
    ...intent,
    items,
    destination: intent.destination && ok(intent.destination) ? intent.destination : null,
    datetime: intent.datetime && ok(intent.datetime) ? intent.datetime : null,
    negations: intent.negations.filter(ok),
    other: intent.other.filter((o) => ok(o) && !itemSrc.has(fold(o.src))), // the same sentence as an item and as "other" was shown twice
    ambiguous: intent.ambiguous.filter((q) => !DRINK.test(q) || DRINK.test(source)), // no "tea or coffee?" for a request with no drink
  };
}

function allowedNumbers(intent) {
  const set = new Set();
  const add = (n) => { if (Number.isFinite(n)) set.add(Math.round(n * 100) / 100); };
  const qtys = intent.items.map((i) => i.qty).filter((q) => q != null);
  qtys.forEach(add);
  if (qtys.length) add(qtys.reduce((a, b) => a + b, 0));
  const byName = {};
  for (const it of intent.items) if (it.qty != null) byName[fold(it.src || it.ms)] = (byName[fold(it.src || it.ms)] || 0) + it.qty;
  Object.values(byName).forEach(add);
  if (intent.price) add(intent.price.amount);
  for (const x of [intent.destination, intent.datetime, ...intent.negations, ...intent.other, ...intent.items]) if (x) [...numbersIn(toDigits(x.src)), ...numbersIn(toDigits(x.ms))].forEach(add);
  return set;
}
const inSet = (set, n) => set.has(Math.round(n * 100) / 100);

// C1: what the tourist typed -> the extracted intent
export function checkSource(source, intent) {
  const issues = [];
  const push = (code, sev, value) => { if (!issues.some((i) => i.code === code && i.value === value)) issues.push(value == null ? { code, sev } : { code, sev, value: String(value) }); };
  const src = String(source);
  const allowed = allowedNumbers(intent);
  // digits, and Chinese numerals with a measure word (四串牛 = 4 sticks of beef satay), are certain quantities; a bare 一 may be 一点 ("a bit")
  const zhCounted = [...src.matchAll(/([零一二两三四五六七八九十百]+)\s*(?:串|碗|杯|盘|碟|份|粒|颗|个|只|包|瓶|罐|盒|块|件|位|张|条|支|斤|公斤)/g)].map((x) => parseZh(x[1]));
  const strong = [...numbersIn(src.replace(/(\d),(\d{3})\b/g, "$1$2")), ...zhCounted];
  const all = numbersIn(toDigits(src));
  for (const n of strong) if (!inSet(allowed, n)) push("missing_number", "mismatch", n);
  for (const n of all) if (!strong.includes(n) && !inSet(allowed, n)) push("missing_number", "review", n);
  for (const m of moneyIn(toDigits(src))) if (!(intent.price && Math.abs(intent.price.amount - m) < 0.005) && !inSet(allowed, m)) push("missing_price", "mismatch", "RM" + m);
  if ((TIME.test(toDigits(src).replace(MONEY, " ")) || DAY.test(src)) && !intent.datetime) push("missing_time", "mismatch"); // "RM12.50" is a price, not 12:50
  const cleaned = src.replace(NOT_NEG, " ");
  const anyNone = intent.items.some((i) => i.mods.some((m) => m.level === "none"));
  if (NEG.test(cleaned) && !intent.negations.length && !anyNone) push("missing_negation", "mismatch");
  // "half" may be a quantity, not a qualifier: 半公斤的鸡 = "setengah kilo ayam" is an item that already carries it
  const halfInItem = intent.items.some((i) => SRC_LEVEL.half.test(i.src) && count(i.ms, MS_LEVEL.half) > 0);
  for (const lv of ["less", "more", "half"]) if (SRC_LEVEL[lv].test(cleaned.replace(/多少/g, " ")) && !intent.items.some((i) => i.mods.some((m) => m.level === lv)) && !(lv === "half" && halfInItem)) push("missing_level", "mismatch", lv);
  if (SRC_LEVEL.none.test(cleaned) && !anyNone && !intent.negations.length) push("missing_level", "mismatch", "none");
  if (TAKEAWAY.test(src) && intent.takeaway !== true) push("missing_takeaway", "mismatch");
  if (DINE_IN.test(src) && intent.takeaway !== false) push("missing_dinein", "mismatch");
  for (const d of DIRS) if (SRC_DIR[d].test(src) && !intent.directions.includes(d)) push("missing_direction", "review", d);
  const named = [intent.destination, ...intent.other, ...intent.items, ...intent.negations, intent.datetime].filter(Boolean).map((x) => x.src + " " + x.ms).join(" ");
  for (const w of allCaps(src)) if (!has(named, w)) push("missing_name", "mismatch", w);
  for (const w of capNames(src)) if (!allCaps(w).length && !has(named, w)) push("missing_name", "review", w);
  return issues;
}

// C2: the extracted intent -> the Malay sentence (also run in the browser after the user edits the Malay)
export function checkMalay(intent, malay, source = "") {
  const issues = [];
  const push = (code, sev, value) => { if (!issues.some((i) => i.code === code && i.value === value)) issues.push(value == null ? { code, sev } : { code, sev, value: String(value) }); };
  const m = String(malay);
  if (!m.trim()) return [{ code: "empty", sev: "mismatch" }];
  const spans = [];
  for (const it of intent.items) { if (it.ms) spans.push(it.ms); for (const md of it.mods) if (md.ms) spans.push(md.ms); }
  for (const x of [intent.destination, intent.datetime, ...intent.negations, ...intent.other]) if (x?.ms) spans.push(x.ms);
  if (intent.price?.ms) spans.push(intent.price.ms);
  // a part not copied word for word: locked only when one of its meaningful words is really missing ("tak nak dada ayam" with no
  // "dada"); when every meaningful word is in the Malay ("satu tanpa sayur" for "Satu mangkuk mee wan tan tanpa sayur"), ask to check
  for (const s of spans) if (!has(m, s)) push("missing_span", contentWords(s).every((w) => has(m, w)) ? "review" : "mismatch", s);
  // quantities, with multiplicity: two items of qty 1 need "satu"/"1" twice
  const mNums = numbersIn(toDigits(m));
  const need = {};
  for (const it of intent.items) if (it.qty != null) need[it.qty] = (need[it.qty] || 0) + 1;
  for (const [q, c] of Object.entries(need)) if (mNums.filter((n) => n === Number(q)).length < c) push("missing_qty", "mismatch", q);
  // qualifier classes, counted: "kurang manis" twice cannot stand for one less-sugar and one no-sugar drink
  for (const lv of ["less", "none", "more", "half"]) {
    const want = intent.items.reduce((a, i) => a + i.mods.filter((md) => md.level === lv).length, 0);
    if (want && count(m, MS_LEVEL[lv]) < want) {
      // one "tak nak" can cover several different things ("timun dan bawang merah tak nak"); two drinks that both need "kurang manis"
      // cannot share one, so this only applies when every qualifier names a different thing and all of them are in the Malay
      const objs = intent.items.flatMap((i) => i.mods.filter((md) => md.level === lv).map((md) => contentWords(md.ms).join(" ")));
      const covered = count(m, MS_LEVEL[lv]) > 0 && objs.every(Boolean) && new Set(objs).size === objs.length && objs.every((o) => o.split(" ").every((w) => has(m, w)));
      push("missing_level", covered ? "review" : "mismatch", lv);
    }
  }
  if (intent.negations.length && !NEG_MS.test(m)) push("missing_negation", "mismatch");
  if (intent.price) {
    const got = moneyIn(toDigits(m));
    if (!got.some((x) => Math.abs(x - intent.price.amount) < 0.005)) push("missing_price", "mismatch", "RM" + intent.price.amount);
  }
  // a price in the Malay that the tourist never gave (e.g. "RM0") would tell the stall a price nobody said
  for (const x of moneyIn(toDigits(m))) if (!(intent.price && Math.abs(x - intent.price.amount) < 0.005)) push("added_price", "mismatch", "RM" + x);
  if (intent.takeaway === true && !TAKEAWAY_MS.test(m)) push("missing_takeaway", "mismatch");
  if (intent.takeaway !== true && TAKEAWAY_MS.test(m)) push("added_takeaway", "mismatch"); // "tapau" on an order that never asked for takeaway
  if (intent.takeaway === false && !DINE_IN_MS.test(m)) push("missing_dinein", "mismatch");
  for (const d of intent.directions) if (!MS_DIR[d].test(m)) push("missing_direction", "mismatch", d);
  for (const w of allCaps(source)) if (!has(m, w)) push("missing_name", "mismatch", w);
  for (const it of intent.items) for (const [k, v] of FOOD) if (k.test(it.src) && it.ms && !v.test(it.ms)) { push("item_word", "review", it.src); break; }
  if (PORK_SRC.test(source) && !PORK_MS.test(m)) push("pork_changed", "mismatch");
  // the food dictionary (lexicon.js): a dish, drink or ingredient the tourist named should appear in the Malay under its local name or an
  // accepted variant (烧肉 -> siew york / siew yuk / siu yuk). Review only: a fluent speaker may still word it another way.
  const porkLocked = issues.some((i) => i.code === "pork_changed");
  for (const h of findLexicon(source)) if (CHECKED_CATS.has(h.entry.cat) && !(porkLocked && h.entry.pork) && !usesWord(m, h.entry)) push("item_word", "review", h.form + " (" + h.entry.ms + ")");
  if (CJK.test(m)) push("not_malay", "mismatch"); // the model has returned the Chinese request unchanged as the "Malay"
  return issues;
}

export function verdict(issues, intent) {
  if (issues.some((i) => i.sev === "mismatch")) return "mismatch";
  const empty = !intent.items.length && !intent.destination && !intent.other.length && !intent.negations.length && !intent.price && !intent.datetime && !intent.directions.length;
  if (issues.length || intent.ambiguous.length || empty || intent.other.length) return "review";
  return "ok";
}

export function evaluate(source, intent, malay) {
  const c1 = checkSource(source, intent), c2 = checkMalay(intent, malay, source);
  const issues = [...c1, ...c2.filter((b) => !c1.some((a) => a.code === b.code && a.value === b.value))];
  return { status: verdict(issues, intent), issues, c1 };
}
