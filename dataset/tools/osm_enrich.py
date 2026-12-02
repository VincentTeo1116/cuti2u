"""Verify nearest transit with OpenStreetMap (Overpass API). Run after build.py.

Run:  python -I tools/osm_enrich.py
Reads  out/attractions.json, out/restaurants.json
Writes out/osm_transit_report.json  (never edits the source data automatically)

Method: per region, ONE Overpass request for rail/metro/monorail/tram stations and ferry
terminals inside the padded bounding box of that region's records; nearest station is then
computed locally (haversine). Bus stops are excluded (too many); add them later if needed.
"""
import json
import math
import os
import time
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "out")
ENDPOINTS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]
PAD = 0.15  # degrees (~16 km) around the records of a region
MAX_M = 2000  # ignore stations farther than this


def hav(a, b, c, d):
    r = 6371000
    p1, p2 = math.radians(a), math.radians(c)
    dp, dl = p2 - p1, math.radians(d - b)
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


def kind(tags):
    if tags.get("station") == "subway" or tags.get("subway") == "yes":
        return "MRT/LRT"
    if tags.get("station") == "light_rail" or tags.get("light_rail") == "yes":
        return "LRT"
    if tags.get("station") == "monorail" or tags.get("monorail") == "yes":
        return "Monorail"
    if tags.get("amenity") == "ferry_terminal":
        return "Ferry"
    return "KTM/Rail"


def fetch(bbox):
    s, w, n, e = bbox
    q = f"""[out:json][timeout:60];
(
  node["railway"~"station|halt|tram_stop"]({s},{w},{n},{e});
  node["amenity"="ferry_terminal"]({s},{w},{n},{e});
);
out body;"""
    body = urllib.parse.urlencode({"data": q}).encode()
    last = None
    for attempt in range(6):
        url = ENDPOINTS[attempt % len(ENDPOINTS)]
        try:
            req = urllib.request.Request(url, data=body, headers={"User-Agent": "cuti2u-hackathon-dataset/1.0"})
            with urllib.request.urlopen(req, timeout=90) as r:
                return json.load(r)["elements"]
        except Exception as ex:  # noqa: BLE001
            last = ex
            time.sleep(8 * (attempt + 1))
    raise last


def main():
    with open(os.path.join(OUT, "attractions.json"), encoding="utf-8") as f:
        att = json.load(f)
    with open(os.path.join(OUT, "restaurants.json"), encoding="utf-8") as f:
        res = json.load(f)
    rows = [("attraction", r) for r in att] + [("restaurant", r) for r in res]
    by_region = {}
    for t, r in rows:
        by_region.setdefault(r["region"], []).append((t, r))

    report = []
    for region, items in sorted(by_region.items()):
        lats = [r["lat"] for _, r in items]
        lngs = [r["lng"] for _, r in items]
        bbox = (min(lats) - PAD, min(lngs) - PAD, max(lats) + PAD, max(lngs) + PAD)
        try:
            stations = [e for e in fetch(bbox) if e.get("tags", {}).get("name")]
        except Exception as ex:  # noqa: BLE001
            print(f"{region}: Overpass failed ({ex}); skipping")
            continue
        print(f"{region}: {len(stations)} stations, {len(items)} records")
        for t, r in items:
            best = min(stations, key=lambda s: hav(r["lat"], r["lng"], s["lat"], s["lon"]), default=None)
            osm = None
            if best:
                dist = round(hav(r["lat"], r["lng"], best["lat"], best["lon"]))
                if dist <= MAX_M:
                    osm = {"name": best["tags"]["name"], "type": kind(best["tags"]), "distance_m": dist}
            report.append({"id": r["id"], "type": t, "name": r["name"] if isinstance(r["name"], str) else r["name"]["en"],
                           "llm_nearest_transit": r.get("nearest_transit"), "osm_nearest_transit": osm})
        time.sleep(5)  # be polite to the public Overpass server

    with open(os.path.join(OUT, "osm_transit_report.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    print("wrote out/osm_transit_report.json:", len(report), "rows")


if __name__ == "__main__":
    main()
