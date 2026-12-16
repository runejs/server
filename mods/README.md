# Mods

Each folder here is a mod (MODS-PLAN.md): `mods/<namespace>/` with a `mod.json`, and `config/`, `hooks/` and `cache/`
as its manifest says it includes. The server loads every mod here, or the ones its config's `mods` lists, in
dependency order, and refuses to start, saying why, when one cannot load. `npm run build` compiles their hooks into
`dist/mods`.

What a mod takes out of a Jagex cache (`cache/`, `imported/`, `imported.json`) is never committed: the importer
reproduces it from the OpenRS2 source. A mod's own work (hooks, configs, spawns, drop tables) is.
