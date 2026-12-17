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

A mod can also come from git instead of this folder (MODS-PLAN.md, M9): the server config's `mods` maps its namespace
to `{ "git": "<url>", "ref": "<branch or tag>", "commit": "<full 40-character sha>" }`, with `"path"` when the mod is a
folder inside the repository rather than its root. The commit is the lock;
`npm run mods:fetch` fetches it into `.cache/mods/<namespace>/<commit>/` and `npm run mods:update -- <namespace>` moves
it to what the ref names now. A git mod's hooks are code that runs in the server: pinning a full sha is the trust
boundary, and moving the pin is the decision to trust new code. A folder here with a git mod's namespace is refused
unless the entry says `"local-override": true`, for working on the mod.
