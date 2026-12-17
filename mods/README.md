# Mods

Each folder here is a mod (MODS-PLAN.md): `mods/<namespace>/` with a `mod.json`, and `config/`, `hooks/` and `cache/`
as its manifest says it includes. The server loads every mod here, or the ones its config's `mods` lists, in
dependency order, and refuses to start, saying why, when one cannot load. `npm run build` compiles their hooks into
`dist/mods`.

Everything in a mod is committed: its own work (hooks, configs, spawns, drop tables, cache files) and what the
importer takes out of a Jagex cache (the operator's decision 6, MODS-PLAN.md). The importer is deterministic, so a
re-import reproduces the committed bytes. The `.gitignore` lines for the importer's `imported/` and `imported.json`
go at M6, with the importer. The soundbank is never committed.

A mod plays its songs in places of its own with `config/music-areas/*.json`, in the shape of the game's
`data/config/music/musicAreas.json` (`src/engine/world/sound/music-places.ts`): `planes`, a song for one floor of a map
region, and `areas`, a song in a box or a polygon on one floor or all. A music area plays over a floor's song, and that
over the region's; of two overlapping areas the smaller plays, and of two the same size the later declared (a mod's
over the game's). Songs are named by key: the mod's own, the game's (`rs:<name>`) or a dependency's.

A mod's `mod.json` may say what a server must offer it: `"requires": { "sequence_format": "newer" }` for sequences
only the newer format holds. A server without it leaves the mod out, saying why in its log, or refuses to start when
its config's `mods` names the mod.

`gwd/` is imported from OSRS build 26 (OpenRS2 cache 352) by `npm run mods:import -- --source <folder> --namespace gwd
--select mods/gwd/selection.json --write`; `--check` instead of `--write` says whether the folder is what a re-import
writes, byte for byte. `imported.json` records the source's SHA-256s and every key's source number.

