"""Merge raw/*.json -> out/{attractions,restaurants,dishes}.json + .csv, and validate.

Run:  python -I tools/build.py        (from the dataset folder)
"""
import csv
import glob
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "raw")
OUT = os.path.join(ROOT, "out")
os.makedirs(OUT, exist_ok=True)

REGIONS = set("JHR KDH KTN MLK NSN PHG PRK PLS PNG SBH SWK SGR TRG KUL PJY LBN".split())
ATT_CATS = set("heritage nature modern_city theme_park beach religious_cultural museum_art shopping wildlife adventure island market".split())
HALAL = {"jakim_certified", "muslim_owned", "pork_free", "non_halal", "unknown"}
ALLERGENS = set("peanut shellfish fish egg dairy gluten soy tree_nut sesame".split())
CONF = {"high", "medium", "low"}
# rough Malaysia bounding box
LAT = (0.8, 7.5)
LNG = (99.5, 119.5)

errors, warnings = [], []


def err(msg):
    errors.append(msg)


def warn(msg):
    warnings.append(msg)


def load(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:  # noqa: BLE001
        err(f"{os.path.basename(path)}: cannot parse JSON: {e}")
        return None


attractions, restaurants, dishes = [], [], {}

core = load(os.path.join(RAW, "dishes_core.json"))
for d in core or []:
    dishes[d["slug"]] = d

for p in sorted(glob.glob(os.path.join(RAW, "group_*.json"))):
    data = load(p)
    if not data:
        continue
    attractions += data.get("attractions", [])
    restaurants += data.get("restaurants", [])
    for d in data.get("extra_dishes", []):
        if d["slug"] in dishes:
            warn(f"duplicate dish slug {d['slug']} (kept first)")
        else:
            dishes[d["slug"]] = d


def tri_ok(v):
    return isinstance(v, dict) and all(isinstance(v.get(k), str) and v[k].strip() for k in ("en", "ms", "zh"))


def check_geo(r):
    if not (isinstance(r.get("lat"), (int, float)) and isinstance(r.get("lng"), (int, float))):
        err(f"{r.get('id')}: missing lat/lng")
    elif not (LAT[0] <= r["lat"] <= LAT[1] and LNG[0] <= r["lng"] <= LNG[1]):
        err(f"{r['id']}: coordinates outside Malaysia ({r['lat']},{r['lng']})")


seen = set()
for a in attractions:
    i = a.get("id")
    if i in seen:
        err(f"duplicate id {i}")
    seen.add(i)
    if a.get("region") not in REGIONS:
        err(f"{i}: bad region")
    if not tri_ok(a.get("name")):
        err(f"{i}: name not trilingual")
    if not tri_ok(a.get("description")):
        err(f"{i}: description not trilingual")
    bad = set(a.get("categories", [])) - ATT_CATS
    if bad or not a.get("categories"):
        err(f"{i}: categories {bad or 'empty'}")
    check_geo(a)
    if a.get("confidence") not in CONF:
        err(f"{i}: bad confidence")

for r in restaurants:
    i = r.get("id")
    if i in seen:
        err(f"duplicate id {i}")
    seen.add(i)
    if r.get("region") not in REGIONS:
        err(f"{i}: bad region")
    if r.get("halal_status") not in HALAL:
        err(f"{i}: bad halal_status {r.get('halal_status')}")
    if not tri_ok(r.get("description")):
        err(f"{i}: description not trilingual")
    check_geo(r)
    if r.get("rating") is not None:
        err(f"{i}: rating must be null (do not invent ratings)")
    menu = r.get("menu") or []
    # a listing with no known menu (e.g. from OpenStreetMap) must say so: its allergens are unknown, and the app then hides it
    # from anyone with an allergy filter (seeded as the allergen "unknown")
    if r.get("allergens_unknown") is True:
        if r.get("allergens"):
            err(f"{i}: allergens_unknown but allergens listed")
    elif not menu:
        err(f"{i}: empty menu (set allergens_unknown: true if the menu is genuinely not known)")
    allergens = set()
    pork = False
    for m in menu:
        d = dishes.get(m.get("dish"))
        if not d:
            err(f"{i}: unknown dish slug {m.get('dish')}")
            continue
        allergens |= set(d.get("allergens", []))
        pork = pork or d.get("contains_pork", False)
    declared = set(r.get("allergens", []))
    if declared - ALLERGENS:
        err(f"{i}: bad allergen values {declared - ALLERGENS}")
    # safety check: declared allergens must cover every menu dish allergen
    if allergens - declared and not r.get("allergens_unknown"):  # an "unknown" listing keeps no allergen list: it is hidden from allergy filters instead
        warn(f"{i}: allergens auto-extended with {sorted(allergens - declared)}")
        r["allergens"] = sorted(declared | allergens)
    # consistency: pork on menu but claimed halal-ish
    if pork and r.get("halal_status") in ("jakim_certified", "muslim_owned", "pork_free"):
        err(f"{i}: has pork dish but halal_status={r['halal_status']}")

for s, d in dishes.items():
    if not tri_ok(d.get("name")) or not tri_ok(d.get("description")):
        err(f"dish {s}: not trilingual")
    if set(d.get("allergens", [])) - ALLERGENS:
        err(f"dish {s}: bad allergens")

# map-checked stops (tools/osm_stops.py) replace the AI-written nearest_transit; null = no named stop within 5 km. Kept across rebuilds.
_stops_path = os.path.join(OUT, "osm_stops.json")
if os.path.exists(_stops_path):
    with open(_stops_path, encoding="utf-8") as _f:
        _stops = json.load(_f)["stops"]
    for _r in attractions + restaurants:
        if _r["id"] in _stops:
            _r["nearest_transit"] = _stops[_r["id"]]
        else:
            warn(f"{_r['id']}: no map-checked stop yet (run tools/osm_stops.py)")


# write outputs
def dump(name, rows):
    with open(os.path.join(OUT, name + ".json"), "w", encoding="utf-8") as f:
        json.dump(rows, f, ensure_ascii=False, indent=1)


def flat(row):
    out = {}
    for k, v in row.items():
        if isinstance(v, dict) and set(v) <= {"en", "ms", "zh"} and v:
            for lang, text in v.items():
                out[f"{k}_{lang}"] = text
        elif isinstance(v, (dict, list)):
            out[k] = json.dumps(v, ensure_ascii=False) if isinstance(v, dict) else "|".join(
                json.dumps(x, ensure_ascii=False) if isinstance(x, dict) else str(x) for x in v)
        else:
            out[k] = v
    return out


def dump_csv(name, rows):
    flat_rows = [flat(r) for r in rows]
    cols = []
    for r in flat_rows:
        for k in r:
            if k not in cols:
                cols.append(k)
    with open(os.path.join(OUT, name + ".csv"), "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        w.writerows(flat_rows)


for name, rows in (("attractions", attractions), ("restaurants", restaurants), ("dishes", list(dishes.values()))):
    dump(name, rows)
    dump_csv(name, rows)

# summary
from collections import Counter  # noqa: E402

print("attractions:", len(attractions), "restaurants:", len(restaurants), "dishes:", len(dishes))
print("per region (att/res):")
ca = Counter(a["region"] for a in attractions)
cr = Counter(r["region"] for r in restaurants)
for reg in sorted(REGIONS):
    print(f"  {reg}: {ca.get(reg, 0)}/{cr.get(reg, 0)}")
print(f"{len(warnings)} warnings, {len(errors)} errors")
for w in warnings[:40]:
    print("WARN", w)
for e in errors[:80]:
    print("ERR ", e)
sys.exit(1 if errors else 0)
