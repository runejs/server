# Mods plan for RuneJS

Revision 1, 2026-12-16. Plan only: nothing here is built until the coordinator says go. Written by rune-js-cache-data
against `feat/item-data` at `fc92330d` (main `b3ed6112` merged in), with CACHE-DATA-PLAN.md revision 4 as the base it extends.

Inputs, so nobody needs to open them again:

- The operator's issue [runejs/server#264](https://github.com/runejs/server/issues/264), "Plugin overhaul (packaging,
  conflicts, cache)": each plugin a folder with a manifest, hooks, configs (items, NPCs, spawns) and cache files per
  index, which the server adds to the fileserver for clients to update. The manifest describes the plugin, says what
  it includes, what it collides with (`"collides": "skill_1"`) and what it depends on
  (`"depends_on": "item_pack_osrs_180"`). Its comments: replace a skill wholesale (firemaking out, a magic-equipment
  skill in); packet definitions as a plugin (a client revision dropped in); SchauweM: use package.json and npm for the
  metadata and dependencies; Tynarus: split cache loading into a spike; the operator: cache loading is the point of
  the issue; Jameskmonger: per-plugin configs risk everyone defining their own `rs:` keys for the same thing.
- The coordinator's brief (2026-12-16): a mod is `mods/<namespace>/` with a manifest (namespace, description, version,
  depends_on, collides, includes); load order follows depends_on, collisions refuse the boot with a reason; configs per
  mod under its namespace with ids from a per-mod registry range, stable across boots; hooks per mod through the
  existing loader, scoped to the mod; cache data per mod, phases 10 and 11 first, then raw files per index, merged
  into the built cache and served; id ranges per mod and same-group conflicts settled. Worked example: a God Wars
  Dungeon slice (entrance by Trollheim, main cavern, Bandos stronghold with followers and kill count, General Graardor
  and his three bodyguards, his drops).
- rune-js-gpu-render's format probe, `RuneJS/client-gpu-fix-reports/gwd-compat/REPORT.md`, and the coordinator's
  ruling on it: **the GWD source is OSRS build 26 (OpenRS2 cache 352)**. Section 1.3 carries what it found.
- The operator's decisions on the first draft (2026-12-16): **the client adapts to the newer sequence format** rather than
  mod data being converted down, and **keys are primary, ids secondary** for every cache kind a mod brings: content
  names everything by namespaced key, the registry assigns numbers, the importer keeps the source's numbers wherever
  they are free and renumbers only on a real clash.
- rune-js-music's proposal (2026-12-16): songs as data (`data/music/songs.json`, MIDI files), built into archives 6
  and 11; music is one package kind here.

## 1. What exists, and what it constrains

### 1.1 Namespaces already in use

Phase 9b made the first namespaced content: items added live are `<namespace>:<slug>` (promises:hennings_whip),
where the namespace is a mod's (an author or pack, named like a GitHub account), given outright. `isModNamespace` in
`src/engine/config/item-additions.ts` is the one rule: lower case letters and digits, `_` or `-` inside, never at
either end (item files read `___` keys as comments); `rs`, `dq` and the harness's ref kinds (`item`, `npc`, `object`,
`ground`, `widget`, `player`) reserved. A mod's namespace is the same thing: **everything a mod defines is keyed
`<namespace>:…`**, and the game's own content stays `rs:`. That answers Jameskmonger's worry: a mod never defines an
`rs:` key; it uses the game's by reference, and its own under its name.

### 1.2 Ids today, per archive (435 cache, counted 2026-12-16)

| What | Where | 435 has | Id width on the wire or in data | Already taken by plans |
|---|---|---|---|---|
| items | config group 10 | 9932 | u16 | registry 0 - 19999 (counter at 9932), live 20000 - 29999, quest 30000 - 59999, provisional 60000+ |
| NPCs | config group 9 | 5046 | **13 bits in NPC sync (8191)** | dynamic 7000 - 8191 (CACHE-DATA-PLAN 2.2) |
| objects | config group 6 | 19122 | u16 (spawn packets), smart deltas in map l-files | dynamic 40000 - 65534 (CACHE-DATA-PLAN 2.2) |
| sequences | config group 12 | 5108 | u16 | |
| spot anims | config group 13 | 877 | u16 | |
| varbits / varps | config groups 14 / 16 | 2866 / 911 | u16 | |
| frame groups | archive 0 | 1341 (0 - 1340) | frame id = group << 16 \| file: u16 group | |
| framemaps | archive 1 | 1202 | u16 | |
| interfaces | archive 3 | 469 | u16 (widget id << 16 \| child) | |
| maps | archive 5 | 1554 named groups (`m<x>_<y>`, `l<x>_<y>`) | by name; l-files XTEA-keyed (data/config/xteas) | |
| songs / jingles | archives 6 / 11 | 459 (ids to 646) / 232 | u16 | rune-js-music: songs from 700, jingles from 300 |
| models | archive 7 | 19340 (0 - 19339) | u16 in every definition | |

The server builds one group today (items, config group 10) into `.cache/build`, copying everything else from the
source cache; the update server serves the built cache; the client compares reference-table CRCs at login and gets
the stale-cache notice when they differ (phase 2). The client reads reference tables once, at startup, so **any new
group in any archive needs a client restart, not a release**: the stale notice already says so.

### 1.3 What the GWD source needs (rune-js-gpu-render's probe)

From OSRS build 26 (OpenRS2 352), with the 435 client's own decoders:

- **As they are:** NPC, item and object definitions (unknown opcodes only payload-free: object 27, item 65); every
  model; frames and framemaps; the m44_83 / l44_83 terrain and locations; floors (overlays 42, 104 and underlays 58,
  59 are byte-identical to ours).
- **Sequences differ:** opcode 1's frame count is u16 there and u8 in 435, and opcode 13 (frame sounds) is unknown to
  435. The probe's walkers found no other sequence opcode 435 lacks, over all 7081 OSRS 26 sequences. Decision: the
  client reads the newer format (section 4.6), not the data converted down.
- **The real work is ids.** 100 of the map's 108 object models are past our 19339; 99 of its 103 object types are past
  our 19121 (4327 of 4702 placements); Graardor, the Bandos items and their sequences are new; and our cache has an
  unrelated frame group 1124 where GWD's frames live.
- Rejected sources: OSRS build 79 (some models re-encoded in the newer format our decoder cannot read: the chestplate's
  arms 28826/28827, map models 16238/16239), RS build 495 (configs in archives 16, 18 - 20 to repack, objects
  renumbered). OSRS 471 - 474 lack Saradomin's l45_82 key; 468 has no GWD.

So keys, the registries that give them numbers, and the importer that keeps or rewrites those numbers (sections 4
and 5) are the centre of this plan; packaging is the frame around them.

## 2. A mod

```
mods/
  gwd/
    mod.json
    config/
      items/*.json        item configs, keys gwd:…
      npcs/*.json         NPC configs (phase 10), keys gwd:…
      objects/*.json      object configs (phase 11), keys gwd:…
      npc-spawns/*.json   item-spawns/, scenery-spawns.yaml, shops/, bosses/, drops
    hooks/
      *.plugin.ts         content plugins, as src/plugins has them
    cache/                files named by their key's slug; the registries give them numbers (section 4)
      models/general_graardor.dat
      frames/general_graardor/<file>.dat
      framemaps/general_graardor.dat
      sequences/general_graardor_walk.dat
      maps/m44_83.dat, l44_83.dat   a square, both files, unencrypted
      music/<slug>.mid
    imported.json         every key's source number and source cache (section 5.2)
```

`mod.json`:

```json
{
  "namespace": "gwd",
  "description": "God Wars Dungeon: the Bandos stronghold, from OSRS build 26",
  "version": "0.1.0",
  "depends_on": { "promises": "^1.0.0" },
  "collides": ["map:m44_83"],
  "includes": { "configs": true, "hooks": true, "cache": true }
}
```

- `namespace` must equal the folder's name and pass `isModNamespace`.
- `version` is semver; `depends_on` names namespaces with semver ranges.
- `collides` is a list of tags, `<kind>:<name>`. A mod collides with every other enabled mod that lists a tag it
  lists (the issue's `skill_1` is `skill:firemaking`). Tags the loader derives itself are added: every map square a
  mod writes (`map:m44_83`), every native group or key it overrides (section 4.4).
- `includes` is checked, not trusted: a mod that says no hooks and has a hooks folder is refused, and the other way.
- **npm and package.json (SchauweM's point).** Not now: dependencies here are between content packs that share a
  namespace space, an id ledger and one built cache, which npm does not know about, and a mod is not a JS package
  unless it has hooks. A mod may carry a package.json for its hooks' own dependencies later; mod.json stays the
  server's contract. Open question 1.

Which mods load: `serverConfig.mods`, a list of namespaces (absent: every folder under `mods/`); a listed mod that is
missing refuses the boot. Disabling is leaving it out (issue #226's ask), never deleting it. A mod may also come from
a git repository pinned to a commit instead of a folder: M9.

## 3. Loading and order

At boot, before item configs load:

1. Read every enabled `mods/<ns>/mod.json`; validate it (zod schema, errors with the file and field).
2. Order by `depends_on` (topological, ties by namespace for a stable order). Refuse, with the reason, on: a missing
   dependency, a version outside the range, a cycle (naming it), two mods sharing a `collides` tag (naming both and
   the tag), a mod defining a key outside its namespace.
3. Configs: each loader (items, NPCs, objects, spawns, shops, bosses, drops) takes the native folder and then each
   mod's folder in order. A mod may refer to `rs:` keys and to the keys of mods it depends on, never to others'
   (an undeclared reference is an error naming the key and the missing dependency).
4. Hooks: compiled with the rest (`swc mods -d dist/mods`), loaded through `loadPluginFiles` from
   `dist/mods/<ns>/hooks`. A mod's pluginIds are prefixed `<ns>:`; a mod gets a small context
   (`mod.key('graardor')` gives `gwd:graardor`, `mod.id(...)` its id) so its code never spells another namespace. A
   disabled mod's hooks are never required.
5. Cache: section 4, at the build.

## 4. Ids, the build and conflicts

### 4.1 Keys first: a registry per kind

Items already work this way: content names `rs:bronze_dagger`, and `data/config/item-registry.json` says which number
that is, once and for good. This plan gives every cache kind a mod brings the same shape:

| Kind | Registry | Native keys | Native numbers |
|---|---|---|---|
| items | data/config/item-registry.json (as now) | `rs:` from the item configs | 0 - 9931, counter on from 9932 |
| NPCs | data/config/registry/npcs.json (phase 10) | `rs:` from the NPC configs (`rs:alkharid_gem_trader` is 540 today) | 0 - 5045 |
| objects | data/config/registry/objects.json (phase 11) | `rs:` from object configs, where content names one | 0 - 19121 |
| models | data/config/registry/models.json | none: a native model is named by its number, `rs:model/1234` | 0 - 19339 |
| frame groups | data/config/registry/frames.json | `rs:frames/1124` | 0 - 1340 |
| framemaps | data/config/registry/framemaps.json | `rs:framemap/1003` | 0 - 1201 |
| sequences | data/config/registry/sequences.json | `rs:sequence/808` | 0 - 5107 |
| (later) spot anims, varbits, varps, interfaces, songs | the same | | |

- A registry file is `{ "ids": { "<key>": <number> } }` for keys outside the native range, plus each kind's
  `versions`/`hash` for the build (4.3). Native numbers are implicit: `rs:model/1234` is 1234, so 19340 native models
  need no entries.
- Keys are kind-scoped: `gwd:general_graardor` the NPC and `gwd:general_graardor` the model (its body) are different
  entries in different files. Within a kind a key is the mod's namespace and a snake-case slug.
- **A key, once given a number, keeps it**, and **a number, once given, is never given to another key**, even after
  the key's mod is removed: saves, maps and other mods hold numbers. Written by a Mac's boot or the importer, committed,
  read-only on the host and in CI (as the item registry).
- **Numbers come from the source where they are free.** A mod's import proposes each thing's source number; the
  registry gives it that number when no native thing and no registered key has it, and otherwise the next free number
  above the kind's native range and every registered number. "Free" includes the dynamic ranges kept for live and
  quest content (items 20000+, NPCs 7000+, objects 40000+): a source number inside one is a clash too.
- The item registry's counter skips numbers a mod's item took (Bandos chestplate keeps 11832, so a native item added
  later never gets 11832).
- Content never spells a number: configs, hooks, spawns and drops name keys (`gwd:general_graardor`,
  `gwd:bandos_chestplate`), resolved through the registry, as `gameId('rs:…')` resolves items today.

### 4.2 GWD through the registries (from the probe's ids)

| Thing | Key | Source number (OSRS 26) | Ours | Why |
|---|---|---|---|---|
| General Graardor (NPC) | gwd:general_graardor | 6458 | 6458 | free (ours end at 5045; dynamic starts 7000) |
| his body models | gwd:general_graardor, gwd:general_graardor_2 | 27660, 27665 | same | free (ours end at 19339) |
| stand / walk / attack | gwd:general_graardor_stand, …_walk, …_attack | 7017, 7016, 7018 | same | free (ours end at 5107) |
| his frames | gwd:general_graardor | group 1124 | **1341** | clash: our group 1124 is something else |
| framemap | gwd:general_graardor | 1003 | **1202** | clash: ours has a 1003 |
| Bandos chestplate | gwd:bandos_chestplate | 11832 | 11832 | free in the item registry |
| its models | gwd:bandos_chestplate, …_male, …_male_2, … | 28042, 27636, 27630, … | same | free |
| the Big door | gwd:big_door | 26461 | 26461 | free (ours end at 19121; dynamic from 40000) |
| the 100 map models past ours | gwd:<object>_<n> | 19340+ | same | free |
| the 8 map models byte-identical to ours | rs:model/<n> | | ours | not imported |
| object 85 (differs from ours) | gwd:<name> | 85 | **next free object** | clash: our 85 is another object |

Only the clashes renumber, and only references to those are rewritten (4.5). Everything else goes in under its own
number.

### 4.3 The build

`buildCache` grows from one part (items) to one part per kind, each with its hash and version in its registry, as
items have now and as rune-js-music is adding for songs: the build is skipped only when every part's hash matches. A
mod's configs are encoded by the codecs (items now, NPCs and objects in phases 10 and 11) and its raw files (models,
frames, framemaps, sequences, maps) are written into their archives under their registered numbers, after the
rewriting in 4.5. Every changed group's version moves, so clients started earlier get the stale notice once. Read-only
on the host: a mod is built on a Mac and its registries committed, as items are.

### 4.4 Same-group conflicts

- Numbered groups never collide: the registry gives each key a number no other key has, so a mod's raw file is
  written into a group no other mod and no native data has.
- **Map squares are named, not numbered**, so they can collide: writing `m44_83` / `l44_83` makes the mod own that
  square (the derived tag `map:m44_83`). Two enabled mods owning a square refuse the boot. Overwriting a square the
  435 cache already has is allowed only when the mod lists it as `overrides: ["map:m45_58"]` in mod.json (a mod that
  carves an entrance into Trollheim's landscape), and that tag collides as well.
- A mod changing a native item, NPC or object does it as a live edit does, by an overlay on the `rs:` key
  (`overrides` in its config), never by writing the native group; two mods overlaying the same key collide.
- XTEA (as built, M5): a mod's l-files are stored unencrypted, the importer decrypting what it takes with the source's
  keys, so there is no `keys.json`. The server drops the key of every square a mod owns and sends zeros, which the
  client reads as plain; the server reads the squares from the cache it built.

### 4.5 Rewriting references, and only on a clash

When the registry gives a thing a number other than its source's, every reference to it inside the imported data is
rewritten, and nothing else is touched:

| Reference | Where it is | How it is rewritten |
|---|---|---|
| model ids | NPC, object and item definitions | by the codecs: definitions are configs naming model keys, encoded with the registered numbers |
| sequence ids | NPC definitions (stand, walk, turns), object definitions (idle) | the same |
| object ids | object and NPC transforms; map l-files | transforms by the codecs; l-files re-encoded (smart deltas, ids sorted) by an l-file rewriter |
| NPC ids | NPC transforms | by the codecs |
| frame ids (group << 16 \| file) | sequences | a sequence rewriter changes the group part |
| framemap id | the header of each frame file | a frame rewriter |
| floor ids | map m-files | none expected: GWD's floors are byte-identical to ours; a differing floor is a clash the importer refuses until floors are a kind |

Each rewriter has a round-trip test over every file of its kind in the 435 cache (decode, rewrite to the same
numbers, encode: identical bytes), as the item codec has over all 9932 items.

### 4.6 Sequences in the newer format

The operator's decision: the client reads the newer sequence format, and the data is not converted down.

- **Client** (a step for rune-js-gpu-render once this plan is approved): the sequence decoder reads opcode 1's frame
  count as a u16 and decodes and keeps opcode 13 (frame sounds); the walkers found no other opcode OSRS 26 has and
  435 lacks. Playing frame sounds is a later choice; decoding them is required, as the next opcode follows them.
- **Build:** sequences become a part the server builds, as items are: config group 12 encoded from data. The build
  re-encodes all 5108 of 435's own sequences in the new format, losslessly (a round trip over all of them: decode the
  435 format, encode the new, decode again, every field equal), and mods' sequences go in as their source has them.
  The group's version moves once.
- **Gate:** a client that reads the old format would read every sequence wrongly from the rebuilt group and draw no
  animated NPC (the probe's result in reverse). So the release with the new decoder must ship with the build, and the
  server turns away a client without it, as it does for the definitions feature: a new client feature bit, and the
  version check's notice.

## 5. The importer

`npm run mods -- import <source cache> --namespace gwd --select <selection.json>`: takes content out of another cache
into a mod folder, names it, registers it, and writes it with only the clashing references rewritten.

### 5.1 Selection and closure

The selection names roots: map squares (`m44_83`), NPC ids, item ids, object ids. The importer follows every
reference from them until nothing new is found:

| From | References followed |
|---|---|
| map l-file | object ids (every placement) |
| map m-file | floor ids (overlays, underlays): must be byte-identical to ours |
| object definition | models; the idle sequence; transforms (varbit or varp, and the object ids they switch to) |
| NPC definition | models, chathead models; stand, walk and turn sequences; transforms (varbit or varp, NPC ids) |
| item definition | inventory, worn and chathead models; note template and noted id; stack ids |
| sequence | frame ids (group << 16 \| file) |
| frame file | its framemap id |

Each referenced thing is compared with ours at the same number: byte-identical is ours (`rs:model/<n>`) and not
imported (8 of the map's 108 models); anything else is imported.

### 5.2 Naming

Keys come from the source where it names things: NPCs, items and objects by their definition's name
(`gwd:general_graardor`, `gwd:bandos_chestplate`, `gwd:big_door`), with a number suffix for repeats. Unnamed kinds
take their first user's key and a role: models (`gwd:general_graardor`, `…_2`), sequences (`gwd:general_graardor_walk`
from the NPC's walk slot), frames and framemaps (from their first sequence). `imported.json` records every key's
source number and source cache, which is both provenance and the way to import a later version of the same content
onto the same keys.

### 5.3 Checks before anything is written

- Every imported definition decodes with our codecs opcode by opcode. Payload-free opcodes we lack (object 27, item
  65) are kept as unknown-but-harmless and listed with their meaning (object 27: interact/clip type 1, which the
  server's pathing may want); an unknown opcode with a payload refuses the import, naming the definition.
- Every model decodes with our model decoder (OSRS 26's all do; a newer-format model refuses the import).
- The counts per kind, the clashes and what each was renumbered to, and every reference that left the selection (a
  model a GWD object shares with something outside it) are printed for a person to read before the mod is committed.
- After rewriting, every reference resolves, and the files decode with the client's own decoders, as the probe did
  (its tools are the start of this check).

## 6. The worked example: a God Wars Dungeon slice

Namespace `gwd` (the operator's call; promises is theirs, and the slice may live under it instead). Source: OSRS
build 26, cache 352. Era: GWD is 2007 content in a late-2006 world, on purpose.

- **Entrance by Trollheim.** The hole (with a rope, as in OSRS) spawned on the 435 Trollheim landscape as a scenery
  spawn, not a map override, so no native square is owned. Climbing down lands at the dungeon's entry point.
- **The main cavern and the Bandos stronghold.** The map squares that hold the entry point, the path through the
  cavern, and Graardor's stronghold. The probe decoded m44_83 / l44_83 (the stronghold); the entry point's square
  (likely 45_82, keyed in 352 per the coordinator's check of 471 - 474) is decoded the same way by the importer
  before the plan is final. The other gods' wings stay walled off.
- **Followers and kill count.** Bandos followers (goblins, hobgoblins, ogres, jogres, orks, cyclopes as OSRS 26 has
  them) as NPC configs with combat from the wiki; killing one adds Bandos kill count, kept in the player's save;
  40 opens the Big door (objects 26461/26503 in the source); leaving the dungeon resets it. The count is shown on an
  overlay: first an existing 435 walkable interface with text children, so interfaces need not be imported for the
  slice (open question 4).
- **General Graardor and his bodyguards** (Sergeant Strongstack, Steelwill, Grimspike): stats, attacks, Graardor's
  ranged smash on every player in the room, respawns, through the boss encounter system (data/config/bosses), with
  the 2008 wiki as the source of numbers and 2004scape having none to check against.
- **Drops:** Bandos chestplate, tassets, boots and hilt as `gwd:` items with their models and wiki stats, on
  Graardor's drop table with wiki rates (the hilt as an item only, no godsword yet).

Exit for the slice: a scene that walks in by the hole, kills followers to 40, opens the door, fights Graardor with the
bodyguards, and picks up a drop; the client draws every imported model and plays every sequence (the probe's check,
in a scene); the stale notice fires once for a client started before the mod, and never again after.

## 7. Phases

| Phase | What | Exit |
|---|---|---|
| M1 (built) | Packages: mod.json, enable list, order, collisions, namespaced configs for items, spawns, shops; hooks per mod | two small mods, one depending on the other; every refusal in section 3 with its message; a scene with a mod's item and hook |
| M2 = CACHE-DATA 10 (built) | NPCs as data: config with a cache block, codec, built group 9, the NPC registry | round trip over all 5046 NPCs; id shuffle test; a boss with its own name |
| M3 = CACHE-DATA 11 (built) | Objects as data, and varbits/varps for transforms | round trip over all 19122 objects; a quest prop with its own options |
| M4 (built) | Registries per kind (keys first); raw files: models, frames, framemaps; sequences as a built part in the new format (with rune-js-gpu-render's client step and its gate); per-part build and versions; the rewriters | the round trip over all 5108 sequences; rewriter round trips over the 435 cache; a mod's model, frames and sequence on an NPC in a scene; an old client turned away |
| M5 (built) | Maps: named groups, keys, region serving, square ownership | a mod's square walked in a scene; two owning mods refused |
| M6 (built) | The importer | GWD's closure from OSRS 26 imported with keys; only the clashes renumbered (frames 1124, framemap 1003, object 85, and any others it finds); every file decodes; provenance written |
| M7 (built) | The GWD slice | section 6's scene |
| M9 (built) | Mods from git: a namespace pinned to a repository's commit, fetched at build time | a mod served from a local bare repository loads by commit; a wrong commit, a namespace mismatch, a changed checkout refused; the lock moved by its ref |

**The data file budget** (coordinator, 2026-12-16): the client refuses a main_file_cache.dat2 over 52,428,800 bytes
(Signlink), and the build refuses to write one (since the soundbank). With the operator's soundbank (35 groups) the
host's is about 46.5 MB, so mods' cache data has about 6 MB. Measured on a build without the soundbank: 30.46 MB for
21.6 MB of stored files; the difference is the format's 520-byte sectors rounding up each of 28,636 files, and only
0.23 MB is space a replaced group left behind, so compacting the file would win almost nothing. The GWD slice (about a
hundred models, a frame group, a few definitions) fits; past it, the lever is the client's cap, a constant raised in a
client release with the server's version check, not the server. M4 adds the build's figure per mod to its log, so a
mod's cost is visible before it ships.

Music joins at M4 as one more kind, from rune-js-music's step. When songs become a mod kind, the Mordred theme moves
to mods/promises/. Native content never names a mod's key (a native boss naming a mod's song would refuse to load with
the mod disabled), so the mod supplies the binding: an overlay on the native boss key (`boss:sir_mordred` → its song),
the same mechanism as a mod overriding a native item. The mod owns both the song and its use; with the mod off, the boss
plays its native music (coordinator, 2026-12-16, from rune-js-music's MUSIC-PLAN.md "Future"). A mod's own instrument
presets in an archive 14 bank of their own come later. Interfaces, spot anims and sounds come when a mod
needs them.

### As built: M1 (packages)

- `src/engine/mods/manifest.ts` reads and checks every `mod.json` (zod), and orders and refuses as section 3 says,
  every reason at once (`ModError`). Versions and ranges are a small module of our own (`1.2.3`, `^`, `~`, `>=`,
  `*`), not a dependency on npm's semver, which the server only has transitively.
- Configs: items (with presets), item spawns, NPC spawns and shops from each mod's `config/`, after the game's, with
  the key checks of section 3 (`src/engine/mods/content.ts`). Phase 10/11's NPCs and objects join in M2 and M3.
- Hooks: `npm run build` ends with `node dist/tools/mods-build.js`, which compiles `mods/<ns>/hooks/**.ts` into
  `dist/mods/<ns>/hooks` as if they sat there already, so their `@engine/…` imports resolve to the compiled engine
  (swc rewrites aliases relative to the file). A server running from source (jest) loads a mod's `.plugin.ts`
  directly, so its hooks share the server's modules. A mod's plugin ids must be in its namespace. `tsc` checks mods'
  hooks with the server.
- The engine runs only the highest-priority hook for an action unless it says `multi`: a mod's hook for an option the
  game already handles (Drop) never runs. Mod authors hook their own items' own options, or mark `multi`.
- The `mod.key(...)` context of section 3 is not built: hooks name their keys outright (`findItem('gwd:…')`), and the
  namespace check on plugin ids is what keeps them apart. Built when a mod needs it.
- Deploy: the host image copies `mods/` (manifests, configs and the importer's cache data); `deploy.sh` syncs it.
  `.gitignore` keeps `mods/*/cache/`, `mods/*/imported/` and `mods/*/imported.json` out of git.
- Exit: unit tests for every refusal and the order; the build tool's output loading the compiled engine; scene
  `mods` (two fixture mods in `src/harness/mods`): load order, the pack's item drawn from the built cache, its spawn
  on the ground, both mods' hooks answering its options, the addon's shop stocked with the pack's item.

### M2 design (NPCs as data), as it is being built

- **Codec** (`src/engine/cache/npc-codec.ts`, built): every 435 NPC decodes, encodes and decodes to the same definition;
  none encodes longer. Bytes differ: the 435 packer wrote each NPC's opcodes in its own order (NPC 1: options 31, 32,
  30) and some files repeat an opcode (the last wins), so the first build of group 9 from config moves its version
  once and clients get one stale notice. `npcConfigFromDefinition` gives the server what @runejs/filestore gave it,
  quirks and all, equal for all 5046 NPCs, so nothing that reads an NPC changes.
- **Registry** (built): `KeyRegistry` (key-registry.ts) holds what the item registry did generically; `ItemRegistry`
  and `NpcRegistry` are it with their ranges. NPCs: data/config/npc-registry.json, the counter and seeds below 7000
  (7000 - 8191, NPC sync's 13-bit limit, for NPCs a running server adds). The counter skips an id a seeded key took.
- **One key, one id.** Two of today's configs give one NPC two keys: 520 is `rs:lumbridge_shop_keeper` and
  `rs:varrock_shop_keeper` (one NPC, a shop per town), and 571 is both of `rs:ardougne_baker`'s variations. Such a key
  becomes `"as": "<key>"`: it *is* that NPC (same id, same definition, same look) with server facts of its own. The
  definition-owning key is the import's key for the id (`rs:shop_keeper`).
- **Import** (`npm run npcs -- import-cache`, one time, as `items import-cache` was): every config entry and variation
  with a `game_id` gets the `cache` block of that id and loses the id; an id two entries claimed gets an imported key
  of its own and both become `as` it; every id no config names becomes an entry under data/config/npcs/imported/,
  keyed `rs:<name>` (`rs:<name>:<id>` when the name is taken, `rs:unnamed_<id>` without one); the registry is seeded
  so every key keeps its id. Transforms name their children by key (`null` for none).
- **The cache block**: `name`, `models`, `head_models`, `size`, `combat_level`, `animations` (`stand`, `walk`,
  `turn_left`, `turn_right`, `turn_around`, `turn_right_quarter`, `turn_left_quarter`), `options` (five, `null` for
  none, "Hidden" kept as written), `colours`, `scale_x`, `scale_y`, `ambient`, `contrast`, `head_icon`, `turn_speed`,
  `minimap: false`, `render_priority: true`, `clickable: false`, `transforms` (`varbit`, `varp`, `children`).
- **Reading**: one accessor for an NPC's definition by id or key, from config; the six places that read
  `filestore.configStore.npcStore` today use it. Group 9 is built from config like the items' group 10, with its
  version and hash in the NPC registry. Mods' `config/npcs` load after the game's, keyed in their namespace.
- **Exit**: the codec round trips (done); the NPC id shuffle test (RUNEJS_NPC_ID_SHUFFLE); a scene where an NPC from a
  mod shows its own name and options in the client.

### As built: M2 (NPCs as data)

- As the design above says, with: the import (`npm run npcs:import`) gave 93 entries and variations a cache block, made
  4 `as` (the shop keepers on 520, the baker's variations on 571, now `as` rs:shop_keeper and rs:baker), and wrote
  4953 under data/config/npcs/imported/; Biome formats the files.
- Group 9 is built from config with its version and hash in the NPC registry (147 after the first build, from 146; the
  item group stays 131); `build-cache.test` decodes every 435 NPC from it exactly as the 435 cache defines it.
- `npcDefinition(id)` is the one reader; `findNpc` no longer falls back to the cache (every NPC has a key).
- The NPC id shuffle (RUNEJS_NPC_ID_SHUFFLE) found one hidden number in the game: examine texts were looked up by
  number in files written against the 435 ids. They are now mapped to keys through the committed registries and looked
  up by key, items too. The rest were tests holding NPC numbers; they name keys now.
- Scene `mods`: the fixture pack's own NPC (a cache block of its own) stands where it spawns, and the client draws it
  with its own name and options.

### M3 design (objects as data), as it is being built

- **Codec** (`src/engine/cache/object-codec.ts`, built): all 19122 objects decode, encode and decode to the same
  definition; none encodes longer. Like the client, an object keeps the first models its file gives (opcodes 1, 5).
  `objectConfigFromDefinition` gives the server what @runejs/filestore did, equal for all 19122.
- **Native objects stay numbers.** Section 4.1's table: objects get `rs:` keys only where content names one. Content
  and maps name objects by number (src/engine/world/config/object-ids.ts, every l-file), so importing 19122 entries,
  most of them unnamed scenery, would give keys nobody uses. Native definitions are read from the source cache's group
  6 with our codec, never through @runejs/filestore, and group 6's native files are copied as they are: its bytes, and
  clients' copies, do not change unless a mod adds an object.
- **Registry**: data/config/object-registry.json holds keys outside the native 0 - 19121 only. A mod's object keeps
  its source's number where it is free and below 40000 (40000 - 65534 is for objects a running server adds), else the
  counter's next from 19122.
- **Config**: data/config/objects/ and a mod's config/objects hold objects with a `cache` block (a mod's own, keyed in
  its namespace). Its block mirrors the codec's fields; transforms name their children by key or, for a native object,
  by number (`rs:object/<id>`).
- **Reading**: one accessor, `objectDefinition(id)`, for the seven places that read `filestore.configStore.objectStore`
  today: a configured object's definition, else the native one.
- **Varbits and varps** move to M6: no exit of M3 needs them, and the GWD import's closure (section 5.1) shows which
  ones a mod's transforms need. They follow this phase's pattern there: codec, registry with the 435's implicit,
  mods' keyed in their namespace.
- **Exit**: the codec round trips (done); the build writes every native object byte for byte and a mod's at its
  registered number; a scene where a mod's object (a quest prop) shows its own name and options in the client.

### As built: M3 (objects as data)

- As the design above says: the codec and the filestore-equal adapter, the object registry (empty of 435 objects, the
  counter from 19122), object configs with cache blocks (a mod's own, keyed in its namespace; transforms by key or
  `rs:object/<id>`), `findObject` reading a configured object's definition, else the 435 one with our codec, for the
  seven places that read the cache before, and group 6 built only when content defines objects (the 435 files byte for
  byte, `build-cache.test`). No object content exists outside the harness yet, so the deployed group 6 is unchanged.
- Scene `mods`: the fixture pack's own object, a runed stone with Read and Touch, drawn by the client from the built
  group 6.

### As built: M4 (raw files, sequences, songs)

- **Registries** for models, frame groups, framemaps, sequences, songs and jingles (`data/config/registry/*.json`,
  `KindRegistry`): the 435's are implicit (`rs:model/1234`), a mod's keep their source number where it is free and
  past the 435's, else take the counter's next. Song 700 (`promises:mars_bringer_of_war`) is the first entry.
- **A mod's cache/**: `models/<slug>.dat`, `framemaps/<slug>.dat`, `frames/<slug>/<file>.dat` (files keep their ids),
  `sequences/<slug>.dat` in the newer format, `music/<slug>.mid` listed in `music/songs.json`, and `numbers.json`, the
  source numbers. The boot numbers them, then rewrites only what moved: a frame's framemap (its first two bytes) and a
  sequence's frame groups, by the mod's own source numbers; a number the mod does not bring stays the 435's.
- **Configs name models and sequences by key** (NPC and object cache blocks, NPC combat animations): a number is a
  435 one, a key a mod's, `rs:model/<n>` a 435 one by name. A number past the 435's, or a key nothing brings, refuses
  the boot, and a mod names only keys it can see.
- **The build** writes a mod's models, framemaps and frame groups as groups of their own (one reference-table write
  per archive) and logs each mod's raw bytes. compressjs's bzip2 corrupts some inputs (index 0's table with one more
  group): a bzip2 container that does not round-trip is written in gzip, which the client reads too.
- **Sequences**: `sequenceFormat` in the server config. `'435'` (default): group 12 keeps the 435 files byte for byte,
  and a mod's sequence goes in only where the 435 format holds it whole (no frame sounds, at most 255 frames; nothing
  converted down). `'newer'`: every 435 sequence re-encoded (lossless over all 5108) and the mods' as they are, and a
  client without feature bit 2 is told it cannot read the server's animations and logged out. The client step went to
  rune-js-gpu-render on 2026-12-16 (u16 frame count, opcode 13 as u8 count × u24, FEATURE_SEQUENCES = 2, the dat2 cap
  raised to 256 MiB in the same forced-update release); the host switches to `'newer'` with that release.
- **Songs** are a kind, and a mod binds its music to a native boss by an overlay in its `config/bosses`
  (`music`, `victoryJingle`), checked at boot; two mods setting one field collide. The Mordred theme moved to
  `mods/promises` (its generator under `sources/`), the boss config lost its music line, and `mods/*/cache/` is no
  longer git-ignored (decision 6).
- Scenes: `mod-cache` (a mod's copy of the 435 rat's model, frames and framemap, all three clashing and renumbered,
  posed by its own sequence, drawn pixel for pixel as the 435 rat in the same pose, an unposed rat drawn otherwise);
  `client-version` (an old client turned away from a `'newer'` server); `music` (the theme from the mod).

### As built: M5 (maps)

- **A mod's squares**: `cache/maps/m<x>_<y>.dat` and `l<x>_<y>.dat`, both required, unencrypted. Anything else in
  `maps/` refuses the boot with its name. Writing a square owns it, tag `map:m<x>_<y>`: two mods owning one refuse
  the boot, a 435 square needs its tag in `overrides`, and an override for a square the mod does not write is refused.
- **Objects on a square**: the l-file codec encodes every 435 square the committed keys decrypt byte for byte, and
  the rewriter renumbers the objects a mod brings from its source numbers (`numbers.json` `objects`) to the object
  registry's, leaving the 435's. The client's smart shorts limit a placed id to 32767 past the one before it: a
  square cannot place object 40000 unless it places one within reach below it (dynamic objects are spawned, not
  placed, so this is the importer's concern only).
- **The build** writes squares into archive 5 by name: a 435 square's groups keep their ids, a new square's take the
  next free ones, in name order.
- **Serving and reading**: the keys of a mod's squares are dropped (the client then reads them plain), and after the
  build the server's filestore is the built cache, so the server reads what it serves.
- Scene `mod-maps`: a mod copies Varrock's middle square (50_53, encrypted in the 435) to 30_30 and overrides 50_53
  with its own decrypted files. The client's collision map of the copy is the original's tile for tile (NPC tiles
  aside), the server's region holds all its objects, and the player walks to the farthest open tile. With the key
  removal disabled, the client misreads 50_53 and the scene fails. Two owning mods refused: `map-squares.test`.

### M6 design (the importer), as it is being built

- **Source**: OpenRS2 cache 352 (OSRS build 26) as its disk cache (`disk.zip`, unpacked) and `keys.json`, outside git
  (`cache-data/sources/openrs2-352/`). `imported.json` records both files' SHA-256, so a re-import can prove it read the
  same source; the importer refuses to overwrite a mod imported from different bytes unless told to.
- **Reading definitions**: an OSRS 26 NPC, object or item definition is translated into the 435 layout, opcode by
  opcode, and decoded by our own codecs, so every imported definition decodes with them by construction. Opcodes the
  435 lacks are dropped and listed in the report with their meaning: retextures (41), params (249), object clip type
  (27), NPC and object flags (109, 111, 81, 82), and the transforms with a default child (NPC 118, object 92) become
  the 435's 106 and 77, losing only the default. An unknown opcode refuses the import, naming the definition.
- **Same as ours**: a referenced thing is ours when the 435 has the same number and the same content (models and
  frame groups by bytes, definitions by decoded fields, sequences by fields across the two formats); it is named
  `rs:…` and not imported. Anything else is imported under a key.
- **Varbits and varps** (deferred here from M3): two more kinds, `varbits` (the 435 has 2866) and `varps` (911; the
  client holds 2000). A source varbit is ours only if its definition and its varp are; otherwise it is imported, its
  varp with it, renumbered past ours where it clashes. The build writes config groups 14 and 16 when a mod brings
  any, and transforms name them by key.
- **Numbers**: `cache/numbers.json` gains `npcs`, `objects` and `items`, and their loaders keep a source number where
  it is free, as the raw kinds do; only clashes renumber, and only the references to them are rewritten.
- **Determinism**: files and keys in sorted order, JSON written one way (4 spaces, keys in a fixed order), group files
  as the source has them. Importing twice from the same source writes the same bytes (tested), so the imported
  content is committed (decision 6) and checked by re-importing.
- **The report**, printed before anything is written: counts per kind, every clash and its new number, references
  that leave the selection, dropped opcodes, and the bytes the mod adds, against the data file's budget.

### As built: M6 (the importer)

- `npm run mods:import -- --source <OpenRS2 folder> --namespace <ns> --select <selection.json> [--write | --check]`
  (src/tools/mods-import). The source is OpenRS2 352's `disk.zip` unpacked and its `keys.json`, outside git. Map
  squares decrypt with our own XTEA (the 2-byte version trailer is not encrypted; all 482 of the 435's keyed squares
  decrypt). OSRS 26's NPCs, objects and items translate into the 435's layout and decode with our codecs, all 6479,
  26564 and 11847 of them; every model is checked against the 435 client's model layout (all of OSRS 26's but 28037
  pass, which is in the newer layout and would be refused).
- Varbits and varps are kinds (groups 14 and 16), always the mod's own when imported. Configs name models, sequences,
  varbits and varps by key everywhere: NPC and object cache blocks, NPC combat animations, item models.
- Numbering: NPCs, objects and items keep their source numbers where free, as the raw kinds do, and every numbering
  site gives the keepers their numbers before it numbers any clash. Built groups end after the highest id loaded,
  not at the registry's counter, so a mod's registered numbers never change the build of a server without it.
- `mod.json` `requires` (a validated map; first key `sequence_format`): a server that does not meet it leaves the mod
  out with one log line, or refuses when its config names the mod. The importer writes it for frame sounds or more
  than 255 frames.
- Determinism: two imports write the same bytes, Biome leaves the importer's files alone, and `--check` proves a
  mod is what a re-import writes (it exits non-zero on any difference, and on a missing requirement).
- `mods/gwd`, from OSRS 26: four squares, Graardor, his sergeants, the Bandos followers and four Bandos items; 21
  NPCs, 179 objects, 4 items, 221 models, 16 sequences, 9 frame groups, 8 framemaps, 2 varbits, a varp. Renumbered:
  frames 1124, framemap 1003, model 16314, sequence 3743 (object 85 is in no selected square). About 0.37 MB of the
  data file. 58 objects lose opcode 27 (clip type 1), which the server's pathing may want at M7. Graardor's walk carries
  frame sounds, so gwd requires the newer sequence format and loads with the client release.
- Scenes: `gwd-import` (with the sequence client): every imported sequence read as the source has it, Graardor and
  the sergeants drawn with their options, the stronghold walked.

### As built: M7 (the God Wars slice)

The operator's choices: followers leave a player wearing a Bandos item alone; kill count resets on leaving; Graardor
and his sergeants are shared open-world NPCs, not the encounter system; Graardor's drop rates are today's Old School
ones, everything else period.

- **Engine**: an NPC attack's `area` (the same shot or spell on every player within it, on the NPC's level), its own
  `max_hit` (Graardor's smash is 35, not what his 350 Ranged would make; a magic attack without a spell lands a plain
  magic hit), `peaceful_to_wearers` in the hunt, drop `group`s (one roll among them, OSRS's main table), "Fight"
  starting combat, and a mod's own config adding server facts to an NPC or item its import defines. An attack's
  `projectile` (launch and travel) and `impact` name spot anims by number or key; a magic attack of its own plays
  them, or the splash, with a hit up to its `max_hit`. A mod's `config/combat-areas` declares multi-way rectangles of
  whole zones. Projectiles had reached only players within seven tiles (`findNearbyPlayers` takes a square's side):
  they now reach fifteen.
- **Spot anims, a mod kind** (config group 13): a codec whose round trip over all 877 of the 435's gives back every
  field (19 store their opcodes in another order, so the bytes are compared by field, never longer); a registry
  (`rs:spotanim/`, 877 up); a mod's `cache/spotanims`, renumbered only on a clash, their model and sequence moved with
  their own; the importer's `spotanims` roots.
- **Import additions**: the Trollheim holes, the godsword shards, 32 combat animations as selection `sequences`
  and 8 spot anims, by their Jagex names as RuneLite's game values give them (`AnimationID`, `SpotanimID`). Picking
  by look had got five wrong: 7071 and 7073 are spot anims' sequences, the jogre's were a champion's, the cyclops'
  and hobgoblin's were off by one. A re-import keeps every key it gave before, and a selection naming a sequence
  otherwise is refused (to rename one, its entry comes out of imported.json first).
- **Content** (mods/gwd/config, hooks): stats from the OSRS wiki, the 2007 game, without 2025's elemental
  weaknesses (the 2008 RS wiki was not reachable); Graardor's drop table with today's rates, its source and read
  date in its metadata, items this game lacks left out (key halves, later content); the armour's stats; spawns;
  the hole; the rope, the climb, the kill count on Barrows' overlay with its heads hidden, the 40-count door, the
  stronghold's hammer door; the dungeon multi-way, Graardor and his sergeants aggressive across his room (a radius of
  15). `mods/gwd/README.md` says what is ours.
- **Not as OSRS has it, and why**: the hole stands nine tiles west of OSRS's spot, where the 435's map is rock; the
  followers stand on tiles chosen from the map (the 2007 spawn list is not in the cache); the spiritual mage casts
  without graphics (none of the named spot anims is its); the two level-12 goblins both have the ordinary stats (which one carries the banner is not told apart);
  respawns the wiki does not give are 25 ticks for followers and 150 for the sergeants, as Graardor's.
- **Opcode 27** (clip type 1, dropped from 60 objects): it changes collision only for floor decorations, and none of
  them is placed as one; nothing to do.
- Scenes: `gwd-slice` (section 6's exit, all of it; every projectile, launch and impact of Graardor's and his
  sergeants' sent in the fight; the stale notice proved across two real builds) and `gwd-import` (every imported
  sequence, the NPCs drawn, the stronghold walked, every spot anim built with its model and sequence, the launch and
  cast graphics drawn on a tile). Projectiles in flight and Graardor's pale dust on the snow are not measured by
  pixels; frames of the fight are in `review/m7-fight` for a look.

### As built: M9 (mods from git)

The operator's ask: a mod as a pinned git dependency, as package.json and its lockfile pin a package.

- **The config.** `serverConfig.mods` takes today's list of namespaces (all local) or a map from namespace to
  `"local"` or `{ "git": "<url>", "ref": "<branch or tag>", "commit": "<full sha>" }`:

  ```json
  "mods": {
      "promises": "local",
      "gwd": { "git": "git@github.com:someone/runejs-gwd.git", "ref": "main", "commit": "0123456789abcdef0123456789abcdef01234567" }
  }
  ```

  The map's keys are the mods that load. The repository's root is the mod by default; `"path": "mods/gwd"` names a
  folder inside it instead (relative, no `..`). `src/engine/mods/sources.ts` reads it (zod, every problem at once,
  naming the entry). The first real one is the God Wars Dungeon, split out of `mods/gwd` with its history into
  github.com/Promises/runejs-godwars-dungeon-plugin, whose root is the mod.
- **The commit is the lock.** Only a full 40-character lower-case sha is accepted; a short sha, a branch or a tag in
  `commit` is refused. `ref` is what `npm run mods:update` follows and is otherwise informational: what loads is the
  commit, whatever the branch holds now.
- **Fetching** (`npm run mods:fetch`, src/tools/mods-remote) is build time only. Each commit goes to
  `.cache/mods/<namespace>/<commit>/`: `git init`, a shallow fetch of exactly that sha (GitHub and git's protocol v2
  hand out a reachable commit by sha), falling back to fetching the ref's history when a server will not, then a
  detached checkout. It is made beside its place and moved there only once HEAD is the commit and `git status` is
  clean, so a fetched folder is never half-made, and nothing is left behind when a fetch fails. A commit already
  fetched is checked, not fetched again, so offline builds work from the cache; `--offline` never touches the network.
  `--compile` builds the fetched mods' hooks into dist (`mods-build` does it too for the local config's git mods).
- **Loading.** The boot never runs git or reaches the network (the host has neither): it finds each git mod's
  checkout and reads its `.git/HEAD` (detached, or through a ref), and refuses a missing checkout ("run npm run
  mods:fetch") or one at another commit. Then the checkout loads as an ordinary mod, through the same manifest checks;
  its `mod.json` namespace must be its key in the config. Hooks, configs and cache files are read through `mod.dir`
  everywhere, so nothing else changed.
- **A local folder with a git mod's namespace** is refused, naming both, unless the entry says `"local-override":
  true`: then the folder loads instead (for working on the mod) and the lock stays as it is. An override with no folder
  is refused.
- **Updating** is explicit: `npm run mods:update -- <namespace> [--config <file>]` resolves the entry's ref with `git
  ls-remote` (an annotated tag's commit, not the tag object; a branch and a tag of one name that disagree are refused)
  and rewrites the config's commit, then says to fetch. Nothing updates on its own.
- **Deploy.** The lock that matters on the host is the host's own `config/server-config.json`, which only the host
  has. `deploy.sh` reads it over ssh into memory (it holds the server's private key, so it is never written on the
  Mac) and pipes it to `mods:fetch --config - --compile`: the commits are fetched on the Mac, with the operator's git
  credentials, and their hooks compiled into the dist that ships. A second rsync sends exactly those checkouts, and
  `--delete-excluded` removes older commits from the build context. The Dockerfile copies `.cache/mods` into the
  image; the host runs no git and fetches nothing, and its config should leave `modsCacheDir` unset so the server
  looks where the image puts them. A commit the remote does not have stops the deploy before anything is synced.
- **Credentials** are git's own: an ssh URL with the machine's keys, or an https URL and a credential helper. A user
  name or token in an https URL, or a password in any URL, is refused; git never prompts (`GIT_TERMINAL_PROMPT=0`).
- **Trust.** A git mod's hooks are code that runs in the server with its rights. Pinning a full sha is the trust
  boundary: the code that runs is the code someone read at that commit, and moving the pin with `mods:update` is the
  decision to trust new code. Read the diff between the old and the new commit before deploying an update.
- **Not done.** `tsc` checks the local mods' hooks with the server, not a git mod's (its author's own checks, and
  the boot, are what it gets). Dependencies between git mods are the manifest's `depends_on`, as for local ones; there
  is no resolver that fetches a mod's dependencies for it: the config names every mod it loads.
- Tests: `sources.test` (the config's forms and every refusal, locating, HEAD through a ref); `remote.test` against a
  bare repository on disk (loads the locked commit, an older commit by sha, offline, a missing commit with nothing
  half-fetched, a namespace mismatch, a changed checkout, the lock moved along a branch and to an annotated tag's
  commit, a missing ref); `mods-build.test` (a fetched mod's hooks compiled from its checkout, not a local folder of
  its name). Scene `remote-mods`: the harness pack published to a bare repository, fetched by commit, loaded before
  a local mod that depends on it; the client draws its item and its own hook answers. All of these are offline; one
  test reaches GitHub, only with `RUNEJS_REMOTE_MOD_TEST=1` (`godwars-plugin.test`): the God Wars plugin fetched at
  its pinned commit, loaded as `gwd` on a server offering the newer sequences, its cache files read as the boot reads
  them and its hooks compiled.

## 8. Open questions

1. mod.json, or package.json with a `runejs` block (SchauweM)? Proposed: mod.json; package.json only for hooks'
   npm dependencies.
2. Two mods importing the same thing from the same source (both want OSRS 26's model 27660): the second clashes and
   gets a copy under its own key. Sharing would need one to depend on the other. Proposed: copies, until it matters.
3. NPC numbers: native and mod NPCs share 0 - 6999 below the dynamic range, and OSRS's later NPC numbers run far past
   8191, the 13-bit limit of NPC sync, so most later imports will renumber. Enough for GWD; wider NPC ids in sync are a
   client release.
4. Kill count overlay: reuse a 435 interface, or import OSRS's (interfaces as a kind, M8)?
5. Mods overriding native map squares at all: allowed with `overrides` (4.4), or only additions?
6. Decided (operator, 2026-12-16): imported Jagex content is committed with its mod, imported.json (provenance)
   too; at M6 the .gitignore entries for mods/*/cache, mods/*/imported and mods/*/imported.json go. The importer
   stays deterministic, so a re-import from OpenRS2 reproduces the committed files byte for byte: the check that
   nobody edited them by hand. The soundbank stays outside git, configured by path.
