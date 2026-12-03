// 常用词汇: the words a tourist needs at Malaysian stalls, kopitiams, mamak shops, taxis and shops, in the form Malaysians actually say them.
// Used by Speak for me (a glossary of the entries found in the request is given to the model, and the checker asks the user to look again
// when the Malay does not use the expected word), by Listen to a local (glossary for the explanation), and for the speech-to-text hint.
// Each entry: ms = the word to use in the Malay; alt = other spellings or equally correct words that the checker accepts;
// zh / en = how a tourist writes it. pork: true marks pork dishes (a pork dish must stay pork).
// Sources (3 Dec 2026): kopitiam ordering guides (mistercoffee.com.my, lepaklah.com, newswav.com), mamak menu guides (read.com.my,
// Wikipedia: Mamak stall, Nasi kandar, Milo dinosaur), ordering phrase guides (talkinmalay.com, preply.com, malaysiahandbook.com),
// Wikivoyage Malaysian cuisine, Wikipedia: Malaysian Chinese cuisine, Malay classifier studies, plus common Malaysian usage.
// DRAFT: to be reviewed by a native Malaysian Malay speaker, like the slang list.

const E = (ms, alt, zh, en, extra = {}) => ({ ms, alt, zh, en, ...extra });

export const LEXICON = [
  // ---- kopitiam / mamak drinks (order: drink, milk, sugar, strength, temperature)
  E("kopi", [], ["咖啡"], ["coffee"], { cat: "drink" }),
  E("kopi O", ["kopi oh", "kopi-o"], ["咖啡乌", "咖啡O", "黑咖啡"], ["black coffee"], { cat: "drink" }),
  E("kopi O kosong", ["kopi oh kosong", "kopi-o kosong"], ["咖啡乌无糖", "咖啡乌kosong", "斋啡"], ["black coffee no sugar"], { cat: "drink" }),
  E("kopi C", ["kopi si", "kopi-c"], ["咖啡C", "咖啡西"], ["coffee with evaporated milk"], { cat: "drink" }),
  E("kopi ais", ["kopi peng"], ["冰咖啡", "咖啡冰"], ["iced coffee"], { cat: "drink" }),
  E("kopi O ais", ["kopi O peng", "kopi oh ais", "kopi oh peng"], ["咖啡乌冰", "冰黑咖啡"], ["iced black coffee"], { cat: "drink" }),
  E("white coffee", ["kopi putih", "kopi tenom"], ["白咖啡"], ["white coffee"], { cat: "drink" }),
  E("teh", [], ["茶", "奶茶"], ["tea", "milk tea"], { cat: "drink" }),
  E("teh tarik", [], ["拉茶"], ["pulled tea", "teh tarik"], { cat: "drink" }),
  E("teh O", ["teh oh", "teh-o"], ["茶乌", "红茶", "无奶茶"], ["tea without milk", "black tea"], { cat: "drink" }),
  E("teh ais", ["teh peng"], ["冰奶茶", "冰茶", "奶茶冰"], ["iced milk tea", "iced tea"], { cat: "drink" }),
  E("teh O ais limau", ["teh oh ais limau", "teh O limau ais"], ["冰柠檬茶", "柠檬茶"], ["iced lemon tea", "lemon tea"], { cat: "drink" }),
  E("teh halia", [], ["姜茶"], ["ginger tea"], { cat: "drink" }),
  E("kopi cham", ["cham", "neslo"], ["鸳鸯", "咖啡茶"], ["coffee and tea mix"], { cat: "drink" }),
  E("Milo", [], ["美禄"], ["Milo"], { cat: "drink" }),
  E("Milo ais", ["Milo peng"], ["冰美禄", "美禄冰"], ["iced Milo"], { cat: "drink" }),
  E("Milo dinosaur", ["Milo dino"], ["美禄恐龙", "恐龙美禄"], ["Milo dinosaur"], { cat: "drink" }),
  E("Horlicks", [], ["好立克"], ["Horlicks"], { cat: "drink" }),
  E("Nescafe", ["nescafe ais"], ["雀巢咖啡"], ["Nescafe"], { cat: "drink" }),
  E("sirap bandung", ["bandung", "air bandung"], ["玫瑰牛奶", "玫瑰奶", "万隆"], ["rose milk", "bandung"], { cat: "drink" }),
  E("sirap ais", ["air sirap"], ["玫瑰露", "糖浆水"], ["rose syrup drink"], { cat: "drink" }),
  E("limau ais", ["air limau ais", "limau suam"], ["酸柑水", "冰酸柑", "桔子水", "柠檬水"], ["iced lime juice", "lime juice"], { cat: "drink" }),
  E("air kosong", ["air putih"], ["白开水", "开水", "清水"], ["plain water"], { cat: "drink" }),
  E("air suam", [], ["温水"], ["warm water"], { cat: "drink" }),
  E("ais kosong", ["air sejuk"], ["冰水"], ["iced water", "cold water"], { cat: "drink" }),
  E("air tebu", [], ["甘蔗水", "甘蔗汁"], ["sugarcane juice"], { cat: "drink" }),
  E("air kelapa", [], ["椰水", "椰子水"], ["coconut water"], { cat: "drink" }),
  E("air barli", ["barli ais", "barli"], ["薏米水", "薏米"], ["barley water"], { cat: "drink" }),
  E("air soya", ["soya", "susu soya"], ["豆奶", "豆浆"], ["soy milk", "soya milk"], { cat: "drink" }),
  E("susu", [], ["牛奶"], ["milk"], { cat: "drink" }),
  E("jus", [], ["果汁"], ["juice"], { cat: "drink" }),

  // ---- how a drink or dish is made
  E("kurang manis", ["siu dai", "siew dai", "manis sikit"], ["少甜", "少糖"], ["less sweet", "less sugar"], { cat: "mod" }),
  E("lebih manis", ["kah dai", "gah dai"], ["多甜", "多糖", "甜一点"], ["more sugar", "sweeter"], { cat: "mod" }),
  E("kosong", ["tak nak gula", "tanpa gula", "tak manis"], ["无糖", "不要糖", "走糖", "没有糖"], ["no sugar", "sugar free", "unsweetened"], { cat: "mod" }),
  E("kaw", ["kau", "pekat"], ["浓", "浓一点", "加浓"], ["strong", "thick"], { cat: "mod" }),
  E("cair", ["po"], ["淡", "淡一点", "稀"], ["weak", "light", "diluted"], { cat: "mod" }),
  E("ais", ["peng"], ["冰", "冰的"], ["iced", "cold", "with ice"], { cat: "mod" }),
  E("panas", [], ["热", "热的"], ["hot"], { cat: "mod" }),
  E("kurang ais", ["ais sikit", "sikit ais"], ["少冰"], ["less ice"], { cat: "mod" }),
  E("tak nak ais", ["tanpa ais"], ["不要冰", "走冰", "去冰"], ["no ice"], { cat: "mod" }),
  E("kurang pedas", ["pedas sikit", "tak berapa pedas"], ["少辣", "小辣", "微辣"], ["less spicy", "mild"], { cat: "mod" }),
  E("lebih pedas", ["tambah pedas", "pedas lebih", "extra pedas"], ["加辣", "多辣", "大辣", "辣一点"], ["extra spicy", "more spicy", "spicier"], { cat: "mod" }),
  E("tak pedas", ["tak nak pedas", "tanpa cili", "tak nak cili"], ["不要辣", "不辣", "走辣"], ["not spicy", "no chilli", "no chili"], { cat: "mod" }),
  E("kurang minyak", ["minyak sikit"], ["少油"], ["less oil", "less oily"], { cat: "mod" }),
  E("kurang garam", ["garam sikit"], ["少盐", "淡一点盐"], ["less salt"], { cat: "mod" }),
  E("tak nak MSG", ["tanpa MSG", "tak nak ajinomoto", "tanpa ajinomoto"], ["不要味精", "走味精", "无味精"], ["no MSG"], { cat: "mod" }),
  E("tak nak daun bawang", ["tanpa daun bawang"], ["不要葱", "去葱", "走葱"], ["no spring onion", "no scallion", "no green onion"], { cat: "mod" }),
  E("tak nak sayur", ["tanpa sayur", "tak nak daun bawang", "tak nak hijau"], ["走青", "不要青", "不要青菜"], ["no greens", "no vegetables"], { cat: "mod" }),
  E("tak nak daun ketumbar", ["tanpa daun ketumbar"], ["不要香菜", "走香菜", "不要芫荽"], ["no coriander", "no cilantro"], { cat: "mod" }),
  E("asingkan", ["asing", "bungkus asing", "letak asing", "berasingan", "diasingkan"], ["分开", "分开装", "分开放", "另外装"], ["separate", "separately", "on the side"], { cat: "mod" }),
  E("tambah", ["extra"], ["加", "加多", "另外加"], ["add", "extra", "add on"], { cat: "mod" }),
  E("kuah banjir", ["banjir", "kuah lebih", "lebih kuah"], ["多汁", "多汤汁", "多咖喱汁", "淋多一点汁"], ["extra gravy", "lots of gravy"], { cat: "mod" }),
  E("kuah campur", [], ["混合咖喱", "咖喱混合"], ["mixed curry gravy"], { cat: "mod" }),
  E("nasi lebih", ["tambah nasi", "nasi banyak", "lebih nasi"], ["饭多一点", "多饭", "饭多", "加饭"], ["more rice", "extra rice"], { cat: "mod" }),
  E("nasi sikit", ["kurang nasi", "nasi kurang"], ["饭少一点", "少饭", "饭少"], ["less rice"], { cat: "mod" }),
  E("kering", ["dry"], ["干捞", "干的", "干"], ["dry", "without soup"], { cat: "mod" }),
  E("sup", ["berkuah", "kuah"], ["汤", "有汤的"], ["soup"], { cat: "mod" }),
  E("makan sini", ["makan di sini"], ["在这里吃", "这里吃", "堂食", "在这吃"], ["eat here", "dine in"], { cat: "mod" }),
  E("bungkus", ["tapau", "bawa balik", "ta pau"], ["打包", "外带", "带走"], ["takeaway", "take away", "to go", "take out"], { cat: "mod" }),

  // ---- Chinese hawker and roast dishes (pork dishes marked)
  E("siew york", ["siew yuk", "siu yuk", "siew yoke", "siu yoke", "sio bak", "babi panggang"], ["烧肉"], ["roast pork", "crispy pork", "roast pork belly"], { cat: "dish", pork: true }),
  E("char siew", ["char siu", "cha siu", "cha siew"], ["叉烧"], ["barbecue pork", "bbq pork", "char siu"], { cat: "dish", pork: true }),
  E("bak kut teh", ["bakuteh"], ["肉骨茶"], ["bak kut teh", "pork rib soup"], { cat: "dish", pork: true }),
  E("lap cheong", ["lap cheung", "sosej cina"], ["腊肠"], ["chinese sausage"], { cat: "dish", pork: true }),
  E("daging babi", ["babi"], ["猪肉", "猪"], ["pork"], { cat: "meat", pork: true }),
  E("siew ap", ["itik panggang", "roast duck"], ["烧鸭"], ["roast duck"], { cat: "dish" }),
  E("ayam panggang", ["siew kai", "ayam roast"], ["烧鸡"], ["roast chicken"], { cat: "dish" }),
  E("nasi ayam", ["chicken rice"], ["鸡饭"], ["chicken rice"], { cat: "dish" }),
  E("nasi ayam Hainan", ["hainanese chicken rice", "nasi ayam"], ["海南鸡饭"], ["hainanese chicken rice"], { cat: "dish" }),
  E("mee wan tan", ["wan tan mee", "wantan mee", "mi wantan", "mee wantan"], ["云吞面", "馄饨面"], ["wonton noodles", "wanton noodles", "wonton mee"], { cat: "dish" }),
  E("wan tan", ["wantan"], ["云吞", "馄饨"], ["wonton", "wanton"], { cat: "dish" }),
  E("char kuey teow", ["char kway teow", "kuey teow goreng", "ckt"], ["炒粿条"], ["fried flat noodles", "char kuey teow"], { cat: "dish" }),
  E("kuey teow", ["kway teow", "koay teow", "kuetiau"], ["粿条", "河粉"], ["flat rice noodles", "kuey teow"], { cat: "dish" }),
  E("bihun", ["bee hoon", "mihun", "mee hoon"], ["米粉"], ["rice vermicelli", "bee hoon"], { cat: "dish" }),
  E("tang hoon", ["tanghoon", "suhun"], ["冬粉"], ["glass noodles"], { cat: "dish" }),
  E("mee", ["mi"], ["面", "面条"], ["noodles", "yellow noodles"], { cat: "dish" }),
  E("pan mee", ["mee hoon kuih", "mee hoon kueh"], ["板面"], ["pan mee", "handmade noodles"], { cat: "dish" }),
  E("Hokkien mee", ["mee hokkien"], ["福建面", "福建炒"], ["hokkien noodles"], { cat: "dish" }),
  E("lor mee", ["loh mee"], ["卤面"], ["lor mee", "braised noodles"], { cat: "dish" }),
  E("curry mee", ["mee kari", "kari mee"], ["咖喱面"], ["curry noodles", "curry mee"], { cat: "dish" }),
  E("chee cheong fun", ["chee cheung fun", "cheong fun"], ["猪肠粉"], ["rice noodle rolls", "chee cheong fun"], { cat: "dish" }),
  E("yong tau foo", ["yong tau fu", "yong tau hu"], ["酿豆腐"], ["yong tau foo", "stuffed tofu"], { cat: "dish" }),
  E("lo mai kai", ["loh mai kai", "lo mai gai", "pulut ayam"], ["糯米鸡"], ["glutinous rice chicken", "lo mai gai"], { cat: "dish" }),
  E("dim sum", [], ["点心"], ["dim sum"], { cat: "dish" }),
  E("har gow", ["har gau"], ["虾饺"], ["prawn dumpling", "shrimp dumpling"], { cat: "dish" }),
  E("siu mai", ["siew mai"], ["烧卖"], ["siu mai"], { cat: "dish" }),
  E("pau", ["pao", "bao"], ["包子", "包"], ["bun", "steamed bun"], { cat: "dish" }),
  E("bubur", ["congee"], ["粥"], ["porridge", "congee"], { cat: "dish" }),
  E("bubur ikan", [], ["鱼片粥", "鱼粥"], ["fish porridge", "fish congee"], { cat: "dish" }),
  E("nasi campur", ["economy rice", "chap fan", "nasi berlauk"], ["经济饭", "杂饭", "杂菜饭"], ["economy rice", "mixed rice"], { cat: "dish" }),
  E("nasi", [], ["饭", "米饭"], ["rice"], { cat: "dish" }),
  E("nasi putih", ["nasi kosong"], ["白饭"], ["white rice", "plain rice", "steamed rice"], { cat: "dish" }),
  E("nasi goreng", [], ["炒饭"], ["fried rice"], { cat: "dish" }),
  E("mee goreng", ["mi goreng"], ["炒面"], ["fried noodles"], { cat: "dish" }),
  E("bebola ikan", ["fishball", "fish ball"], ["鱼丸"], ["fish ball", "fishball"], { cat: "dish" }),
  E("tauhu", ["tahu", "tau foo"], ["豆腐"], ["tofu", "bean curd"], { cat: "dish" }),
  E("tauhu goreng", ["tahu goreng"], ["炸豆腐", "豆卜"], ["fried tofu"], { cat: "dish" }),
  E("telur kicap", ["telur rebus kicap", "telur lou"], ["卤蛋"], ["braised egg", "soy egg"], { cat: "dish" }),
  E("telur mata", ["telur mata kerbau", "telur goreng"], ["荷包蛋", "煎蛋"], ["fried egg", "sunny side up"], { cat: "dish" }),
  E("telur separuh masak", ["telur setengah masak", "half boiled egg"], ["半生熟蛋", "半熟蛋"], ["half boiled egg", "soft boiled egg"], { cat: "dish" }),
  E("telur dadar", [], ["蛋包", "煎蛋饼", "煎蛋卷"], ["omelette", "omelet"], { cat: "dish" }),
  E("roti bakar", ["roti bakar kaya", "kaya toast"], ["烤面包", "咖椰吐司", "咖椰面包"], ["toast", "kaya toast"], { cat: "dish" }),

  // ---- Malay and mamak dishes
  E("nasi lemak", [], ["椰浆饭"], ["nasi lemak", "coconut rice"], { cat: "dish" }),
  E("nasi kandar", [], ["扁担饭"], ["nasi kandar"], { cat: "dish" }),
  E("nasi kerabu", [], ["蓝花饭"], ["blue rice", "nasi kerabu"], { cat: "dish" }),
  E("nasi dagang", [], [], ["nasi dagang"], { cat: "dish" }),
  E("roti canai", ["roti cane"], ["印度煎饼", "印度飞饼", "煎饼"], ["roti canai", "flatbread"], { cat: "dish" }),
  E("roti kosong", [], ["原味印度煎饼"], ["plain roti"], { cat: "dish" }),
  E("roti telur", [], ["鸡蛋印度煎饼", "蛋印度煎饼"], ["egg roti"], { cat: "dish" }),
  E("roti bawang", [], ["洋葱印度煎饼"], ["onion roti"], { cat: "dish" }),
  E("roti tisu", ["roti tissue"], [], ["tissue roti", "roti tissue"], { cat: "dish" }),
  E("tosai", ["thosai", "dosai"], ["印度薄饼", "多赛"], ["dosa", "thosai"], { cat: "dish" }),
  E("capati", ["chapati"], ["印度薄饼chapati"], ["chapati"], { cat: "dish" }),
  E("murtabak", [], ["印度煎饼murtabak", "馅饼"], ["murtabak", "stuffed roti"], { cat: "dish" }),
  E("Maggi goreng", ["megi goreng", "maggi"], ["炒美极面", "炒maggi"], ["fried maggi", "fried instant noodles"], { cat: "dish" }),
  E("dhal", ["dal", "kuah dhal", "kuah dal"], ["扁豆咖喱", "豆咖喱"], ["dhal", "dal", "lentil curry"], { cat: "dish" }),
  E("satay", ["sate"], ["沙爹", "沙嗲"], ["satay"], { cat: "dish" }),
  E("kuah kacang", ["sos kacang", "kuah sate"], ["花生酱", "沙爹酱"], ["peanut sauce", "satay sauce"], { cat: "dish" }),
  E("ketupat", ["nasi impit"], ["马来粽", "米糕"], ["rice cake", "ketupat"], { cat: "dish" }),
  E("rendang", [], ["仁当"], ["rendang"], { cat: "dish" }),
  E("laksa", [], ["叻沙"], ["laksa"], { cat: "dish" }),
  E("asam laksa", ["laksa Penang", "laksa"], ["亚参叻沙", "槟城叻沙"], ["asam laksa", "penang laksa"], { cat: "dish" }),
  E("curry laksa", ["laksa kari"], ["咖喱叻沙"], ["curry laksa"], { cat: "dish" }),
  E("mee rebus", [], ["马来卤面"], ["mee rebus"], { cat: "dish" }),
  E("soto ayam", [], ["鸡肉汤"], ["soto ayam", "chicken soup"], { cat: "dish" }),
  E("ayam goreng", [], ["炸鸡"], ["fried chicken"], { cat: "dish" }),
  E("ayam penyet", [], ["印尼炸鸡", "压扁鸡"], ["ayam penyet", "smashed chicken"], { cat: "dish" }),
  E("nasi goreng kampung", [], ["甘榜炒饭"], ["village fried rice"], { cat: "dish" }),
  E("cendol", ["chendol"], ["煎蕊"], ["cendol"], { cat: "dish" }),
  E("ais kacang", ["ABC", "air batu campur"], ["红豆冰", "ABC"], ["ais kacang", "shaved ice"], { cat: "dish" }),
  E("kuih", ["kueh"], ["糕点", "娘惹糕"], ["kuih", "local cakes"], { cat: "dish" }),
  E("pisang goreng", ["goreng pisang"], ["炸香蕉"], ["banana fritters", "fried banana"], { cat: "dish" }),
  E("keropok lekor", [], ["鱼饼条"], ["fish crackers", "keropok lekor"], { cat: "dish" }),
  E("otak-otak", ["otak otak"], ["乌达", "乌达乌达"], ["otak-otak", "fish cake"], { cat: "dish" }),
  E("lauk", [], ["配菜", "小菜", "餸"], ["side dish", "dishes"], { cat: "dish" }),

  // ---- meat, seafood, vegetables, condiments
  E("ayam", [], ["鸡", "鸡肉"], ["chicken"], { cat: "meat" }),
  E("peha ayam", ["drumstick", "paha ayam", "ayam peha"], ["鸡腿"], ["drumstick", "chicken thigh", "chicken leg"], { cat: "meat" }),
  E("dada ayam", ["isi dada"], ["鸡胸", "鸡胸肉"], ["chicken breast", "breast meat"], { cat: "meat" }),
  E("kepak ayam", ["sayap ayam"], ["鸡翅", "鸡翼"], ["chicken wing", "wings"], { cat: "meat" }),
  E("kaki ayam", ["ceker ayam"], ["鸡脚", "凤爪"], ["chicken feet"], { cat: "meat" }),
  E("daging lembu", ["daging", "lembu"], ["牛肉", "牛"], ["beef"], { cat: "meat" }),
  E("kambing", ["daging kambing"], ["羊肉", "羊"], ["mutton", "lamb", "goat"], { cat: "meat" }),
  E("itik", ["duck"], ["鸭", "鸭肉"], ["duck"], { cat: "meat" }),
  E("ikan", [], ["鱼"], ["fish"], { cat: "meat" }),
  E("udang", [], ["虾"], ["prawn", "prawns", "shrimp", "shrimps"], { cat: "meat" }),
  E("udang besar", ["udang galah"], ["大虾", "大头虾"], ["big prawns", "king prawns", "tiger prawns"], { cat: "meat" }),
  E("sotong", [], ["苏东", "鱿鱼", "墨鱼"], ["squid", "cuttlefish", "calamari"], { cat: "meat" }),
  E("ketam", [], ["螃蟹", "蟹"], ["crab"], { cat: "meat" }),
  E("kerang", [], ["蚶", "血蚶"], ["cockles"], { cat: "meat" }),
  E("lala", ["kepah"], ["啦啦", "蛤蜊"], ["clams", "lala"], { cat: "meat" }),
  E("tiram", [], ["蚝", "生蚝"], ["oyster", "oysters"], { cat: "meat" }),
  E("telur", [], ["蛋", "鸡蛋"], ["egg", "eggs"], { cat: "meat" }),
  E("sayur", [], ["青菜", "蔬菜", "菜"], ["vegetables", "greens", "veggie"], { cat: "veg" }),
  E("kangkung", [], ["空心菜", "蕹菜", "雍菜"], ["water spinach", "kangkung"], { cat: "veg" }),
  E("sawi", ["choy sum"], ["菜心", "芥菜"], ["mustard greens", "choy sum"], { cat: "veg" }),
  E("kailan", ["kai lan"], ["芥兰"], ["kailan", "chinese broccoli"], { cat: "veg" }),
  E("bayam", [], ["菠菜", "苋菜"], ["spinach"], { cat: "veg" }),
  E("taugeh", ["tauge"], ["豆芽"], ["bean sprouts", "beansprouts"], { cat: "veg" }),
  E("kacang panjang", [], ["长豆", "豆角"], ["long beans"], { cat: "veg" }),
  E("timun", [], ["黄瓜"], ["cucumber"], { cat: "veg" }),
  E("daun bawang", [], ["葱", "青葱"], ["spring onion", "scallion", "green onion"], { cat: "veg" }),
  E("daun ketumbar", [], ["香菜", "芫荽"], ["coriander", "cilantro"], { cat: "veg" }),
  E("bawang besar", ["bawang"], ["洋葱"], ["onion", "onions"], { cat: "veg" }),
  E("bawang merah", ["bawang kecil"], ["红葱", "小葱头"], ["shallot", "shallots", "red onion"], { cat: "veg" }),
  E("bawang putih", [], ["蒜", "蒜头", "大蒜"], ["garlic"], { cat: "veg" }),
  E("halia", [], ["姜"], ["ginger"], { cat: "veg" }),
  E("cili", ["cili padi", "lada"], ["辣椒"], ["chilli", "chili", "chillies"], { cat: "veg" }),
  E("cili padi", [], ["小辣椒", "指天椒"], ["bird's eye chilli", "small chilli"], { cat: "veg" }),
  E("sos cili", ["sambal", "chili sauce"], ["辣椒酱", "辣椒醬"], ["chilli sauce", "chili sauce"], { cat: "condiment" }),
  E("sambal", [], ["参巴", "叁巴"], ["sambal", "chilli paste"], { cat: "condiment" }),
  E("kicap", ["sos kicap"], ["酱油", "豉油"], ["soy sauce"], { cat: "condiment" }),
  E("kicap pekat", ["kicap manis", "kicap hitam"], ["黑酱油", "老抽"], ["dark soy sauce", "sweet soy sauce"], { cat: "condiment" }),
  E("cuka", [], ["醋"], ["vinegar"], { cat: "condiment" }),
  E("garam", [], ["盐"], ["salt"], { cat: "condiment" }),
  E("gula", [], ["糖"], ["sugar"], { cat: "condiment" }),
  E("kari", ["kuah kari"], ["咖喱", "咖哩"], ["curry"], { cat: "condiment" }),
  E("santan", [], ["椰浆"], ["coconut milk"], { cat: "condiment" }),
  E("kacang tanah", ["kacang"], ["花生"], ["peanut", "peanuts", "groundnut"], { cat: "condiment" }),
  E("kaya", [], ["咖椰"], ["kaya", "coconut jam"], { cat: "condiment" }),
  E("mentega", ["butter"], ["牛油"], ["butter"], { cat: "condiment" }),
  E("MSG", ["ajinomoto"], ["味精"], ["msg", "monosodium glutamate"], { cat: "condiment" }),

  // ---- cooking methods (steamed is never boiled)
  E("goreng", [], ["炒", "炸", "煎"], ["fried", "fry", "stir fried", "deep fried"], { cat: "cook" }),
  E("kukus", ["stim"], ["蒸"], ["steamed", "steam"], { cat: "cook" }),
  E("rebus", ["celur"], ["煮", "水煮", "白灼", "烫"], ["boiled", "boil", "blanched"], { cat: "cook" }),
  E("bakar", [], ["烤", "烧烤"], ["grilled", "grill", "barbecued"], { cat: "cook" }),
  E("panggang", [], ["烘", "烧"], ["roasted", "roast", "baked"], { cat: "cook" }),
  E("masak kicap", [], ["酱油煮", "红烧"], ["cooked in soy sauce", "braised"], { cat: "cook" }),
  E("masak lemak", [], ["椰浆煮"], ["cooked in coconut milk"], { cat: "cook" }),
  E("beku", [], ["冷冻", "冰冻"], ["frozen"], { cat: "cook" }),
  E("segar", ["fresh"], ["新鲜"], ["fresh"], { cat: "cook" }),
  E("alah", ["alahan"], ["过敏", "敏感"], ["allergic", "allergy"], { cat: "mod" }),

  // ---- how much / how many (measure words)
  E("pinggan", ["piring"], ["盘", "碟"], ["plate", "plates"], { cat: "measure" }),
  E("mangkuk", [], ["碗"], ["bowl", "bowls"], { cat: "measure" }),
  E("cawan", [], ["杯"], ["cup", "cups"], { cat: "measure" }),
  E("gelas", [], ["玻璃杯"], ["glass", "glasses"], { cat: "measure" }),
  E("cucuk", ["batang"], ["串", "支"], ["skewer", "skewers", "sticks"], { cat: "measure" }),
  E("biji", [], ["粒", "颗"], ["piece", "pieces"], { cat: "measure" }),
  E("ekor", [], ["只", "条"], ["whole"], { cat: "measure" }),
  E("keping", [], ["片", "块", "件"], ["slice", "slices", "pieces of"], { cat: "measure" }),
  E("bungkus", [], ["份打包"], ["pack", "packet"], { cat: "measure" }),
  E("kilo", ["kilogram", "kg"], ["公斤"], ["kilo", "kilogram", "kg"], { cat: "measure" }),
  E("setengah kilo", ["separuh kilo", "setengah kilogram", "separuh kilogram"], ["半公斤", "半公斤的"], ["half kilo", "half a kilo", "half kg"], { cat: "measure" }),
  E("separuh", ["setengah", "half"], ["一半", "半"], ["half"], { cat: "measure" }),
  E("satu set", ["set"], ["一套", "套餐"], ["set", "set meal", "combo"], { cat: "measure" }),
  E("berapa", ["berapa harga", "berapa ringgit"], ["多少钱", "多少"], ["how much", "what price"], { cat: "measure" }),
  E("semua sekali", ["jumlah", "semua"], ["全部", "一共", "总共"], ["total", "altogether", "all"], { cat: "measure" }),

  // ---- taxi, directions, places
  E("belok kiri", ["kiri"], ["左转", "转左", "左边"], ["turn left", "left"], { cat: "taxi" }),
  E("belok kanan", ["kanan"], ["右转", "转右", "右边"], ["turn right", "right"], { cat: "taxi" }),
  E("jalan terus", ["terus", "lurus"], ["直走", "一直走", "直行"], ["go straight", "straight on", "straight"], { cat: "taxi" }),
  E("pusing balik", ["U-turn", "buat U-turn", "patah balik"], ["掉头", "调头", "回转"], ["u-turn", "turn back", "turn around"], { cat: "taxi" }),
  E("berhenti sini", ["berhenti di sini", "stop sini", "turun sini"], ["停这里", "在这里停", "这里停", "这里下车"], ["stop here", "drop me here"], { cat: "taxi" }),
  E("berhenti sekejap", ["tunggu sekejap", "berhenti kejap"], ["停一下", "等一下"], ["stop for a moment", "wait a moment"], { cat: "taxi" }),
  E("lampu isyarat", ["lampu merah", "traffic light"], ["红绿灯", "交通灯"], ["traffic light", "traffic lights"], { cat: "taxi" }),
  E("simpang", ["persimpangan"], ["路口", "十字路口", "交叉口"], ["junction", "intersection", "corner"], { cat: "taxi" }),
  E("bulatan", [], ["圆环", "回旋处"], ["roundabout"], { cat: "taxi" }),
  E("lebuh raya", ["highway"], ["大道", "高速公路", "高速"], ["highway", "expressway"], { cat: "taxi" }),
  E("tol", [], ["收费站", "过路费"], ["toll"], { cat: "taxi" }),
  E("jalan jem", ["jem", "sesak"], ["塞车", "堵车"], ["traffic jam", "jam"], { cat: "taxi" }),
  E("pintu utama", ["pintu masuk utama", "pintu depan", "main entrance"], ["正门", "大门", "正门口"], ["main entrance", "front entrance", "main door"], { cat: "taxi" }),
  E("lobi", [], ["大堂"], ["lobby"], { cat: "taxi" }),
  E("paling cepat", ["paling laju", "jalan paling cepat"], ["最快的路", "最快"], ["fastest way", "fastest route", "quickest"], { cat: "taxi" }),
  E("perlahan sikit", ["slow sikit"], ["慢一点", "开慢点"], ["slow down", "slower"], { cat: "taxi" }),
  E("cepat sikit", ["laju sikit"], ["快一点", "开快点"], ["faster", "hurry"], { cat: "taxi" }),
  E("ikut meter", ["guna meter", "pakai meter"], ["跳表", "按表"], ["use the meter", "by meter"], { cat: "taxi" }),
  E("lapangan terbang", ["airport", "KLIA"], ["机场"], ["airport"], { cat: "taxi" }),
  E("stesen", ["stesen LRT", "stesen MRT"], ["车站", "地铁站", "轻快铁站"], ["station"], { cat: "taxi" }),
  E("hotel", [], ["酒店", "旅馆"], ["hotel"], { cat: "taxi" }),
  E("tandas", ["toilet"], ["厕所", "洗手间"], ["toilet", "restroom", "washroom"], { cat: "taxi" }),
  E("pasar malam", [], ["夜市", "巴刹夜市"], ["night market"], { cat: "taxi" }),
  E("pasar", ["pasar basah"], ["巴刹", "菜市场", "市场"], ["market", "wet market"], { cat: "taxi" }),

  // ---- shopping and paying
  E("boleh kurang", ["kurang sikit", "boleh kurang sikit", "murah sikit"], ["便宜一点", "算便宜", "可以便宜", "少一点钱"], ["cheaper", "discount", "lower the price", "can reduce"], { cat: "shop" }),
  E("harga", [], ["价钱", "价格"], ["price"], { cat: "shop" }),
  E("saiz", ["size"], ["尺码", "大小", "号"], ["size"], { cat: "shop" }),
  E("saiz besar", ["saiz lebih besar", "besar sikit"], ["大一号", "大号", "大一点"], ["bigger size", "larger", "one size up"], { cat: "shop" }),
  E("saiz kecil", ["saiz lebih kecil", "kecil sikit"], ["小一号", "小号", "小一点"], ["smaller size", "smaller", "one size down"], { cat: "shop" }),
  E("warna", [], ["颜色"], ["colour", "color"], { cat: "shop" }),
  E("merah", [], ["红色", "红的"], ["red"], { cat: "shop" }),
  E("hitam", [], ["黑色", "黑的"], ["black"], { cat: "shop" }),
  E("biru", [], ["蓝色", "蓝的"], ["blue"], { cat: "shop" }),
  E("putih", [], ["白色", "白的"], ["white"], { cat: "shop" }),
  E("hijau", [], ["绿色", "绿的"], ["green"], { cat: "shop" }),
  E("kuning", [], ["黄色", "黄的"], ["yellow"], { cat: "shop" }),
  E("ada lagi tak", ["ada stok tak", "ada lain tak"], ["还有吗", "有没有别的", "有货吗"], ["any more", "in stock", "do you have another"], { cat: "shop" }),
  E("cuba", ["try"], ["试穿", "试一下", "试"], ["try on", "try"], { cat: "shop" }),
  E("tukar", [], ["换", "更换"], ["exchange", "change"], { cat: "shop" }),
  E("resit", [], ["收据", "单据"], ["receipt"], { cat: "shop" }),
  E("bayar", [], ["付钱", "付款", "买单", "埋单"], ["pay", "bill", "check please"], { cat: "shop" }),
  E("tunai", ["cash"], ["现金", "现钱"], ["cash"], { cat: "shop" }),
  E("kad", ["kad kredit"], ["刷卡", "信用卡"], ["card", "credit card"], { cat: "shop" }),
  E("e-wallet", ["Touch 'n Go", "TNG", "DuitNow", "QR"], ["电子钱包", "扫码"], ["e-wallet", "qr pay"], { cat: "shop" }),
  E("baki", [], ["找钱", "找零"], ["change", "the change"], { cat: "shop" }),
];

// ---------- matching (same rules as the slang list: Latin forms stand alone as words, Chinese forms match as substrings)
const fold = (s) => String(s).toLowerCase().normalize("NFKC").replace(/['’`]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const CJK = /[㐀-鿿]/;
const contains = (hay, form) => { const f = fold(form); if (!f) return false; return CJK.test(f) ? hay.includes(f) : (" " + hay + " ").includes(" " + f + " "); };

// The entries a request (or transcript) mentions, longest form first, so 云吞面 wins over 面 and 半公斤 over 半.
// Forms that are part of a longer form already found are skipped: 叉烧 does not also add 烧, 鸡腿 does not also add 鸡.
export function findLexicon(text, { max = 30 } = {}) {
  const hay = fold(text);
  if (!hay) return [];
  const forms = [];
  LEXICON.forEach((e, i) => { for (const f of [...e.zh, ...e.en, e.ms, ...e.alt]) if (f) forms.push({ i, f: fold(f) }); });
  forms.sort((a, b) => b.f.length - a.f.length);
  const used = [], out = new Map();
  for (const { i, f } of forms) {
    if (out.has(i) || !f || !contains(hay, f)) continue;
    if (used.some((u) => u.includes(f))) continue; // inside a longer match already taken
    used.push(f);
    out.set(i, { entry: LEXICON[i], form: f });
    if (out.size >= max) break;
  }
  return [...out.values()];
}

// Food words the checker verifies in the Malay (drink, dish, meat, vegetable, condiment, cooking method). Qualifiers, measure words,
// taxi and shop words are hints for the model only: the checker already reads them in its own way.
export const CHECKED_CATS = new Set(["drink", "dish", "meat", "veg", "condiment", "cook"]);

// Does the Malay use the dictionary word (or one of its accepted forms)? Word order may differ ("ais Milo" = "Milo ais").
export function usesWord(malay, entry) {
  const hay = fold(malay);
  return [entry.ms, ...entry.alt].some((f) => contains(hay, f) || (!CJK.test(f) && fold(f).split(" ").every((w) => contains(hay, w))));
}

// "烧肉 → siew yuk" lines for the model, for the entries found in the request
export function glossaryLines(hits) {
  return hits.map((h) => `- ${h.form} → ${h.entry.ms}${h.entry.alt.length ? ` (also OK: ${h.entry.alt.slice(0, 2).join(", ")})` : ""}${h.entry.pork ? " [pork: keep it pork]" : ""}`);
}
