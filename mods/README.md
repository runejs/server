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

## Remote mods

A mod can live in its own git repository instead of this folder, and be pinned to one commit of it, as a
`package.json` and its lockfile pin a package. The server config's `mods` then maps each namespace to where it comes
from:

```json
"mods": {
    "promises": "local",
    "gwd": {
        "git": "https://github.com/Promises/runejs-godwars-dungeon-plugin.git",
        "ref": "main",
        "commit": "5fded5c30980a84580d74b1fa112ecd895c9d6a9"
    }
}
```

- `"local"` is a folder here, `mods/<namespace>/`. Today's form, a list of namespaces, still works and means every
  one is local; with no `mods` at all, every folder here loads.
- `git` is the repository: an ssh URL, an https URL, or `file://` for one on disk.
- `commit` is the lock: a full 40-character sha. What loads is exactly that commit, whatever the branch holds now. A
  short sha, a branch or a tag in `commit` is refused.
- `ref` is the branch or tag the commit was taken from, which `npm run mods:update` follows. Otherwise it is only a
  note.
- `path` names the mod's folder inside the repository when the mod is not the repository's root (`"path":
  "mods/gwd"`). The root is the default.
- The mod's `mod.json` must name the same namespace as its key in `mods`.

**Fetching is part of the build, never of the boot.** `npm run mods:fetch` fetches every git mod the config names, at
its locked commit, into `.cache/mods/<namespace>/<commit>/`, and checks the checkout is exactly that commit with no
changes. A commit already fetched is checked, not fetched again, so a build without network works from `.cache`;
`--offline` makes sure nothing is fetched. `npm run build` compiles the fetched mods' hooks with the rest. At boot the
server only finds each checkout and compares its HEAD with the lock; a mod that is not fetched, or a checkout at
another commit, stops the server with the command to run. `deploy/host/deploy.sh` fetches the mods the host's own
config locks, on the machine that deploys, and ships them in the image, so the host runs no git and needs no
network for a mod (leave `modsCacheDir` unset on the host).

**Updating is a decision, never automatic.** `npm run mods:update -- <namespace>` resolves the entry's `ref` to the
commit it names now and rewrites `commit` in `config/server-config.json` (`--config <file>` for another), then
`npm run mods:fetch` fetches it.

**Trust.** A mod's hooks are code that runs inside the server, with its rights. Pinning a full sha is the trust
boundary: the code that runs is the code someone read at that commit, and moving the pin is the decision to trust new
code. Read what changed between the old commit and the new before you update.

**Private repositories** use git's own credentials: an ssh URL with the machine's keys, or an https URL with a
credential helper. A user name or token in the URL is refused, so secrets never sit in the config, and git is never
left waiting at a password prompt.

**Working on a git mod locally.** A folder here with a git mod's namespace is refused, so the two can never be
confused. Add `"local-override": true` to the entry to load the folder instead while you work on it; the lock stays
as it is.
