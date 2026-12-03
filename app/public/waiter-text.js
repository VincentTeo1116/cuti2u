// "Show the waiter" card: every sentence the restaurant staff read, in English (the default), Malay and Chinese.
// SAFETY TEXT. Fixed, hand-written sentences only: the AI never writes or changes them, and nothing here is translated at run time.
// Every sentence must be checked by a native speaker before release; record who checked it and when in REVIEWED.
// The user's own language (the buttons around the card, the waiter's answer) uses the normal t() translations instead.

export const WAITER_LANGS = [
  { code: "en", label: "English" },
  { code: "ms", label: "Bahasa Melayu" },
  { code: "zh", label: "中文" },
];

// Set to e.g. "2026-12-04, <reviewer>" once every sentence of that language has been checked. tests/unit_v14.test.mjs reports any null as a to-do.
export const REVIEWED = { en: null, ms: null, zh: null };
export const DEFAULT_WAITER_LANG = "en";

// allergens: [name, dishes and sauces where it is often found]. Keys match the profile's allergen codes.
export const WT = {
  en: {
    title: "Please check my food",
    allergic: "I am allergic to:",
    often: "Often found in:",
    severe: "Even a small amount can make me very ill. Please do not use the same oil, wok or utensils.",
    halal: "I only eat halal food: no pork, lard or alcohol, including cooking wine.",
    veg: "I am vegetarian: no meat, chicken, fish or seafood, including meat stock, belacan and fish sauce.",
    ask: "Does this dish contain any of the above?",
    answer: "Please press your answer:",
    yes: "Yes",
    no: "No",
    unsure: "Not sure",
    thanks: "Thank you!",
    allergens: {
      peanut: ["Peanuts", "satay peanut sauce, rojak, nasi lemak"],
      shellfish: ["Prawns, crab and shellfish", "belacan, sambal, oyster sauce, dried shrimp, prawn mee soup"],
      fish: ["Fish", "ikan bilis, fish sauce, fish balls, keropok"],
      egg: ["Egg", "yellow noodles, kuih, roti telur, mayonnaise"],
      dairy: ["Milk and dairy", "condensed milk, teh tarik, ghee, butter, cheese"],
      gluten: ["Gluten (wheat)", "soy sauce, noodles, roti canai, frying batter"],
      soy: ["Soy", "soy sauce, tofu, taucu, tempeh"],
      tree_nut: ["Tree nuts (almond, cashew, candlenut)", "candlenut in rendang and curry pastes, cashew, almond"],
      sesame: ["Sesame", "sesame oil, sesame seeds on bread and kuih"],
    },
  },
  ms: {
    title: "Tolong semak makanan saya",
    allergic: "Saya alah kepada:",
    often: "Selalu ada dalam:",
    severe: "Sedikit pun boleh membuatkan saya sakit teruk. Tolong jangan guna minyak, kuali atau perkakas yang sama.",
    halal: "Saya hanya makan makanan halal: tiada babi, lemak babi atau arak, termasuk arak masakan.",
    veg: "Saya vegetarian: tiada daging, ayam, ikan atau makanan laut, termasuk sup daging, belacan dan sos ikan.",
    ask: "Adakah hidangan ini mengandungi mana-mana yang di atas?",
    answer: "Sila tekan jawapan anda:",
    yes: "Ya",
    no: "Tidak",
    unsure: "Tidak pasti",
    thanks: "Terima kasih!",
    allergens: {
      peanut: ["Kacang tanah", "kuah kacang satay, rojak, nasi lemak"],
      shellfish: ["Udang, ketam dan kerang", "belacan, sambal, sos tiram, udang kering, kuah mi udang"],
      fish: ["Ikan", "ikan bilis, sos ikan, bebola ikan, keropok"],
      egg: ["Telur", "mi kuning, kuih, roti telur, mayonis"],
      dairy: ["Susu dan tenusu", "susu pekat, teh tarik, minyak sapi, mentega, keju"],
      gluten: ["Gluten (gandum)", "kicap, mi, roti canai, tepung goreng"],
      soy: ["Kacang soya", "kicap, tauhu, taucu, tempe"],
      tree_nut: ["Kekacang pokok (badam, gajus, buah keras)", "buah keras dalam rempah rendang dan kari, gajus, badam"],
      sesame: ["Bijan", "minyak bijan, bijan pada roti dan kuih"],
    },
  },
  zh: {
    title: "请帮我确认食物",
    allergic: "我对以下食物过敏：",
    often: "常见于：",
    severe: "即使一点点也会让我严重不适。请不要用同一锅油、同一个锅或同样的器具。",
    halal: "我只吃清真食物：不能有猪肉、猪油或酒，包括料酒。",
    veg: "我吃素：不能有肉、鸡、鱼或海鲜，包括肉汤、峇拉煎和鱼露。",
    ask: "这道菜有没有含上面任何一样？",
    answer: "请按您的回答：",
    yes: "有",
    no: "没有",
    unsure: "不确定",
    thanks: "谢谢！",
    allergens: {
      peanut: ["花生", "沙爹酱、啰惹、椰浆饭"],
      shellfish: ["虾、蟹和贝类", "峇拉煎、参巴、蚝油、虾米、虾面汤"],
      fish: ["鱼", "江鱼仔、鱼露、鱼丸、鱼饼"],
      egg: ["蛋", "黄面、糕点、蛋煎饼、蛋黄酱"],
      dairy: ["牛奶和奶制品", "炼奶、拉茶、酥油、牛油、芝士"],
      gluten: ["麸质（小麦）", "酱油、面条、印度煎饼、炸粉"],
      soy: ["黄豆", "酱油、豆腐、豆酱、天贝"],
      tree_nut: ["坚果（杏仁、腰果、石栗）", "仁当和咖喱香料里的石栗、腰果、杏仁"],
      sesame: ["芝麻", "麻油、面包和糕点上的芝麻"],
    },
  },
};

// The profile's needs that the card can show. Anything unknown is dropped, never shown as a raw code.
export function cardNeeds(profile) {
  const p = profile || {};
  const allergens = Array.isArray(p.allergens) ? [...new Set(p.allergens.filter((a) => typeof a === "string" && Object.hasOwn(WT[DEFAULT_WAITER_LANG].allergens, a)))] : [];
  return { halal: !!p.halal, vegetarian: !!p.vegetarian, allergens };
}
export const hasNeeds = (n) => !!(n && (n.halal || n.vegetarian || n.allergens.length));

// The card's content in one waiter language, as plain data (drawn by waiter.js on screen and on the saved image).
export function buildCard(needs, lang) {
  const w = WT[lang] || WT[DEFAULT_WAITER_LANG];
  const n = cardNeeds(needs);
  return {
    lang: WT[lang] ? lang : DEFAULT_WAITER_LANG,
    title: w.title,
    allergic: n.allergens.length ? w.allergic : null,
    allergens: n.allergens.map((a) => ({ code: a, name: w.allergens[a][0], often: w.often + (/[：:]$/.test(w.often) && lang === "zh" ? "" : " ") + w.allergens[a][1] })),
    severe: n.allergens.length ? w.severe : null,
    halal: n.halal ? w.halal : null,
    veg: n.vegetarian ? w.veg : null,
    ask: w.ask,
    answer: w.answer,
    buttons: { yes: w.yes, no: w.no, unsure: w.unsure },
    thanks: w.thanks,
  };
}
