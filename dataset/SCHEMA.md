# Dataset schema (v1)

Three record types. Files are JSON arrays. Trilingual = object `{"en": "...", "ms": "...", "zh": "..."}` (zh = Simplified Chinese).

Region codes: JHR KDH KTN MLK NSN PHG PRK PLS PNG SBH SWK SGR TRG KUL PJY LBN

## Honesty rules (important)
- Only include places you are confident really exist. No invented names.
- Coordinates are best-knowledge approximations (4 decimals). Set `confidence` accordingly.
- `confidence`: "high" (famous, well documented), "medium" (real but details approximate), "low" (unsure; avoid).
- `data_source` is "llm_knowledge_v1" for the first places; the Dec 2026 additions use "wikipedia+wikidata+osm+web_2026-12" (attractions) and "openstreetmap+web_2026-12" (restaurants), with optional `osm` (OpenStreetMap type and id) and `sources` (list of URLs) fields.
- `allergens_unknown: true` (restaurants): the allergens were not checked (no menu known). The menu may be empty, `allergens` must be empty, and the app hides the place from anyone with an allergy filter.
- Earlier note: The OSM script will later overwrite `nearest_transit` and flag coordinate mismatches.
- Never invent ratings. `rating` is always null (to be filled from Google Places or manual survey).
- Never claim a restaurant is JAKIM halal-certified unless you are highly confident. Use `halal_status` values below.

## attraction
```
id                 "att-<region lowercase>-<nnn>"   e.g. att-kul-001
name               trilingual
region             region code
city               string (city/district)
categories         array of: heritage | nature | modern_city | theme_park | beach | religious_cultural | museum_art | shopping | wildlife | adventure | island | market
description        trilingual, 2-3 sentences, what it is + why visit
history_note       string (English), 2-4 sentences: history, architecture, folklore, or significance
lat, lng           number
entry_fee_myr      {"min": number, "max": number}  (0,0 if free; foreigner price as max)
price_tier         0 free | 1 under RM20 | 2 RM20-80 | 3 over RM80
opening_hours      string, e.g. "Daily 9am-10pm" or "24 hours" (approximate)
best_time          string, e.g. "Early morning or sunset"
duration_min       integer typical visit length
setting            indoor | outdoor | mixed
rain_friendly      boolean
family_friendly    boolean
accessible         boolean (wheelchair/elderly manageable)
etiquette          string or null (dress code, shoes off, prayer times, Friday closures)
nearest_transit    {"name": str, "type": "LRT|MRT|Monorail|KTM|BRT|Bus|Ferry|Airport|None", "distance_m": int} or null
tags               array of vibe tags from: quiet, lively, instagrammable, adventurous, relaxing, educational, romantic, budget, luxury, spiritual, sporty, photography, sunset, kids, couples, elderly_friendly, local_life, hidden_gem
nearby_dishes      array of dish slugs worth eating nearby (may be empty)
wiki_url           string or null
confidence         high | medium | low
data_source        "llm_knowledge_v1"
```

## restaurant
```
id                 "res-<region>-<nnn>"
name               string (as signed; not translated)
region, city, lat, lng   as above
cuisine            array of: malay | chinese | indian | western | japanese | korean | thai | nyonya | peranakan | mamak | indigenous | seafood | cafe | dessert | fusion | middle_eastern | vegetarian
venue_type         hawker | kopitiam | mamak | restaurant | cafe | food_court | street_stall | fine_dining | night_market
halal_status       jakim_certified | muslim_owned | pork_free | non_halal | unknown
halal_note         short string, why that status (or null)
price_tier         1 under RM15/pp | 2 RM15-40 | 3 RM40-100 | 4 over RM100
price_range_myr    {"min": number, "max": number}  per person
rating             null
reservation        none | recommended | accepted
opening_hours      string (approximate)
description        trilingual, 1-2 sentences
menu               array of 3-6 items: {"dish": "<dish slug>", "local_name": str, "price_myr": number}
allergens          array (union of menu allergens): peanut | shellfish | fish | egg | dairy | gluten | soy | tree_nut | sesame
vegetarian_options boolean
tags               array of vibe tags (same list as attraction) plus: breakfast, supper, late_night, family, famous, local_favourite
nearest_transit    as above
confidence         high | medium | low
data_source        "llm_knowledge_v1"
```

## dish
```
slug               lowercase-hyphen, e.g. nasi-lemak
name               trilingual (zh may be transliteration + characters, e.g. 椰浆饭)
type               rice | noodle | snack | dessert | drink | soup | curry | grill | bread | seafood | set_meal
origin_region      region code or "national"
description        trilingual, 1-2 sentences, what it tastes like
ingredients        array of strings
allergens          array (peanut|shellfish|fish|egg|dairy|gluten|soy|tree_nut|sesame)
contains_pork      boolean
halal_default      boolean (halal by default as a dish; false if pork/alcohol typical)
vegetarian         boolean
spice_level        0-3
typical_price_myr  {"min": n, "max": n}
tags               array of strings (breakfast, famous, street_food, ...)
```

## Core dish slugs (reuse these exact slugs; they are defined in raw/dishes_core.json)
nasi-lemak, satay, roti-canai, hainanese-chicken-rice, char-siew-rice, nasi-kandar, char-kway-teow, hokkien-mee, bak-kut-teh, laksa-penang-asam, laksa-curry, mee-goreng-mamak, teh-tarik, cendol, rojak-buah, wantan-mee, curry-mee, nasi-campur, ikan-bakar, nasi-goreng-kampung, popiah, ais-kacang, banana-leaf-rice, tandoori-chicken, murtabak, apam-balik, roti-jala, rendang, nasi-kerabu, laksam, ayam-percik, nasi-dagang, keropok-lekor, asam-pedas, cincalok, ayam-pongteh, cendol-melaka, satay-celup, chicken-rice-ball, laksa-sarawak, kolo-mee, sarawak-layered-cake, umai, midin-belacan, hinava, ambuyat, tuaran-mee, sang-nyuk-mee, nasi-ayam-hailam, mee-rebus, lok-lok, yong-tau-foo, dim-sum, prawn-mee, claypot-chicken-rice, fish-head-curry, otak-otak, durian, ice-kacang, soto, bubur-lambuk, nasi-minyak, mee-bandung-muar, lemang, sambal-udang, kuih-muih, roti-bakar-kaya, half-boiled-eggs, kopi-o, milo-dinosaur, bubur-cha-cha, pasembor, nasi-tomato, ikan-patin-tempoyak
