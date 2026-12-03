"""Turn dataset/out/*.json (+ seed/emb.json) into seed/NN_*.sql files for `wrangler d1 execute --file`.

python -I scripts/make_seed.py
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(os.path.dirname(ROOT), "dataset", "out")
SEED = os.path.join(ROOT, "seed")
EMB = {}
if os.path.exists(os.path.join(SEED, "emb.json")):
    EMB = json.load(open(os.path.join(SEED, "emb.json"), encoding="utf-8"))
else:
    print("WARNING: no seed/emb.json; rows are loaded without embeddings (run embed.py first)")


def load(n):
    return json.load(open(os.path.join(DATA, n + ".json"), encoding="utf-8"))


def q(v):
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return "1" if v else "0"
    if isinstance(v, (int, float)):
        return repr(v)
    return "'" + str(v).replace("'", "''") + "'"


def pipe(lst):
    return "|" + "|".join(lst) + "|" if lst else ""


def tr(row):
    t = row.get("nearest_transit") or {}
    return t.get("name"), t.get("type"), t.get("distance_m")


stmts = {"attractions": [], "restaurants": [], "restaurant_allergen": [], "dishes": [], "restaurant_menu": []}

for a in load("attractions"):
    fee = a.get("entry_fee_myr") or {}
    n = a["name"]; d = a["description"]
    tn, tt, tm = tr(a)
    stmts["attractions"].append(
        "INSERT INTO attractions VALUES (" + ",".join(q(x) for x in [
            a["id"], a["region"], a.get("city"), n["en"], n["ms"], n["zh"], d["en"], d["ms"], d["zh"],
            a.get("history_note"), pipe(a.get("categories", [])), pipe(a.get("tags", [])), a["lat"], a["lng"],
            fee.get("min"), fee.get("max"), a.get("price_tier"), a.get("opening_hours"), a.get("best_time"),
            a.get("duration_min"), a.get("setting"), a.get("rain_friendly"), a.get("family_friendly"),
            a.get("accessible"), a.get("etiquette"), tn, tt, tm, a.get("confidence"), EMB.get(a["id"])]) + ");")

for r in load("restaurants"):
    d = r["description"]; pr = r.get("price_range_myr") or {}
    tn, tt, tm = tr(r)
    stmts["restaurants"].append(
        "INSERT INTO restaurants VALUES (" + ",".join(q(x) for x in [
            r["id"], r["region"], r.get("city"), r["name"], pipe(r.get("cuisine", [])), r.get("venue_type"),
            r["halal_status"], r.get("halal_note"), r.get("price_tier"), pr.get("min"), pr.get("max"),
            r.get("reservation"), r.get("opening_hours"), d["en"], d["ms"], d["zh"],
            r.get("vegetarian_options"), pipe(r.get("tags", [])), r["lat"], r["lng"], tn, tt, tm,
            r.get("confidence"), EMB.get(r["id"])]) + ");")
    for al in r.get("allergens", []) + (["unknown"] if r.get("allergens_unknown") else []):
        stmts["restaurant_allergen"].append(f"INSERT INTO restaurant_allergen VALUES ({q(r['id'])},{q(al)});")
    for m in r.get("menu", []):
        stmts["restaurant_menu"].append(
            f"INSERT INTO restaurant_menu VALUES ({q(r['id'])},{q(m['dish'])},{q(m.get('local_name'))},{q(m.get('price_myr'))});")

for s in load("dishes"):
    p = s.get("typical_price_myr") or {}
    stmts["dishes"].append("INSERT INTO dishes VALUES (" + ",".join(q(x) for x in [
        s["slug"], s["name"]["en"], s["name"]["ms"], s["name"]["zh"], s.get("type"),
        s["description"]["en"], s["description"]["ms"], s["description"]["zh"],
        ", ".join(s.get("ingredients", [])), pipe(s.get("allergens", [])), s.get("contains_pork"),
        s.get("halal_default"), s.get("vegetarian"), s.get("spice_level"), p.get("min"), p.get("max")]) + ");")

for f in os.listdir(SEED):
    if f.endswith(".sql"):
        os.remove(os.path.join(SEED, f))
n = 0
for table in ("dishes", "attractions", "restaurants", "restaurant_allergen", "restaurant_menu"):
    rows = stmts[table]
    step = 40 if table in ("attractions", "restaurants") else 400
    for i in range(0, len(rows), step):
        n += 1
        with open(os.path.join(SEED, f"{n:02d}_{table}.sql"), "w", encoding="utf-8") as fh:
            fh.write("\n".join(rows[i:i + step]) + "\n")
print(f"wrote {n} seed files;", {k: len(v) for k, v in stmts.items()})
