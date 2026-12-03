# seed: generated SQL for the places

This folder holds **generated** files. They are git-ignored (`*.sql` and `emb.json`) because they are large and reproducible. A fresh clone therefore has only this README: build the files before loading the database.

| Generated file | What |
|---|---|
| `emb.json` | One embedding per place (about 3 MB). Made by `../scripts/embed.py`. |
| `01_dishes.sql` ... `22_restaurant_menu.sql` | `INSERT` statements split into small files so each stays under D1's size limits. Made by `../scripts/make_seed.py`. |

## Build, then load (local)

```powershell
cd app
$env:ILMU_API_KEY="sk-..."
python -I scripts/embed.py
python -I scripts/make_seed.py

npx wrangler d1 execute cuti2u --local --file=schema.sql          # fresh local DB only: this DROPS the place tables
npx wrangler d1 execute cuti2u --local --file=migrations/003_auth_trips.sql
```
```bash
for f in seed/*.sql; do npx wrangler d1 execute cuti2u --local --file="$f"; done
```

## Loading the live database

The live database is already seeded. Only reload it if the dataset changed, and treat it as a deliberate, announced operation:

1. `schema.sql` **drops and recreates** the place tables and also `usage_log` (the usage history), `shares` (live shared links) and `feedback`. Do **not** run it on the live database. Instead write a purpose-made migration or delete and reinsert only the place rows.
2. Load the new `seed/*.sql` files with `--remote`, then run the smoke test in `../README.md`.

## Rules

- Never edit these SQL files by hand: change the dataset or the scripts and regenerate.
- Never commit them (the ignore rule is on purpose). Do commit changes to `../scripts/`.
- Check the result: `npx wrangler d1 execute cuti2u --local --command "SELECT (SELECT COUNT(*) FROM attractions), (SELECT COUNT(*) FROM restaurants)"`.

## Updating places in a live database

`schema.sql` drops the place tables, so never use it on the live database. Instead, after `scripts/make_seed.py`:

```
python -I scripts/reload_places.py [retired_id=replacement_id ...]   # e.g. att-kul-005=att-sgr-001
for f in seed/reload/*.sql; do npx wrangler d1 execute cuti2u --remote --file="$f"; done
```

This swaps places in place, rewrites the allergen and menu tables in one batch each, deletes places no longer in the dataset, and moves saved trips from a retired place to its replacement. No user table is touched otherwise.
