# tools: build and enrich the dataset

Python scripts, standard library only. Run them **from the `dataset` folder** with `python -I` (isolated mode, so a stray file cannot be imported by accident).

| Script | What it does | Needs internet |
|---|---|---|
| `build.py` | Merges `../raw/*.json` into `../out/{attractions,restaurants,dishes}.json` and `.csv`, and **validates**: region codes, categories, halal values, allergen names, confidence levels, coordinates inside Malaysia, unique ids. Fails with a list of problems. | no |
| `osm_enrich.py` | For each region asks OpenStreetMap (Overpass API) for rail, metro, monorail, tram stations and ferry terminals, then computes the nearest one per place. Writes `../out/osm_transit_report.json`. **Never edits the source data.** | yes |

## Usage

```bash
cd dataset
python -I tools/build.py          # always run after editing raw/
python -I tools/osm_enrich.py     # optional; be polite to the public Overpass servers (one request per region, it already waits between them)
```

## Rules

- `build.py` is the gate: if it fails, do not rebuild the app seed or deploy.
- `osm_enrich.py` is deliberately read-only for the data. Merging its results (transit names, distances, coordinate fixes) is a manual, reviewed step: open the report, accept what is right, and edit `../raw/` yourself.
- Do not hammer the Overpass API; keep the existing delays and fall-back server list.
- If you add a new allowed value (a category, an allergen), add it in `build.py` **and** in `../SCHEMA.md` **and** in the app (`../../app/src/lib/validate.js` for allergens, `nlu.js` for categories), then add a test.
- Keep the scripts free of secrets and absolute paths: they find folders relative to their own location.
