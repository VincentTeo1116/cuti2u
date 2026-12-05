"""Map-checked nearest public transport stop for every place, from OpenStreetMap (Overpass API).

Run:   python -I tools/osm_stops.py            fetch (cached) + write out/osm_stops.json and print a summary; changes no data
       python -I tools/osm_stops.py --apply    also write the stops into out/attractions.json and out/restaurants.json
       python -I tools/osm_stops.py --offline  use only the cached Overpass answers in raw/osm_stops/
build.py applies out/osm_stops.json too, so a rebuild keeps these stops.

Why: the stops in the dataset were written by an AI when it was built (e.g. every Melaka heritage sight had "Melaka Sentral, 2.9 km").
Rule (approved 4 Dec 2026): only map-checked stops are kept. For each place, the nearest NAMED bus stop, bus station or rail station
(KTM, ETS, LRT, MRT, Monorail) within 5 km; a ferry terminal only when there is nothing else within 5 km (islands); otherwise none.
Data (c) OpenStreetMap contributors, ODbL: the app must credit OpenStreetMap where these names are shown.
"""
import json
import math
import os
import sys
import time
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "out")
CACHE = os.path.join(ROOT, "raw", "osm_stops")
ENDPOINTS = ["https://overpass-api.de/api/interpreter"]  # the public mirrors were broken on 4 Dec 2026 (missing database), so only the main server
UA = "cuti2u-dataset-tool/1.0 (hackathon travel dataset; one query per state)"
PAD = 0.06       # degrees (~6 km) around a state's places
MAX_M = 5000     # no stop within this: none
GENERIC = {"bus stop", "busstop", "bus-stop", "hentian bas", "perhentian bas", "stop", "bus", "halt", "station", "巴士站", "巴士站点"}


def hav(a, b, c, d):
    r = 6371000
    p1, p2 = math.radians(a), math.radians(c)
    dp, dl = p2 - p1, math.radians(d - b)
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


def kind(tags):
    """The stop type shown to users, or None for things that are not a usable stop."""
    if any(tags.get(k) in ("yes", "disused", "abandoned") for k in ("disused", "abandoned")) or tags.get("railway") in ("disused", "abandoned", "construction", "proposed"):
        return None
    name = (tags.get("name") or "") + " " + (tags.get("network") or "") + " " + (tags.get("operator") or "")
    if tags.get("amenity") == "ferry_terminal":
        return "Ferry"
    if tags.get("railway") in ("station", "halt") or tags.get("public_transport") == "station" and tags.get("train") == "yes":
        if tags.get("station") == "monorail" or tags.get("monorail") == "yes" or "monorail" in name.lower():
            return "Monorail"
        if "MRT" in name:
            return "MRT"
        if "LRT" in name or tags.get("station") in ("light_rail", "subway") or tags.get("light_rail") == "yes" or tags.get("subway") == "yes":
            return "LRT"
        if "ETS" in name or "KTM" in name or "Komuter" in name or tags.get("train") == "yes" or tags.get("railway") in ("station", "halt"):
            return "KTM" if ("KTM" in name or "Komuter" in name or "ETS" in name) else "Rail"
    if tags.get("amenity") == "bus_station":
        return "Bus station"
    if tags.get("highway") == "bus_stop" or (tags.get("public_transport") == "platform" and tags.get("bus") == "yes"):
        return "Bus stop"
    return None


def usable_name(tags):
    n = (tags.get("name:en") or tags.get("name") or "").strip()
    if not n or n.lower() in GENERIC or len(n) < 3:
        return None
    return n[:80]


def query(bbox):
    s, w, n, e = bbox
    b = f"({s},{w},{n},{e})"
    return f"""[out:json][timeout:180];
(
  node["highway"="bus_stop"]["name"]{b};
  node["public_transport"="platform"]["bus"="yes"]["name"]{b};
  node["amenity"="bus_station"]{b}; way["amenity"="bus_station"]{b};
  node["railway"~"^(station|halt)$"]{b};
  node["public_transport"="station"]{b}; way["public_transport"="station"]["railway"]{b};
  node["amenity"="ferry_terminal"]{b}; way["amenity"="ferry_terminal"]{b};
);
out center tags;"""


def fetch(region, bbox, offline=False):
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, region + ".json")
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            return json.load(f)["elements"]
    if offline:
        sys.exit(f"{region}: no cached answer in raw/osm_stops/ (run without --offline)")
    body = urllib.parse.urlencode({"data": query(bbox)}).encode()
    wait = 20
    for attempt in range(14):  # the public server is often at capacity: back off and retry
        ep = ENDPOINTS[attempt % len(ENDPOINTS)]
        try:
            req = urllib.request.Request(ep, data=body, headers={"User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded"})
            with urllib.request.urlopen(req, timeout=240) as r:
                text = r.read().decode("utf-8")
            if not text.lstrip().startswith("{"):
                raise ValueError("not JSON (server busy)")
            data = json.loads(text)
            with open(path, "w", encoding="utf-8") as f:
                json.dump({"region": region, "bbox": bbox, "fetched": time.strftime("%Y-%m-%d"), "source": ep,
                           "licence": "(c) OpenStreetMap contributors, ODbL 1.0", "elements": data.get("elements", [])}, f, ensure_ascii=False)
            print(f"  {region}: {len(data.get('elements', []))} OSM elements from {ep.split('/')[2]}", flush=True)
            time.sleep(5)
            return data.get("elements", [])
        except Exception as e:  # noqa: BLE001
            print(f"  {region}: attempt {attempt + 1} failed on {ep.split('/')[2]} ({str(e)[:60]}); waiting {wait}s", flush=True)
            time.sleep(wait)
            wait = min(wait * 2, 240)
    sys.exit(f"{region}: Overpass unavailable after 14 attempts; rerun later (cached states are kept)")


def stops_from(elements):
    out = []
    for el in elements:
        tags = el.get("tags") or {}
        k, n = kind(tags), usable_name(tags)
        lat = el.get("lat", (el.get("center") or {}).get("lat"))
        lng = el.get("lon", (el.get("center") or {}).get("lon"))
        if k and n and lat is not None and lng is not None:
            out.append({"name": n, "type": k, "lat": lat, "lng": lng, "osm": f"{el['type']}/{el['id']}"})
    return out


def nearest(place, stops):
    best, ferry = None, None
    for s in stops:
        d = hav(place["lat"], place["lng"], s["lat"], s["lng"])
        if d > MAX_M:
            continue
        if s["type"] == "Ferry":
            if not ferry or d < ferry[0]:
                ferry = (d, s)
        elif not best or d < best[0]:
            best = (d, s)
    pick = best or ferry
    if not pick:
        return None
    d, s = pick
    return {"name": s["name"], "type": s["type"], "distance_m": int(round(d / 50.0) * 50) or 50, "source": "osm", "osm": s["osm"]}


def main():
    offline = "--offline" in sys.argv
    files = {"attractions": os.path.join(OUT, "attractions.json"), "restaurants": os.path.join(OUT, "restaurants.json")}
    data = {k: json.load(open(p, encoding="utf-8")) for k, p in files.items()}
    places = [r for rows in data.values() for r in rows if r.get("lat") is not None and r.get("lng") is not None]
    regions = sorted({r["region"] for r in places})
    result, summary = {}, {}
    for reg in regions:
        mine = [r for r in places if r["region"] == reg]
        bbox = [round(min(r["lat"] for r in mine) - PAD, 4), round(min(r["lng"] for r in mine) - PAD, 4),
                round(max(r["lat"] for r in mine) + PAD, 4), round(max(r["lng"] for r in mine) + PAD, 4)]
        stops = stops_from(fetch(reg, bbox, offline))
        s = summary.setdefault(reg, {"places": 0, "before": 0, "after": 0, "walk": 0, "changed": 0, "cleared": 0, "osm_stops": len(stops)})
        for r in mine:
            old = r.get("nearest_transit")
            new = nearest(r, stops)
            result[r["id"]] = new
            s["places"] += 1
            s["before"] += 1 if old else 0
            s["after"] += 1 if new else 0
            s["walk"] += 1 if new and new["distance_m"] <= 1500 else 0
            s["cleared"] += 1 if old and not new else 0
            s["changed"] += 1 if new and (not old or old.get("name") != new["name"]) else 0
    with open(os.path.join(OUT, "osm_stops.json"), "w", encoding="utf-8") as f:
        json.dump({"generated": time.strftime("%Y-%m-%d"), "rule": f"nearest named bus/rail stop within {MAX_M} m; ferry only if nothing else; else null",
                   "licence": "(c) OpenStreetMap contributors, ODbL 1.0", "summary": summary, "stops": result}, f, ensure_ascii=False, indent=1)
    print("state  places  stop before -> after  walkable(<=1.5km)  changed  cleared  (OSM stops in area)")
    for reg, s in summary.items():
        print(f"{reg:5}  {s['places']:6}  {s['before']:11} -> {s['after']:5}  {s['walk']:17}  {s['changed']:7}  {s['cleared']:7}  ({s['osm_stops']})")
    if "--apply" in sys.argv:
        for k, rows in data.items():
            for r in rows:
                if r["id"] in result:
                    r["nearest_transit"] = result[r["id"]]
            with open(files[k], "w", encoding="utf-8") as f:
                json.dump(rows, f, ensure_ascii=False, indent=1)
        print("applied to out/attractions.json and out/restaurants.json")


if __name__ == "__main__":
    main()
