# Mods

Each folder here is a mod (MODS-PLAN.md): `mods/<namespace>/` with a `mod.json`, and `config/`, `hooks/` and `cache/`
as its manifest says it includes. The server loads every mod here, or the ones its config's `mods` lists, in
dependency order, and refuses to start, saying why, when one cannot load. `npm run build` compiles their hooks into
`dist/mods`.

A mod's `cache/` holds what it adds to the game's cache, each file named by its key's slug and typed by its extension:

```
cache/
  models/<slug>.model
  framemaps/<slug>.framemap
  frames/<slug>/<file>.frame     a frame group, its frames by their file ids
  sequences/<slug>.seq           in the newer sequence format
  music/<slug>.mid               a standard MIDI file, listed in music/songs.json: { "<slug>": { "name", "archive" } }
  maps/m44_83.terrain, maps/l44_83.locs   (M5)
  numbers.json                   { "<kind>": { "<slug>": <source number> } }, kept where free
```

Any other file in those folders (an old `.dat` among them) refuses the boot, naming the extension it should have.
Everything here is committed, what the importer brings from a Jagex cache included (from M6; it is deterministic, so a
re-import gives the same bytes); the soundbank never is. `promises/` holds Sir Mordred's boss theme and its binding
to `boss:sir_mordred`.
