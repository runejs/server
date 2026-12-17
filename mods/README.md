# Mods

Each folder here is a mod: `mods/<namespace>/` with a `mod.json`, and `config/`, `hooks/` and `cache/` as its
manifest says it includes. The format is specified in [docs/MODS.md](../docs/MODS.md). A mod can also come from its own git
repository, pinned to a commit: [Remote mods](../docs/MODS.md#remote-mods).

The server loads every mod here, or the ones its config's `mods` lists, in dependency order, and refuses to start,
saying why, when one cannot load. `npm run build` compiles their hooks into `dist/mods`.

Everything in a mod is committed: its own work (hooks, configs, spawns, drop tables, cache files) and what the
importer takes out of a Jagex cache. The importer is deterministic, so a re-import reproduces the committed bytes
(`npm run mods:import -- … --check`). The soundbank is never committed.

A mod plays its songs in places of its own with `config/music-areas/*.json`, in the shape of the game's
`data/config/music/musicAreas.json` (`src/engine/world/sound/music-places.ts`): `planes`, a song for one floor of a map
region, and `areas`, a song in a box or a polygon on one floor or all. A music area plays over a floor's song, and that
over the region's; of two overlapping areas the smaller plays, and of two the same size the later declared (a mod's
over the game's). Songs are named by key: the mod's own, the game's (`rs:<name>`) or a dependency's.

- `promises/`: songs: Sir Mordred's boss theme, bound to the game's boss, and two arrangements of Oppi fjellet.
- The God Wars Dungeon (`gwd`) is not here: it lives in its own repository,
  [Promises/runejs-godwars-dungeon-plugin](https://github.com/Promises/runejs-godwars-dungeon-plugin), pinned in
  `mods.lock.json` at the repository's root ([Remote mods](../docs/MODS.md#remote-mods)). It was imported from OSRS
  build 26 (OpenRS2 cache 352) and needs the newer sequence format; check it against a re-import with
  `npm run mods:import -- --source <folder> --namespace gwd --select <checkout>/selection.json --mod-dir <checkout>
  --check`, where the checkout is a clone of its repository or its fetched folder in `.cache/mods`.
