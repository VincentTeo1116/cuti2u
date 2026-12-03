"""Turn seed/*.sql into seed/reload/*.sql: a safe way to update the places in a database that is already live.

python -I scripts/reload_places.py [retired_id=replacement_id ...]

Unlike loading schema.sql + seed (which drops tables), this never leaves the site without data and touches no user table:
  - dishes, attractions, restaurants: INSERT OR REPLACE (each row is swapped in place)
  - restaurant_allergen, restaurant_menu: one file each that deletes and re-inserts the whole table (D1 runs a file as one batch)
  - places no longer in the dataset are deleted at the end; for each retired=replacement pair, saved trips are moved to the
    replacement (or the retired entry is dropped if the trip already has the replacement)
Load in order:  for f in seed/reload/*.sql; do npx wrangler d1 execute cuti2u --remote --file="$f"; done
"""
import glob
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEED = os.path.join(ROOT, "seed")
OUT = os.path.join(SEED, "reload")
DATA = os.path.join(os.path.dirname(ROOT), "dataset", "out")
os.makedirs(OUT, exist_ok=True)
for f in glob.glob(os.path.join(OUT, "*.sql")):
    os.remove(f)

files = sorted(glob.glob(os.path.join(SEED, "*.sql")))
if not files:
    sys.exit("no seed/*.sql: run scripts/make_seed.py first")
n = 0


def write(name, text):
    global n
    n += 1
    with open(os.path.join(OUT, f"{n:02d}_{name}.sql"), "w", encoding="utf-8") as fh:
        fh.write(text)


whole = {"restaurant_allergen": [], "restaurant_menu": []}
for f in files:
    table = re.sub(r"^\d+_", "", os.path.basename(f))[:-4]
    text = open(f, encoding="utf-8").read()
    if table in whole:
        whole[table].append(text)
    else:
        write(table, text.replace(f"INSERT INTO {table} VALUES", f"INSERT OR REPLACE INTO {table} VALUES"))
for table, parts in whole.items():
    write(table, f"DELETE FROM {table};\n" + "".join(parts))

keep = {x["id"] for f in ("attractions", "restaurants") for x in json.load(open(os.path.join(DATA, f + ".json"), encoding="utf-8"))}
q = lambda s: "'" + s.replace("'", "''") + "'"
att = sorted(i for i in keep if i.startswith("att-"))
res = sorted(i for i in keep if i.startswith("res-"))
lines = [f"DELETE FROM attractions WHERE id NOT IN ({','.join(map(q, att))});",
         f"DELETE FROM restaurants WHERE id NOT IN ({','.join(map(q, res))});"]
for pair in sys.argv[1:]:
    old, new = pair.split("=")
    typ = "attraction" if old.startswith("att-") else "restaurant"
    lines += [f"DELETE FROM trip_places WHERE place_type = '{typ}' AND place_id = {q(old)} AND trip_id IN (SELECT trip_id FROM trip_places WHERE place_type = '{typ}' AND place_id = {q(new)});",
              f"UPDATE trip_places SET place_id = {q(new)} WHERE place_type = '{typ}' AND place_id = {q(old)};"]
write("cleanup", "\n".join(lines) + "\n")
print(f"wrote {n} files to seed/reload/")
