# Mods

Each folder here is a mod (MODS-PLAN.md): `mods/<namespace>/` with a `mod.json`, and `config/`, `hooks/` and `cache/`
as its manifest says it includes. The server loads every mod here, or the ones its config's `mods` lists, in
dependency order, and refuses to start, saying why, when one cannot load. `npm run build` compiles their hooks into
`dist/mods`.

Everything in a mod is committed: its own work (hooks, configs, spawns, drop tables, cache files) and what the
importer takes out of a Jagex cache (the operator's decision 6, MODS-PLAN.md). The importer is deterministic, so a
re-import reproduces the committed bytes. The `.gitignore` lines for the importer's `imported/` and `imported.json`
go at M6, with the importer. The soundbank is never committed.

A mod's `mod.json` may say what a server must offer it: `"requires": { "sequence_format": "newer" }` for sequences
only the newer format holds. A server without it leaves the mod out, saying why in its log, or refuses to start when
its config's `mods` names the mod.

`gwd/` is imported from OSRS build 26 (OpenRS2 cache 352) by `npm run mods:import -- --source <folder> --namespace gwd
--select mods/gwd/selection.json --write`; `--check` instead of `--write` says whether the folder is what a re-import
writes, byte for byte. `imported.json` records the source's SHA-256s and every key's source number.

