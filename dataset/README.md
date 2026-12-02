# dataset: the places behind the answers

The attractions, restaurants and dishes that cuti2u recommends from. The chatbot may only mention places that exist here (it is told never to invent any).

| Folder / file | Purpose | Details |
|---|---|---|
| `SCHEMA.md` | The data contract: fields, allowed values, honesty rules. **Read this first.** | |
| `raw/` | Hand-edited source files, grouped by region. This is where changes are made. | [raw/README.md](raw/README.md) |
| `tools/` | Scripts that merge, validate and enrich the data. | [tools/README.md](tools/README.md) |
| `out/` | Generated merged files (JSON and CSV) that the app uses. Do not edit by hand. | [out/README.md](out/README.md) |

## Workflow: change the data and get it into the app

```
edit raw/*.json  ->  python -I tools/build.py  ->  (optional) python -I tools/osm_enrich.py
      ->  ../app/scripts/embed.py + make_seed.py  ->  load seed into D1  (see ../app/seed/README.md)
```

1. Edit or add records in `raw/`, following `SCHEMA.md`.
2. From this folder run `python -I tools/build.py`. It merges, validates and writes `out/`. Fix every reported error; the build refuses invalid data.
3. Rebuild the app's seed (`../app/scripts/`) and load it into the database (`../app/seed/README.md`).
4. Run the app's tests, then deploy.

## Scope

All 16 regions (13 states plus Kuala Lumpur, Putrajaya, Labuan). The main tourist hubs (Kuala Lumpur, Penang, Melaka, Johor, Sabah, Sarawak) are the deepest.

## Honesty rules (summary; full text in `SCHEMA.md`)

- Only include places you are confident exist. No invented names or prices.
- **Halal and allergen fields are inferred, not certified.** Never mark a place `jakim_certified` unless you have seen the certificate. Use `unknown` when unsure; the UI shows it as unverified.
- `rating` is always `null` until a real source exists.
- Coordinates are approximate; set `confidence` to match.
- Verification by a person (especially for hub cities) is the biggest open improvement, and the only way to remove the "unverified" labels.
