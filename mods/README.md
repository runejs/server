# Mods

Each folder here is a mod: `mods/<namespace>/` with a `mod.json`, and `config/`, `hooks/` and `cache/` as its
manifest says it includes. The format is specified in [docs/MODS.md](../docs/MODS.md).

The server loads every mod here, or the ones its config's `mods` lists, in dependency order, and refuses to start,
saying why, when one cannot load. `npm run build` compiles their hooks into `dist/mods`.

Everything in a mod is committed: its own work (hooks, configs, spawns, drop tables, cache files) and what the
importer takes out of a Jagex cache. The importer is deterministic, so a re-import reproduces the committed bytes
(`npm run mods:import -- … --check`). The soundbank is never committed.

- `promises/`: songs: Sir Mordred's boss theme, bound to the game's boss, and two arrangements of Oppi fjellet.
- `gwd/`: the God Wars Dungeon's Bandos stronghold, imported from OSRS build 26 (OpenRS2 cache 352) by
  `npm run mods:import -- --source <folder> --namespace gwd --select mods/gwd/selection.json --write`; it needs the
  newer sequence format. Its own README says what is imported and what is the mod's.
