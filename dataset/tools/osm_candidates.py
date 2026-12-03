"""Find real restaurants (and attraction coordinates) in OpenStreetMap to fill the gaps in app/docs/DATA_GAPS.md.
READ-ONLY: never edits raw/.

Run:  python -I tools/osm_candidates.py
Reads  out/attractions.json, out/restaurants.json
Writes out/osm_candidates.json and ../app/docs/OSM_CANDIDATES.md (a list for a person to review)

Uses OpenStreetMap's Nominatim search (the public Overpass servers were overloaded on 3 Dec 2026). Nominatim's usage policy
allows at most 1 request per second and asks for an identifying User-Agent; every answer is cached in out/osm_cache/, so a rerun
sends nothing that was already fetched.

Targets (decided 3 Dec 2026):
  1. sights with no restaurant within 60 km: named eateries within about 15 km of the sight
  2. vegetarian gaps: eateries with "vegetarian" in their name or tags in states with fewer than 3
  3. thin states (Negeri Sembilan, Pahang): named eateries near the state's existing sights
  4. new attractions without Wikipedia coordinates: the OpenStreetMap point for the place
Halal is never guessed: only an OSM diet:halal tag is reported, and even then never as certified.
Data (c) OpenStreetMap contributors, ODbL.
"""
import json
import math
import os
import re
import time
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "out")
CACHE = os.path.join(OUT, "osm_cache")
DOCS = os.path.join(os.path.dirname(ROOT), "app", "docs")
UA = {"User-Agent": "cuti2u-hackathon-dataset/1.0"}
NOMINATIM = "https://nominatim.openstreetmap.org/search"
EAT_TYPES = {"restaurant", "cafe", "fast_food", "food_court"}
SIGHT_PAD = 0.13  # degrees, about 15 km
PER_TARGET = 6

ZERO_MEAL = ["Taman Negara", "Genting Highlands", "Pulau Tioman", "Fraser's Hill", "Belum-Temengor Rainforest",
             "Danum Valley Conservation Area", "Tabin Wildlife Reserve", "Niah National Park (Niah Caves)", "Batang Ai National Park"]
VEG_STATES = ["KDH", "KTN", "LBN", "NSN", "PLS", "PRK", "TRG"]
THIN = ["NSN", "PHG"]
# new attractions whose Wikipedia article has no coordinates (or no article): search text, rough area (lat, lng) to bound the search
NEW_SIGHTS = {
    "Royal Selangor Visitor Centre": ("Royal Selangor Visitor Centre", (3.19, 101.73)),
    "Sky Mirror (Kuala Selangor)": ("Sky Mirror", (3.33, 101.25)),
    "Cameron Highlands tea plantation (Bharat)": ("Bharat Tea", (4.45, 101.40)),
    "Cameron Highlands strawberry farm": ("strawberry farm", (4.50, 101.39)),
    "Skytropolis Funland": ("Skytropolis", (3.42, 101.79)),
    "Underwater World Langkawi": ("Underwater World Langkawi", (6.29, 99.73)),
    "Tanjung Rhu": ("Tanjung Rhu", (6.45, 99.82)),
    "Gopeng rafting (Kampar River)": ("Gopeng", (4.47, 101.17)),
}
CHAINS = re.compile(r"mcdonald|kfc|pizza hut|domino|burger king|subway|starbucks|marrybrown|texas chicken|a&w|7-eleven|tealive|zus|"
                    r"secret recipe|old ?town|family ?mart|chatime|coolblog|baskin|dunkin|sushi king|kenny rogers|nando|llao|richiamo|"
                    r"tutti frutti|daily ?fresh|mixue|bask bear|kenangan|gigi coffee|mr bean|sharetea|madam kwan|myeongdong topokki", re.I)
# names that tell a visitor nothing (a description, not a name)
GENERIC = re.compile(r"^(local food|drinks?( - food)?|food|restaurant|restoran|cafe|kedai makan|food court|chinese vegetarian restaurant|vegetarian( restaurant)?)$", re.I)
STATE_NAMES = {"KDH": "Kedah", "KTN": "Kelantan", "LBN": "Labuan", "NSN": "Negeri Sembilan", "PLS": "Perlis", "PRK": "Perak", "TRG": "Terengganu", "PHG": "Pahang"}
_last = [0.0]


def hav_km(a, b, c, d):
    p1, p2 = math.radians(a), math.radians(c)
    h = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(d - b) / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))


def nominatim(q, box, key):
    """box = (south, west, north, east). Cached; at most 1 request per second."""
    os.makedirs(CACHE, exist_ok=True)
    cf = os.path.join(CACHE, re.sub(r"[^A-Za-z0-9_-]+", "_", key) + ".json")
    if os.path.exists(cf):
        with open(cf, encoding="utf-8") as f:
            return json.load(f)
    s, w, n, e = box
    url = NOMINATIM + "?" + urllib.parse.urlencode({"q": q, "format": "jsonv2", "extratags": 1, "namedetails": 1, "limit": 50,
                                                    "bounded": 1, "viewbox": f"{w},{n},{e},{s}", "countrycodes": "my"})
    last = None
    for attempt in range(5):
        time.sleep(max(0.0, 1.2 - (time.time() - _last[0])))
        try:
            _last[0] = time.time()
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40) as r:
                els = json.load(r)
            break
        except Exception as ex:  # noqa: BLE001
            last = ex
            time.sleep(5 * (attempt + 1))
    else:
        raise last
    with open(cf, "w", encoding="utf-8") as f:
        json.dump(els, f, ensure_ascii=False)
    print("  fetched", key, len(els), flush=True)
    return els


def box_around(lat, lng, pad):
    return (lat - pad, lng - pad, lat + pad, lng + pad)


def norm(s):
    return re.sub(r"[^a-z0-9]+", " ", re.sub(r"\(.*?\)", "", str(s).lower())).strip()


def to_cand(e, eat_only=True):
    if eat_only and e.get("type") not in EAT_TYPES:
        return None
    t = e.get("extratags") or {}
    nd = e.get("namedetails") or {}
    name = e.get("name") or nd.get("name")
    if not name:
        return None
    veg = t.get("diet:vegetarian") in ("yes", "only") or "vegetarian" in t.get("cuisine", "") or "vegetarian" in name.lower() or "vege" in name.lower()
    richness = sum(1 for k in ("cuisine", "opening_hours", "website", "phone", "contact:phone", "diet:vegetarian", "diet:halal") if k in t)
    return {
        "osm": f"{e.get('osm_type')}/{e.get('osm_id')}", "name": name, "name_zh": nd.get("name:zh"), "amenity": e.get("type"),
        "cuisine": t.get("cuisine"), "lat": round(float(e["lat"]), 5), "lng": round(float(e["lon"]), 5), "opening_hours": t.get("opening_hours"),
        "vegetarian": t.get("diet:vegetarian") or ("yes" if veg else None), "halal_tag": t.get("diet:halal"),
        "address": e.get("display_name", "").split(", Malaysia")[0], "website": t.get("website") or t.get("contact:website"),
        "chain": bool(CHAINS.search(name)) or "brand" in t, "richness": richness, "generic": bool(GENERIC.match(name.strip())),
    }


def in_state(c, st):
    return f", {STATE_NAMES[st]}," in c["address"] + "," or c["address"].endswith(STATE_NAMES[st])


def pick(cands, known, origin=None, n=PER_TARGET):
    seen, out = set(), []
    for c in cands:
        if c is None or c["generic"] or c["osm"] in SHOWN or norm(c["name"]) in known or norm(c["name"]) in seen or len(norm(c["name"])) < 3:
            continue
        seen.add(norm(c["name"]))
        if origin:
            c["dist_km"] = round(hav_km(origin[0], origin[1], c["lat"], c["lng"]), 1)
        out.append(c)
    out.sort(key=lambda c: (c["chain"], -c["richness"], c.get("dist_km", 0)))
    SHOWN.update(c["osm"] for c in out[:n])  # each place is offered once, under the first target that finds it
    return out[:n], len(out)


SHOWN = set()


def main():
    with open(os.path.join(OUT, "attractions.json"), encoding="utf-8") as f:
        att = json.load(f)
    with open(os.path.join(OUT, "restaurants.json"), encoding="utf-8") as f:
        res = json.load(f)
    known = {norm(r["name"]) for r in res}
    name_of = lambda a: a["name"]["en"] if isinstance(a.get("name"), dict) else a.get("name")
    targets = []

    for nm in ZERO_MEAL:
        a = next(x for x in att if name_of(x) == nm)
        box = box_around(a["lat"], a["lng"], SIGHT_PAD)
        els = []
        for q in ("restaurant", "cafe", "food court"):
            els += nominatim(q, box, f"sight_{nm}_{q}")
        got, total = pick([to_cand(e) for e in els], known, (a["lat"], a["lng"]))
        targets.append({"kind": "zero-meal sight", "target": nm, "region": a["region"], "found": total, "candidates": got})

    for st in VEG_STATES:
        # town by town (a whole-state box reaches into the Klang Valley, whose results fill the 50-result limit)
        towns = sorted({(round(x["lat"] / 0.2) * 0.2, round(x["lng"] / 0.2) * 0.2) for x in att + res if x["region"] == st})
        els = []
        for lat, lng in towns:
            els += nominatim("vegetarian", box_around(lat, lng, 0.15), f"vegtown_{st}_{lat:.1f}_{lng:.1f}")
        cands = [c for c in (to_cand(e) for e in els) if c and c["vegetarian"] and in_state(c, st)]
        got, total = pick(cands, known, n=8)
        targets.append({"kind": "vegetarian", "target": st, "region": st, "found": total, "candidates": got})

    for st in THIN:
        sights = [a for a in att if a["region"] == st]
        els = []
        for a in sights:
            els += nominatim("restaurant", box_around(a["lat"], a["lng"], 0.05), f"thin_{st}_{name_of(a)}")
        cands = [c for c in (to_cand(e) for e in els) if c and in_state(c, st)]
        for c in cands:
            d, s = min((hav_km(c["lat"], c["lng"], a["lat"], a["lng"]), name_of(a)) for a in sights)
            c["near"], c["dist_km"] = s, round(d, 1)
        got, total = pick(cands, known, n=10)
        targets.append({"kind": "thin state", "target": st, "region": st, "found": total, "candidates": got})

    places = []
    for label, (q, (lat, lng)) in NEW_SIGHTS.items():
        els = nominatim(q, box_around(lat, lng, 0.25), f"newsight_{label}")
        places.append({"target": label, "query": q, "results": [{**c, "dist_from_area_km": round(hav_km(lat, lng, c["lat"], c["lng"]), 1)}
                                                                 for c in (to_cand(e, eat_only=False) for e in els[:5]) if c]})

    with open(os.path.join(OUT, "osm_candidates.json"), "w", encoding="utf-8") as f:
        json.dump({"restaurants": targets, "attraction_points": places}, f, ensure_ascii=False, indent=1)

    L = ["# OpenStreetMap candidates (for review)", "",
         "Generated by `dataset/tools/osm_candidates.py` (read-only) through OpenStreetMap's Nominatim search. Data (c) OpenStreetMap contributors, ODbL.",
         "Nothing here is in the app yet. Untick anything that looks wrong, closed or not worth recommending.",
         "Halal is never inferred: only an OSM `diet:halal` tag is shown. Vegetarian comes from `diet:vegetarian`, `cuisine` or the place's own name.", ""]
    for t in targets:
        L += [f"## {t['kind']}: {t['target']} ({t['region']}), {t['found']} found, best {len(t['candidates'])} shown", ""]
        if not t["candidates"]:
            L += ["None in OpenStreetMap.", ""]
            continue
        L += ["| Add? | Name | Type | Cuisine | Km | Near | Veg | Halal tag | Hours | OSM |", "|---|---|---|---|---|---|---|---|---|---|"]
        for c in t["candidates"]:
            L.append(f"| [x] | {c['name']}{' (chain)' if c['chain'] else ''} | {c['amenity']} | {c['cuisine'] or ''} | {c.get('dist_km', '')} | {c.get('near', '')} | "
                     f"{c['vegetarian'] or ''} | {c['halal_tag'] or ''} | {c['opening_hours'] or ''} | [{c['osm']}](https://www.openstreetmap.org/{c['osm']}) |")
        L.append("")
    L += ["## Points for new attractions (no coordinates on Wikipedia)", ""]
    for p in places:
        L.append(f"- **{p['target']}** (searched \"{p['query']}\"): " + ("; ".join(f"{r['name']} ({r['amenity']}) {r['lat']}, {r['lng']}" for r in p["results"][:3]) or "not found"))
    L.append("")
    with open(os.path.join(DOCS, "OSM_CANDIDATES.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(L))
    for t in targets:
        print(f"{t['kind']:16} {t['target']:34} found {t['found']:3}  shown {len(t['candidates'])}")
    for p in places:
        print(f"point            {p['target']:34} {p['results'][0]['name'] + ' ' + str(p['results'][0]['lat']) + ',' + str(p['results'][0]['lng']) if p['results'] else 'NOT FOUND'}")


if __name__ == "__main__":
    main()
