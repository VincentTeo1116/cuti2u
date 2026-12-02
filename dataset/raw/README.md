# raw: the source records

The only place where places are edited by hand. JSON arrays, one file per group of regions. `../tools/build.py` merges them.

| File | Contents |
|---|---|
| `group_A_kul_pjy.part1.json` ... `part3.json` | Kuala Lumpur and Putrajaya (split into parts because it is the largest group) |
| `group_B_png_kdh_pls.json` | Penang, Kedah (incl. Langkawi), Perlis |
| `group_C_mlk_nsn_phg.json` | Melaka, Negeri Sembilan, Pahang |
| `group_D_jhr_sgr.json` | Johor, Selangor |
| `group_E_sbh_lbn.json` | Sabah, Labuan |
| `group_F_swk_prk.json` | Sarawak, Perak |
| `group_G_ktn_trg.json` | Kelantan, Terengganu |
| `dishes_core.json` | Core Malaysian dishes (name, typical allergens, spice level, typical price) |

## How to edit

1. Read `../SCHEMA.md`. IDs look like `att-kul-001` and `res-png-014` (type, lower-case region code, running number) and must be unique.
2. Add or change a record in the right group file. Keep the file valid JSON (a trailing comma breaks it).
3. Run `python -I ../tools/build.py` from the `dataset` folder. Fix everything it reports.
4. Commit the `raw/` change **and** the regenerated `../out/` files together, so they never disagree.

## Rules

- Never delete an ID that users may have saved into a trip: a trip stores only the place id, so removing it shows "Place no longer in our data". Mark a record `confidence: "low"` or fix it instead; delete only when it is truly wrong.
- Do not invent facts. If you do not know a halal status, price or opening hours, say so using the "unknown" values in `SCHEMA.md`.
- A halal claim needs a source. Note the source in `halal_note` when you verify something by hand.
- Keep text trilingual where the schema asks for it (English, Bahasa Melayu, Simplified Chinese).
