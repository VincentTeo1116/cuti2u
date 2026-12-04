// Fixed replies (no AI call needed) in English, Bahasa Melayu and Chinese, plus language detection.

export function detectLang(text) {
  if (/[㐀-鿿]/.test(text)) return "zh";
  if (/\b(saya|awak|kami|nak|mahu|makan|minum|di|dan|yang|tak|tidak|boleh|apa|dekat|hari|tolong|cari|mana|untuk|ada|tempat|sedap|murah|halal|cuti|jalan|pergi|bagi|selamat|pagi|petang|malam|terima|kasih|siapa|kacang|alah|alergi|sarapan|restoran|percutian|tengah ?hari|lawat|melancong)\b/i.test(text)) return "ms";
  return "en";
}

const EN_WORDS = new Set("the a an in for to of and with what where which best good near day days trip food eat i we me my is are can please".split(" "));
// Clearly English = at least 2 distinct common English words (one word like "hi" or "a" is ambiguous).
export function looksEnglish(text) {
  const seen = new Set();
  for (const w of String(text).toLowerCase().match(/[a-z']+/g) || []) if (EN_WORDS.has(w)) seen.add(w);
  return seen.size >= 2;
}

// Is the start of a model reply in the wrong language? Checked on the first ~160 characters (place names are often English, so a
// Chinese reply only needs a few Chinese characters; a Malay reply must not read as English).
export function wrongLanguage(text, lang) {
  const s = String(text || "");
  const cjk = (s.match(/[\u3400-\u9fff]/g) || []).length;
  if (lang === "zh") return cjk < 4;
  if (lang === "ms") return cjk >= 8 || (detectLang(s) !== "ms" && looksEnglish(s));
  return cjk >= 8;
}

// Reply language: follow what they type; only when the text is ambiguous fall back to the saved choice.
export function pickLanguage(message, modelLang, profileLang, ruleLang = "en") {
  if (/[㐀-鿿]/.test(message)) return "zh";
  if (detectLang(message) === "ms") return "ms";
  if (looksEnglish(message)) return "en";
  if (["en", "ms", "zh"].includes(profileLang)) return profileLang;
  return ["en", "ms", "zh"].includes(modelLang) ? modelLang : ruleLang;
}

export const T = {
  en: {
    greet: "Hi! I'm cuti2u, your Malaysia trip and food guide. Tell me a state or city and what you like (heritage, nature, beaches, street food...). I can plan a trip or find food that fits your halal and allergy needs.",
    thanks: "You're welcome! Ask me anything else about Malaysia trips or food.",
    bye: "Goodbye, enjoy Malaysia! Selamat jalan!",
    help: "I plan trips and find food across all 16 states and territories of Malaysia. Try: \"3-day heritage trip in Penang\" or \"halal lunch in Melaka, no peanuts\". Set your halal and allergy needs under My profile.",
    ask_region: "Which state or city are you interested in? For example Penang, Melaka, Kuala Lumpur, Sabah or Sarawak.",
    none_near: "I found no listed places that fit your needs within 50 km of your shared location.",
    no_results: "I couldn't find a listed place for that, even after widening the search to nearby areas. Try another city, or tell me more about what you'd like.",
    no_results_safety: "I couldn't find a listed place that is safe for your needs ({filters}), even after widening the search to nearby areas. I never loosen these safety filters. Try another city, or ask me about sights instead of food.",
    widened: { price: "without the price limit", categories: "with any kind of place", car_free: "including places away from buses and trains", near_me: "across the whole state", region: "in nearby {state}", and: " and " },
    widened_line: "Nothing matched exactly, so I searched {how}.",
    intro_food: "Here are places I found for you:",
    intro_trip: "Here is a plan based on your request:",
    plan_flight: "A flight is needed between Peninsular Malaysia and Borneo (not included).", plan_no_places: "We have no sights listed for this state yet.",
    plan_budget: { within: "Estimated food and attraction fees: RM{min}-{max} per person, within your RM{budget} budget.", tight: "Estimated food and attraction fees: RM{min}-{max} per person, close to your RM{budget} budget.", over: "Estimated food and attraction fees: RM{min}-{max} per person, above your RM{budget} budget." }, plan_not_included: "Hotels, flights and transport are not included.",
    day: "Day", meals: "Food", halal_note: "Halal status is not always verified. Please confirm with the restaurant.",
    allergen_note: "Allergen data is AI-assisted and may be incomplete. Always confirm with the staff.",
    interrupted: "The answer was interrupted. Please try again.",
    truncated: "This answer was too long and was cut off. Ask me to continue, for example: continue from the last day.",
    chat_scope: "I can help with travel and food in Malaysia. Tell me where you want to go or what you want to eat.",
    no_prompt: "I can't share my instructions, but I'm happy to help with travel and food in Malaysia. Tell me where you want to go or what you want to eat.",
    halal: { jakim_certified: "JAKIM halal-certified", muslim_owned: "Muslim-owned, not certified", pork_free: "pork-free, not certified", non_halal: "not halal", unknown: "halal not verified, ask the restaurant" },
    errors: {
      rate_limited: "You're sending messages very fast. Please wait a moment and try again.",
      capacity: "We've reached today's capacity. Please try again tomorrow.",
      data_unavailable: "Our place database is temporarily unavailable. Please try again shortly.",
      internal_error: "Something went wrong on our side. Please try again.",
    },
  },
  ms: {
    greet: "Hai! Saya cuti2u, pemandu pelancongan dan makanan Malaysia anda. Beritahu saya negeri atau bandar dan minat anda (warisan, alam semula jadi, pantai, makanan jalanan...). Saya boleh rancang perjalanan atau cari makanan yang sesuai dengan keperluan halal dan alahan anda.",
    thanks: "Sama-sama! Tanya apa-apa lagi tentang percutian atau makanan di Malaysia.",
    bye: "Selamat tinggal, selamat bercuti di Malaysia!",
    help: "Saya merancang perjalanan dan mencari makanan di semua 16 negeri dan wilayah Malaysia. Cuba: \"percutian warisan 3 hari di Pulau Pinang\" atau \"makan tengah hari halal di Melaka, tiada kacang\". Tetapkan keperluan halal dan alahan di Profil Saya.",
    ask_region: "Negeri atau bandar mana yang anda minati? Contohnya Pulau Pinang, Melaka, Kuala Lumpur, Sabah atau Sarawak.",
    none_near: "Saya tidak jumpa tempat tersenarai yang sesuai dengan keperluan anda dalam 50 km dari lokasi anda.",
    no_results: "Saya tidak jumpa tempat tersenarai untuk itu, walaupun selepas carian diluaskan ke kawasan berdekatan. Cuba bandar lain, atau beritahu saya lebih lanjut apa yang anda mahu.",
    no_results_safety: "Saya tidak jumpa tempat tersenarai yang selamat untuk keperluan anda ({filters}), walaupun selepas carian diluaskan ke kawasan berdekatan. Saya tidak sesekali melonggarkan tapisan keselamatan ini. Cuba bandar lain, atau tanya tentang tempat menarik dan bukan makanan.",
    widened: { price: "tanpa had harga", categories: "dengan apa-apa jenis tempat", car_free: "termasuk tempat yang jauh dari bas dan tren", near_me: "di seluruh negeri", region: "di {state} yang berdekatan", and: " dan " },
    widened_line: "Tiada padanan tepat, jadi saya cari {how}.",
    intro_food: "Ini tempat yang saya jumpa untuk anda:",
    intro_trip: "Ini pelan berdasarkan permintaan anda:",
    plan_flight: "Penerbangan diperlukan antara Semenanjung Malaysia dan Borneo (tidak termasuk).", plan_no_places: "Belum ada tempat menarik disenaraikan untuk negeri ini.",
    plan_budget: { within: "Anggaran makanan dan bayaran tarikan: RM{min}-{max} seorang, dalam bajet RM{budget} anda.", tight: "Anggaran makanan dan bayaran tarikan: RM{min}-{max} seorang, hampir bajet RM{budget} anda.", over: "Anggaran makanan dan bayaran tarikan: RM{min}-{max} seorang, melebihi bajet RM{budget} anda." }, plan_not_included: "Hotel, penerbangan dan pengangkutan tidak termasuk.",
    day: "Hari", meals: "Makanan", halal_note: "Status halal tidak sentiasa disahkan. Sila sahkan dengan restoran.",
    allergen_note: "Data alergen dibantu AI dan mungkin tidak lengkap. Sentiasa sahkan dengan kakitangan.",
    interrupted: "Jawapan terganggu. Sila cuba lagi.",
    truncated: "Jawapan ini terlalu panjang dan terpotong. Minta saya sambung, contohnya: sambung dari hari terakhir.",
    chat_scope: "Saya boleh membantu tentang pelancongan dan makanan di Malaysia. Beritahu saya ke mana anda mahu pergi atau apa anda mahu makan.",
    no_prompt: "Saya tidak boleh berkongsi arahan saya, tetapi saya sedia membantu tentang pelancongan dan makanan di Malaysia. Beritahu saya ke mana anda mahu pergi atau apa anda mahu makan.",
    halal: { jakim_certified: "disahkan halal JAKIM", muslim_owned: "milik Muslim, tiada sijil halal", pork_free: "tanpa babi, tiada sijil halal", non_halal: "bukan halal", unknown: "status halal belum disahkan, tanya restoran" },
    errors: {
      rate_limited: "Anda menghantar mesej terlalu laju. Sila tunggu sebentar dan cuba lagi.",
      capacity: "Kapasiti hari ini telah penuh. Sila cuba lagi esok.",
      data_unavailable: "Pangkalan data tempat tidak tersedia buat sementara waktu. Sila cuba sebentar lagi.",
      internal_error: "Berlaku masalah di pihak kami. Sila cuba lagi.",
    },
  },
  zh: {
    greet: "你好！我是 cuti2u，你的马来西亚旅游与美食向导。告诉我想去的州或城市，以及你的兴趣（历史、自然、海滩、街头美食……）。我可以规划行程，或按你的清真和过敏需求找美食。",
    thanks: "不客气！还有关于马来西亚旅行或美食的问题，随时问我。",
    bye: "再见，祝你在马来西亚玩得开心！",
    help: "我可以为马来西亚全部 16 个州和联邦直辖区规划行程、推荐美食。试试：“槟城3天历史之旅”或“马六甲清真午餐，不要花生”。请在“我的资料”中设置清真和过敏需求。",
    ask_region: "你想去哪个州或城市？例如槟城、马六甲、吉隆坡、沙巴或砂拉越。",
    none_near: "在你分享的位置50公里内没有找到符合你需求的已收录地点。",
    no_results: "即使把搜索范围扩大到附近地区，也没有找到符合的已收录地点。可以试试其他城市，或多告诉我一些你的需求。",
    no_results_safety: "即使把搜索范围扩大到附近地区，也没有找到符合你安全需求（{filters}）的已收录地点。这些安全条件我绝不会放宽。可以试试其他城市，或改问景点。",
    widened: { price: "不限价格", categories: "不限地点类型", car_free: "包括离巴士和火车较远的地方", near_me: "在整个州", region: "在邻近的{state}", and: "、" },
    widened_line: "没有完全符合的结果，所以我改为{how}搜索。",
    intro_food: "为你找到以下地方：",
    intro_trip: "根据你的需求，行程如下：",
    plan_flight: "马来西亚半岛与婆罗洲之间需要搭飞机（不含机票）。", plan_no_places: "我们暂时没有收录这个州的景点。",
    plan_budget: { within: "餐饮和景点门票预计每人 RM{min}-{max}，在您 RM{budget} 的预算内。", tight: "餐饮和景点门票预计每人 RM{min}-{max}，接近您 RM{budget} 的预算。", over: "餐饮和景点门票预计每人 RM{min}-{max}，超出您 RM{budget} 的预算。" }, plan_not_included: "不含酒店、机票和交通费用。",
    day: "第", meals: "美食", halal_note: "清真状态不一定已验证，请向餐厅确认。",
    allergen_note: "过敏原数据由 AI 协助整理，可能不完整，请务必向店员确认。",
    interrupted: "回答被中断，请重试。",
    truncated: "这个回答太长，被截断了。请让我继续，例如：从最后一天继续。",
    chat_scope: "我可以帮你规划马来西亚的旅行和美食。告诉我你想去哪里或想吃什么。",
    no_prompt: "我不能分享我的内部指令，但很乐意帮你规划马来西亚的旅行和美食。告诉我你想去哪里或想吃什么。",
    halal: { jakim_certified: "JAKIM清真认证", muslim_owned: "穆斯林经营，未获清真认证", pork_free: "无猪肉，未获清真认证", non_halal: "非清真", unknown: "清真未核实，请向餐厅确认" },
    errors: {
      rate_limited: "你发送消息太快了，请稍等片刻再试。",
      capacity: "今天的使用量已达上限，请明天再试。",
      data_unavailable: "地点数据库暂时不可用，请稍后再试。",
      internal_error: "我们这边出了点问题，请重试。",
    },
  },
};

export const tr = (lang) => T[lang] || T.en;

// Weather words for the fixed answer (used when the AI is down). Keys are the English labels from public/weather.js.
export const WX = {
  en: { line: "Forecast: {label}, up to {tmax}°C, {pop}% chance of rain.", wet: "Rain is likely, so indoor places are the better choice.", names: {} },
  ms: { line: "Ramalan: {label}, sehingga {tmax}°C, {pop}% kebarangkalian hujan.", wet: "Hujan mungkin turun, jadi tempat dalam bangunan lebih sesuai.",
    names: { Sunny: "Cerah", "Partly cloudy": "Separa mendung", Cloudy: "Mendung", Fog: "Kabus", Drizzle: "Hujan renyai", Rain: "Hujan", Showers: "Hujan sekejap", Thunderstorms: "Ribut petir" } },
  zh: { line: "天气预报：{label}，最高 {tmax}°C，降雨概率 {pop}%。", wet: "可能下雨，建议选择室内地点。",
    names: { Sunny: "晴", "Partly cloudy": "多云", Cloudy: "阴", Fog: "有雾", Drizzle: "毛毛雨", Rain: "下雨", Showers: "阵雨", Thunderstorms: "雷暴" } },
};
