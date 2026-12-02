"""Embed every attraction and restaurant with ILMU bge-m3 -> seed/emb.json {id: base64 float32}.

Usage (key from env, never on the command line):
  PowerShell:  $env:ILMU_API_KEY="sk-..."
  python -I scripts/embed.py
"""
import base64
import json
import os
import struct
import sys
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(os.path.dirname(ROOT), "dataset", "out")
OUT = os.path.join(ROOT, "seed", "emb.json")
BASE = "https://api.ilmu.ai/v1"
MODEL = "bge-m3"
KEY = os.environ.get("ILMU_API_KEY")
if not KEY:
    sys.exit("Set ILMU_API_KEY in the environment first.")


def load(name):
    with open(os.path.join(DATA, name + ".json"), encoding="utf-8") as f:
        return json.load(f)


dishes = {d["slug"]: d for d in load("dishes")}


def att_text(a):
    return " | ".join(filter(None, [
        a["name"]["en"], a["name"]["ms"], a["name"]["zh"], a["region"], a.get("city", ""),
        " ".join(a.get("categories", [])), " ".join(a.get("tags", [])),
        a["description"]["en"], a.get("history_note", "")]))


def res_text(r):
    menu = " ".join(dishes[m["dish"]]["name"]["en"] for m in r.get("menu", []) if m["dish"] in dishes)
    return " | ".join(filter(None, [
        r["name"], r["region"], r.get("city", ""), " ".join(r.get("cuisine", [])), r.get("venue_type", ""),
        r["description"]["en"], r["description"]["zh"], "menu: " + menu, " ".join(r.get("tags", []))]))


items = [(a["id"], att_text(a)) for a in load("attractions")] + [(r["id"], res_text(r)) for r in load("restaurants")]
done = {}
if os.path.exists(OUT):
    done = json.load(open(OUT, encoding="utf-8"))
todo = [(i, t) for i, t in items if i not in done]
print(f"{len(items)} items, {len(todo)} to embed")

for s in range(0, len(todo), 32):
    batch = todo[s:s + 32]
    body = json.dumps({"model": MODEL, "input": [t[:6000] for _, t in batch]}).encode()
    for attempt in range(5):
        try:
            req = urllib.request.Request(BASE + "/embeddings", data=body, headers={
                "Authorization": "Bearer " + KEY, "Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=120) as r:
                data = json.load(r)["data"]
            break
        except Exception as ex:  # noqa: BLE001
            print("retry", attempt, ex)
            time.sleep(5 * (attempt + 1))
    else:
        sys.exit("embedding failed; rerun to resume (progress is saved)")
    for (i, _), d in zip(batch, sorted(data, key=lambda x: x["index"])):
        v = d["embedding"]
        done[i] = base64.b64encode(struct.pack(f"<{len(v)}f", *v)).decode()
    json.dump(done, open(OUT, "w", encoding="utf-8"))
    print(f"embedded {min(s + 32, len(todo))}/{len(todo)}")
print("dim check:", len(base64.b64decode(next(iter(done.values())))) // 4)
