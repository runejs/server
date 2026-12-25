# Mods

A mod adds content to the game, or changes it, without touching the server's own files: items, NPCs, objects,
spawns, shops, hooks into the game's events, and cache content the client draws (models, animations, graphics, map
squares, music). This is the format as the server reads it.

- [A mod](#a-mod)
- [The manifest](#the-manifest)
- [Loading](#loading)
- [Keys and namespaces](#keys-and-namespaces)
- [config/](#config)
- [hooks/](#hooks)
- [cache/](#cache)
- [Numbering](#numbering)
- [Sequences and the client](#sequences-and-the-client)
- [Map squares](#map-squares)
- [Music](#music)
- [The importer](#the-importer)
- [Remote mods](#remote-mods)

## A mod

A mod is a folder named by its namespace, `mods/<namespace>/`, holding:

```
mods/<namespace>/
  mod.json          the manifest
  config/           server content as JSON, one folder per kind
  hooks/            TypeScript plugins on the game's events
  cache/            raw cache content the client is served
```

`config/`, `hooks/` and `cache/` are each there exactly when the manifest's `includes` says so. Everything in a
mod is committed with it, including what the importer takes from another cache.

## The manifest

`mod.json`:

```json
{
    "namespace": "gwd",
    "description": "God Wars Dungeon, Bandos",
    "version": "0.1.0",
    "author": "...",
    "depends_on": { "other_mod": "^1.0.0" },
    "collides": ["skill:firemaking"],
    "overrides": ["map:m45_58"],
    "includes": { "configs": true, "hooks": true, "cache": true },
    "requires": { "sequence_format": "newer" }
}
```

| Field | Required | Meaning |
|---|---|---|
| `namespace` | yes | Lower case letters and digits, with `_` or `-` inside; not one the game keeps (`rs`). Must equal the folder's name. |
| `description` | yes | What the mod is. |
| `version` | yes | `1.2.3`. |
| `author` | no | Who made it. |
| `depends_on` | no | Mods this one needs, each with a version range: `1.2.3`, `^1.2.3`, `~1.2.3`, `>=1.2.3` or `*`. |
| `collides` | no | Tags `<kind>:<name>` this mod claims; no other enabled mod may claim the same one. |
| `overrides` | no | Tags of the game's own content this mod replaces; claims like `collides`. Today only map squares, `map:m<x>_<y>`. |
| `includes` | yes | `configs`, `hooks`, `cache`: which of the three folders the mod has. |
| `requires` | no | What the server must offer: `sequence_format: "newer"`, which every mod with sequences needs (see [Sequences and the client](#sequences-and-the-client)). |

Unknown fields are refused.

## Loading

The server loads every mod in its `modsDir` (default `mods`), or only those its config's `mods` lists by
namespace. Leaving a mod out of `mods` disables it.

A mod loads after every mod it depends on; mods with no order between them load by namespace, so the order is the
same everywhere. The server refuses to start, naming every reason at once, when:

- a manifest is malformed, or its folder name is not its namespace, or `includes` disagrees with its folders;
- a dependency is not installed, not enabled, or outside the version range asked for; or dependencies form a cycle;
- two enabled mods claim the same tag (`collides` or `overrides`);
- an enabled mod `requires` what the server does not offer. A mod that is not listed in `mods` but `requires`
  something missing is left out with a line in the log instead;
- a mod brings sequences (`cache/sequences`) without `"requires": { "sequence_format": "newer" }`.

## Keys and namespaces

Everything is named by a key, `<namespace>:<name>`: the game's own content is `rs:`, a mod's is its namespace
(`gwd:general_graardor`). A mod **defines** keys only in its own namespace, and **names** keys only in the game's,
its own and its dependencies' namespaces. Numbers are never written into content: the registries give them (see
[Numbering](#numbering)).

## config/

One folder per kind, each holding any number of `.json` files, read in name order. The formats are the game's own
under `data/config/<kind>`:

| Folder | What |
|---|---|
| `items/` | Items: stats, equipment, presets. An entry with a `cache` block is a new item. |
| `npcs/` | NPCs: combat, skills, drops, animations. An entry with a `cache` block (name, models, size, animations) is a new NPC. |
| `objects/` | Objects (scenery): an entry with a `cache` block is a new object, with its own options. |
| `npc-spawns/` | Where NPCs stand. |
| `item-spawns/` | Items on the ground. |
| `scenery-spawns/` | Objects placed on the map, by key. |
| `shops/` | Shops. |
| `combat-areas/` | `{ "multiway": [{ "name", "x", "y", "width", "height", "level"? }] }`: multi-way combat rectangles of whole 8-tile zones, on one level or, with none, on every level. |
| `bosses/` | Overlays on the game's bosses, e.g. `{ "boss:sir_mordred": { "music": "promises:mars_bringer_of_war" } }` (see [Music](#music)). |

A key appears once across all mods and the game. The one exception: what the importer writes,
`config/<kind>/imported.json`, defines an NPC, item or object from the source cache, and the mod's own file may
name the same key again, without a `cache` block, to add the server's facts (combat, drops, stats) to it.

Configs name cache content by reference: a number names one of the game's own (`7018` only where the game has it), a
key names a mod's (`gwd:general_graardor_attack`), and `rs:<kind>/<number>` names one of the game's in a key's place
(`rs:model/1234`, `rs:sequence/808`, `rs:spotanim/85`, `rs:sound/71`). Sound effects are named so wherever a config
names one: an NPC's `combat.sounds` and its attacks' `sound`, `miss_sound` and `impact_sound`, a weapon's
`attack_sound`, an object's `ambient_sound` and `random_sounds`. Hooks play one by number or key too
(`player.playSound`, `npc.playSound`, `world.playLocationSound`).

The game's own sounds also have Jagex's names, `rs:sound/<name>`: `rs:sound/iron_door_open` is 71,
`rs:sound/goblin_attack` 469 (`data/config/registry/sound-names.json`, built by `npm run sounds:names` from gamevals'
names checked against Lost City 377's synths by their bytes; the few the two disagree on are on its review list,
unnamed). **New content names sounds by key, not number**: a number says nothing of what it is, and a wrong one goes
unseen (a door's "gong" that is `iron_door_open`). Numbers already written stay until their owners edit them;
`npm run sounds:audit` lists each with its name, so a reviewer can spot a wrong one.

## hooks/

`hooks/**/*.plugin.ts`, each with a default export:

```ts
export default {
    pluginId: 'gwd:kill_count',
    hooks: [{ type: 'npc_death', handler: ({ npc, killer }) => { /* ... */ } }],
};
```

Hooks are the game's own action hooks (`npc_init`, `npc_death`, `object_interaction`, `area_enter`, `player_init`,
...), loaded after the game's plugins, in the mods' load order. A `pluginId` is in the mod's namespace. Hooks import
the engine as the game's plugins do (`@engine/...`, `@plugins/...`). `npm run build` compiles every mod's hooks into
`dist/mods/<namespace>/hooks`, which the server loads; the test harness loads them from source.

## cache/

Each file is named by its slug, so its key is `<namespace>:<slug>` in its kind:

| Path | Kind |
|---|---|
| `models/<slug>.dat` | A model, as the cache stores it. |
| `framemaps/<slug>.dat` | A framemap (an animation's skeleton). |
| `frames/<slug>/<file>.dat` | A frame group's frames, by their own file ids. |
| `sequences/<slug>.dat` | An animation sequence, in the newer format (see [Sequences and the client](#sequences-and-the-client)). |
| `spotanims/<slug>.dat` | A graphic (config group 13), naming its model and sequence. |
| `varbits/<slug>.dat`, `varps/<slug>.dat` | Variables (config groups 14 and 16). |
| `sounds/<slug>.dat` | A sound effect (archive 4), in the 435's synth format, which OSRS's are in too: copied, never converted. One the 435 client cannot read to its last byte refuses the mod. |
| `maps/m<x>_<y>.dat`, `maps/l<x>_<y>.dat` | A map square's terrain and objects, unencrypted (see [Map squares](#map-squares)). |
| `music/<slug>.mid`, `music/songs.json` | Songs and jingles (see [Music](#music)). |
| `numbers.json` | `{ <kind>: { <slug>: <number> } }`: the numbers these had in their source, which the files use to name each other. |

Inside the files, content names other content by its source number (a sequence its frame groups and frame sounds, a
graphic its model and sequence, a square its objects); `numbers.json` says which key each number is, and the build rewrites every such
reference to the numbers the registries gave.

## Numbering

Content names things by key; the client and the protocol need numbers. A **registry** per kind says which number
each key has: `data/config/item-registry.json`, `npc-registry.json` and `object-registry.json`, and
`data/config/registry/<kind>.json` for models, frames, framemaps, sequences, songs, jingles, varbits, varps, spot
anims and sounds. Each holds `ids` (key to number), `next_id` (one past the highest number given), and `builds`: for its built
cache group, the digest of each build to its version.

- The game's own content keeps the 435 cache's numbers. Its items and NPCs have keys (`rs:abyssal_whip`), held in
  their registries at those numbers; its objects and raw cache content are named by number (`rs:model/1234`), and
  those registries hold only the keys added after it.
- Numbers are generated, and none is reserved. A new key, whatever adds it (a config, a mod, an import, a running
  server), takes the lowest number no key holds, past the game's own, from its kind's registry; the only end is what
  the wire carries (16-bit items and objects, 8191 NPCs, 2000 varps). A source's own numbers are not kept.
- A number, once given, stays with its key, even when the key is no longer loaded, so a save or a client's cache
  never sees it mean something else. Saves store each item's key with its number and resolve the key on load.
- A running server gives numbers too: to items added live and to quest items (see [LIVE-ITEMS.md](LIVE-ITEMS.md)). It
  keeps them beside the quest canon, and the registry holds them as its own. When a key committed in git holds a
  number the server has already given another key (the commit was made without the server's latest numbers), the
  live key keeps it; the committed key moves to the lowest number free, and the server records the move, and the
  item group it built from it, beside the canon (`registry/<kind>.json`), so it starts though its committed
  registry is read-only. The next writable build after `deploy/host/canon.sh pull` takes the move into the committed
  registry. A writable build warns when the canon in its checkout was never pulled, or not in the last 12 hours.
- Hook declarations name items and objects by key too (`rs:bucket`; `rs:object/1530` for one of the game's own
  objects): a test fails on a number written into one.
- The registries are generated and committed: the assignment is part of the content. A server started with
  `RUNEJS_REGISTRY_READONLY=1` (as in CI and on a deployed server) refuses a key that has no number yet, so new
  content is registered by a writable build and committed with the mod.
- The server builds the cache groups it serves from config (items, NPCs, objects, sequences, graphics, variables,
  songs, map squares). Every configuration a server runs (the deployed server's mods, a developer's) finds its own
  build in `builds` by its digest; a build new to the registry gets a version past every one recorded, so a version
  is never given to two contents, and a client holding an older build is told to restart. A read-only server whose
  build is not recorded refuses to start, naming the settings to run a writable build with.
- So a change to anything the cache is built from (an item, NPC or object config, a mod or its pinned commit in
  `mods.lock.json`, a mod's cache files) must come with the deployed server's build: run a writable build with its
  settings and commit the registries it records. `deploy/host/deploy.sh` checks this before it syncs anything: it
  builds here, read-only, with the host's mods, sequence format and client minimums (`dist/tools/host-build-check.js`),
  and refuses to deploy when a group's build is not recorded, printing the command that records it (the same check
  with `--write`).
- That build is shipped in the image, as `.cache/build`. A server uses a cache it finds there only when everything it was
  made from is the same (the builder's code, the source cache, the groups made from config and their versions, the mods
  with their commits and files, the songs and the soundbank) and every file is as it was written; it says what differs and
  builds its own otherwise (`src/engine/cache/build-stamp.ts`). The deploy checks this on the host, and builds there if
  need be, before the running server stops (`deploy/host/swap.sh`).

## Sequences and the client

Mods' sequences are stored in the newer sequence format (OSRS's, with frame sounds and more than 255 frames).

Config group 12 is always the 435 cache's own sequences, byte for byte, so every 435 client can read every server's
cache. The server's config `sequenceFormat` decides what else it serves:

- `'435'` (the default): group 12 only. A mod with sequences is left out (it `requires` the newer format).
- `'newer'`: also group 64, every sequence in the newer format, file id = sequence id: the 435's re-encoded (the
  same sequences, losslessly) and each mod's at the number the registry gave it. A client that reads the newer
  format takes group 64 in group 12's place when archive 2's reference table lists it; its presence is the marker.
  Such a client says so when it logs in (feature bit 2), and the server turns away one that does not, telling the
  player to get the release client that does.

A mod's sequences go only into group 64, so a mod with any sequence needs `"requires": { "sequence_format": "newer"
}`; the importer writes it whenever it imports one.

## Map squares

A square is `cache/maps/m<x>_<y>.dat` (terrain) with `l<x>_<y>.dat` (objects), unencrypted. One mod owns each
square. Writing a square the game already has needs its tag, `map:m<x>_<y>`, in `overrides`. Objects a square places
are renumbered like any other reference.

## Music

`cache/music/songs.json` lists each song or jingle, `{ "<slug>": { "name": "...", "archive": "song" | "jingle" } }`,
with `<slug>.mid` (a standard MIDI file) beside it; every listed slug needs its file and every file a listing. A
song is keyed `<namespace>:<slug>`. Game content never names a mod's key, so a mod binds its song to a game boss
itself, through `config/bosses/` (`{ "boss:<name>": { "music": "<key>" } }`): with the mod disabled, the boss plays
its own music.

## The importer

`npm run mods:import` takes content out of another Jagex cache (OSRS build 26 today) into a mod:

```
npm run mods:import -- --source <folder> --namespace <ns> --select <selection.json> [--write] [--check]
                       [--mod-dir <folder> | --mods <folder>] [--force] [--source-name <name>]
```

- `<folder>` holds the source as OpenRS2 gives it: `disk/cache/` and `keys.json`.
- `selection.json` names the roots: `squares` (`"44_83"`), `npcs`, `objects`, `items` (source numbers),
  `sequences`, `spotanims` and `sounds` (`{ "<slug>": <source number> }`). The importer follows everything they reach
  (models, animations, frames, framemaps, graphics, variables, the objects a square places, the sounds a sequence's
  frames play) and reports what is new and what the game already has.
- A sound is the game's when the 435 has the same bytes: at the same number it stays that number, under another it
  is moved there. Any other a frame plays is imported as the mod's own, named after the sequence; one the source lacks
  is dropped. Sounds content names by key (a fighter's swing as captured) go in the selection's `sounds`.
- Keys are slugs of names (`general_graardor`, `ork_2`); a root in `sequences`/`spotanims`/`sounds` takes the slug it
  is given. A re-import keeps every key the previous one gave (from `imported.json`), and refuses a root that names an
  already imported number differently.
- `--write` writes the mod: `cache/`, `config/<kind>/imported.json`, `imported.json` (the source's SHA-256s, the
  selection, every key's source number) and a `mod.json` if there is none. It replaces only what an import writes.
- `--check` says whether the mod is exactly what a re-import writes, byte for byte, naming every file that differs
  and every file in an imported folder the import does not write. The import is deterministic.
- The mod is `mods/<namespace>` unless `--mod-dir` names its folder (a clone of the mod's own repository) or
  `--mods` another folder of mods.
- `--force` writes over an import from other source bytes.

The importer gives numbers to nothing: the server's registries do, when it loads the mod.

## Remote mods

A mod can live in its own git repository instead of `mods/`, pinned to one commit of it, as a `package.json` and its
lockfile pin a package.

**The committed lock.** `mods.lock.json`, at the repository's root, pins the git mods this repository's servers use:

```json
{
    "mods": {
        "gwd": {
            "git": "https://github.com/Promises/runejs-godwars-dungeon-plugin.git",
            "ref": "main",
            "commit": "5f290eddc0321505cc741993438a97b30462c366"
        }
    }
}
```

**The server config's `mods`** says which mods a server loads, and can pick from the lock or override it:

- No `mods`: every folder in `mods/` and every mod the lock pins. A pinned mod that is not fetched is left out, saying
  so in the log, rather than stopping the server.
- A list of namespaces, `["promises", "gwd"]`: exactly those, each a folder in `mods/` or, when the lock pins it, the
  lock's commit. A name in both is refused.
- A map, for anything else; it does not read the lock:

  ```json
  "mods": {
      "promises": "local",
      "gwd": { "git": "https://github.com/someone/gwd-fork.git", "ref": "main", "commit": "<full 40-character sha>" }
  }
  ```

An entry, in the lock or a map:

- `"local"` (a map only) is the folder `mods/<namespace>/`.
- `git` is the repository: an ssh URL, an https URL, or `file://` for one on disk.
- `commit` is the lock: a full 40-character sha. What loads is exactly that commit, whatever the branch holds now. A
  short sha, a branch or a tag in `commit` is refused.
- `ref` is the branch or tag the commit was taken from, which `npm run mods:update` follows. Otherwise it is only a
  note.
- `path` names the mod's folder inside the repository when the mod is not the repository's root (`"path":
  "mods/gwd"`). The root is the default.
- The mod's `mod.json` must name the same namespace as its key.
- `server-config.json`'s `modsLockPath` names another lock file, or none with `""`.

**Fetching is part of the build, never of the boot.** `npm run mods:fetch` (and `npm run build`, before it compiles
the mods' hooks) fetches every git mod the config and the lock name, at its locked commit, into
`.cache/mods/<namespace>/<commit>/`, and checks the checkout is exactly that commit with no changes. A commit already
fetched is checked, not fetched again, so a build without network works from `.cache`; `--offline` makes sure nothing
is fetched. A pinned mod the config does not name and that cannot be fetched is left out of the build, saying why; one
the config names stops it. At boot the server only finds each checkout and compares its HEAD with the lock; a mod the
config names that is not fetched, or a checkout at another commit, stops the server with the command to run.
`deploy/host/deploy.sh` fetches the mods the host's own config loads, on the machine that deploys, and ships them in
the image with `mods.lock.json`, so the host runs no git and needs no network for a mod (leave `modsCacheDir` unset on
the host).

**The engine moves on, and a remote mod does not see it.** Its hooks are compiled without a look at their types, so `npm run mods:typecheck`,
after a build, checks every mod of `mods.lock.json` against the engine as it is now. Run it after a change to anything a mod may call;
the merge gate does.

**Updating is a decision, never automatic.** `npm run mods:update -- <namespace>` resolves the entry's `ref` to the
commit it names now and rewrites its `commit`: in the server config when its map names the mod
(`--config <file>` for another config), otherwise in `mods.lock.json`. Then `npm run mods:fetch` fetches it, and the
lock's change is committed like any other.

**Trust.** A mod's hooks are code that runs inside the server, with its rights. Pinning a full sha is the trust
boundary: the code that runs is the code someone read at that commit, and moving the pin is the decision to trust new
code. Read what changed between the old commit and the new before you update.

**Private repositories** use git's own credentials: an ssh URL with the machine's keys, or an https URL with a
credential helper. A user name or token in the URL is refused, so secrets never sit in the config, and git is never
left waiting at a password prompt.

**Working on a git mod locally.** A folder in `mods/` with a git mod's namespace is refused, so the two can never be
confused. Add `"local-override": true` to the entry to load the folder instead while you work on it; the lock stays
as it is.
