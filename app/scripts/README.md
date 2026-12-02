# scripts: build the seed data

Two Python scripts that turn the dataset into SQL that D1 can load. Run them from the `app` folder. Use `python -I` (isolated mode) so a stray file in the folder cannot be imported by accident. Standard library only: nothing to install.

| Script | Input | Output | Needs |
|---|---|---|---|
| `embed.py` | `../dataset/out/*.json` | `../seed/emb.json` (base64 float32 vector per place id, ILMU `bge-m3`, 1024 dimensions) | `ILMU_API_KEY` in the environment and internet |
| `make_seed.py` | `../dataset/out/*.json` and `../seed/emb.json` | `../seed/NN_*.sql` | nothing else |

## Steps

```powershell
# PowerShell (key from the environment, never on the command line)
cd app
$env:ILMU_API_KEY="sk-..."
python -I scripts/embed.py        # about a minute; re-run only when the dataset changes
python -I scripts/make_seed.py
```

Then load the SQL into the database (see `../seed/README.md`).

## Rules

- Never paste the API key into a script, a command or a commit. Read it from the environment.
- If `emb.json` is missing, `make_seed.py` still works but the rows have **no embeddings**, so search falls back to keyword matching and quality drops. Run `embed.py` first.
- The scripts only read the dataset; they never modify `../dataset`. To change the places themselves, edit the raw data and rebuild it as described in `../../dataset/README.md`, then re-run these two steps.
- Keep them idempotent: running twice must give the same files.

### build_map.mjs
Rebuilds `public/map-my.js` and `public/regions.js` from Natural Earth admin-1 (public domain): `node scripts/build_map.mjs path/to/ne_10m_admin_1_states_provinces.geojson` (download it from the natural-earth-vector GitHub repo, `geojson/` folder).
