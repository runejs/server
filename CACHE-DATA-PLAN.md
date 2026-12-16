# Cache data plan for RuneJS

Revision 4, 2026-12-15 (revision 3 plus phase 9b: new static items on a running server; revision 3 added phases 6 to 9: quest item stats, per-item data, live changes to normal items), written against `feat/dynamic-quest-system` at `66e1bfe6`, `feat/item-store` at `67d7fb97`
(7 ahead, 178 behind main), and `refactored-client-435` master at `c7dd2b37`. Branch `feat/cache-data`, worktree
`RuneJS/cache-data/server`. Approved; phases are built in order.

Inputs this plan replaces or extends, so nobody needs to open them again:

- The operator's design doc "OSRS item system migration plan" (2026-12-15). Its parts that carry over are quoted
  or restated in section 2; the parts dropped are listed in 2.6 with the reason.
- `RuneJS/ITEM-STORE-PLAN.md` revision 2 and its implementation on `feat/item-store`. Section 1.2 says what is
  kept, what changes, and why.
- The 435 client, read for this plan (section 1.3, every claim with a file and line).

The revision is 435, **31 October 2006**: the cache decides what exists. Barrows degrade stages, the crystal bow and
shield exist; the Grand Exchange and bank placeholders do not. 2004scape is a behaviour reference only.

## Progress

| Phase | State | Commits |
|---|---|---|
| 0. Item store on the main line | done | `d14494b1` hygiene, `45107edd` JS5 writer and codec, `92be9059` update server, `72e06f7c` cache block, registry, import, `529ec9eb` build, `571ecd5d` key sweep, `d375f5d6` 435 equality test, `6b3f685c` static id ceiling and host |
| 1. Save safety | done; host save copies migrate clean | `f8a9b4d8` |
| 2. Static path | done; login CRCs proven equal to the built cache's with a real client | `361c970b` stale-client check and id shuffle, `923dca7e` client-cache scene |
| 3. Quest items on the server | done | `d08c63e9` engine, `78c6952e` quests |
| 4. Definition packet | done; gated on feature bit 1, not a version | client `de537e15` (feat/definition-push); server `923dca7e`, `18e88697` legacy clients turned away, `48e23f2c` version check reads the release bits only |
| 5. The Unholy Grail | code done; conversion is the keeper's after deploy | `b3755764` |
| 6. Fixes: high ids, quest examine | done | `303fcc3e` (main has the unsigned reads as `f35a19b0`) |
| 7. Quest item stats | done | `4675f4e2` |
| 8. Per-item data, Barrows | done | `0897b54b`, plan notes `67f98ec4` |
| 9. Live edits to static items | done | `f85d631e`; fixes `6b2b10d6` textures, `9ec30f1e` examine, `e7ed55a2` bird's eggs |
| 9b. New static items live | built; exit scene 11/11 | see the phase |

Verification on feat/cache-data: the full scene suite file by file at `48e23f2c` with client 97461 (and the
feature client for definition-push): 87 of 89 files green, 950 tests; camelot failed as on clean main (fixed by main's
`15eb1210`), woodcutting failed 3 under load and passes 238 of 238 alone, twice. After merging main (`dd41111c`):
camelot, the-unholy-grail and definition-push 12 of 12 each, unit tests 815. `feat/item-store` is tag
`archive/item-store` in server (`67d7fb97`), filestore (`c4e37b8`) and update-server (`8db1352`).

Notes found while building:
- The `72e06f7c` message says nothing reads `inventoryOptions`; `getItemOptions` does. It read the npm store's
  `widgetOptions` before and reads the same options from the cache block now; no 435 item has a "Hidden" inventory
  option, the one case where the two differ, so behaviour is unchanged.
- The clean herbs keep the cache's names (`rs:guam_leaf`, `rs:ranarr_weed`, ...); `rs:herb_*` is gone.
- `rs:shears` is the real pair (1735); main's was the Recruitment Drive pair (5603), sold in Lumbridge.

## Summary

Items, and after them NPCs and objects, become data files that are the only source of truth for what the client
shows. Two paths put them in front of a player:

1. **Static data** (`data/config/items`, committed): built into the JS5 cache the update server serves, with ids
   from a committed append-only registry. Changes ship with a deploy and reach a client when it restarts. This is
   `feat/item-store`, brought onto the main line.
2. **Dynamic data** (quest items, declared in saga data on a running server): never written into the JS5 cache.
   The server allocates the id from a ledger kept with the quest canon, and **pushes the encoded definition to the
   client in a new packet**, at login and the moment the item is declared. The client keeps pushed definitions in an
   override table that `ItemDefinition.forId` checks first. No relog, no restart, no cache rebuild, no update-server
   reload.

A quest's grail becomes its own item, `dq:the_unholy_grail/lancelot_grail`, cloned from `rs:steel_med_helm` with its
own name, examine and colours. Holding an ordinary steel helm no longer counts as holding Lancelot's grail.

Saves gain the item's key next to its id, so an id can never silently become another item.

## 1. Evidence

### 1.1 How quests use items today

- `data/quests/dynamic/the_unholy_grail/saga.json` declares four items. Every one is an existing item with a
  description: `lancelot_grail` is `rs:steel_med_helm`, `gawain_grail` is `rs:bowl`, `kay_grail` is `rs:jug`,
  `holy_grail` is `rs:holy_grail`. `SagaItem` (`src/plugins/quests/dynamic/schema.ts:223`) is `{ id, item, as }`.
- `give` takes a saga item's local id only; `take`, `hasItem`, `lacksItem` take a local id or any `rs:` key
  (`schema.ts:43-62`). `play.ts:196` resolves a local id to `findItem(key).gameId`. So `{ "hasItem":
  "lancelot_grail" }` is true for any steel med helm from a shop, and `take` removes the player's own helm. This is
  the safety problem the operator names.
- The `as` text exists only for the game-master seats. The player sees "Steel med helm" and its examine.
- Bosses have the same problem for NPCs: `boss:false_knight` has `"name": "The False Knight"`
  (`data/config/bosses/camelot.json`), but the client draws the White Knight's cache name.
- Keeper tools that change saga data already exist (`dq_area`, `dq_world`, `dq_home` in
  `src/tools/dynamic-quests/mcp.ts`, `QuestService.setArea`/`setHome`). Game masters change canon only through
  staged beats, which play at once for the player they were written for and become canon when the keeper merges.
- On the Docker host, `data/quests/dynamic` is the `quests` volume (the canon). `canon.sh pull` copies it to the
  Mac for commits; `canon.sh push` overwrites the server's copy. `data/config` is in the image, so anything the
  server writes there is lost on the next deploy.

### 1.2 `feat/item-store`: what it did, and what this plan keeps

Done there and kept as is:

- The item JSON `cache` block, flat and exact per opcode, atomic (a variation replaces its base's whole block,
  presets never carry one). Every one of the 9932 definitions round-trips opcode for opcode.
- `data/config/item-registry.json`: append-only `key -> id`, seeded from the current cache ids, `versions.items`
  and `hash.items` so an unchanged config builds byte-identical bytes. Same-name keys `rs:<name>:<id>`; notes,
  stack sizes and variations are `<key>:<suffix>`.
- The build of index 2 group 10 into `.cache/build`, served by the update server; `gameId('rs:key')`;
  `item-ids.ts` deleted; `items import-cache|rename|validate|draft`.
- Verified facts that stay true: `@runejs/filestore`'s `encodeItemFile` is broken (unconditional opcodes,
  ten stack slots always, no 92/93), its decoder aliases `replacedColors`, nulls "Hidden" inventory options unlike
  the client; the item group is bzip2, version 130, ref table format 5 settings 0, 9932 ids.

What changes:

- **No `file:` dependencies.** `feat/item-store` depends on `file:../filestore` and `file:../update-server`. The host
  image runs `npm ci` from `package.json` with only the server checkout as build context
  (`deploy/host/Dockerfile`), so that branch cannot deploy. The encoders, the fixed item decoder (used only by the
  import) and the update server (three files) move into the server repo under `src/engine/cache/js5/` and
  `src/server/update/`. `@runejs/filestore` 0.17.0 from npm stays the reader for everything else.
- **The host never writes the registry.** Today a key missing from the registry gets an id at boot and the file is
  rewritten. On the host that write is lost at the next deploy, and the next boot could hand the same id to a
  different key, under live saves. The game server boots with the registry read-only (the "CI mode" the item store
  plan describes) and refuses to start if a static key has no id. Ids for static items are assigned on the Mac and
  committed. Dynamic items get ids from their own ledger (section 2.3).
- **The cache is built before the update server starts.** In the container the update server is a separate process
  started in parallel with the game server (`deploy/host/start.sh`), refuses to start without a built cache, and
  `.cache` was not writable by the `node` user. As built: `start.sh` runs `cache-build` first, `.cache` belongs to
  `node`, and with the registry read-only the build may write `.cache/build` but fails when the committed registry
  does not record the group it encodes (so a host can never hand out a version or an id).
- **Bringing it onto main.** `git merge-tree` of the two branches: 33 conflicted files, 29 of them item JSON, the
  rest `package.json`, `package-lock.json`, `config-handler.ts`, `player.ts`, `harness/live.ts`, the crates plugin
  and two skill guides. Only 3 `itemIds.` references would survive the merge (outbound-packet-handler, emotes, a
  BUGS.md). Main has since gained `resolveItem` and `item-ids.test.ts` (rune-js-combat, `422b152f`), which merge
  the cache over the config per call and check every id resolves to its own item; with the cache block both are
  replaced by the registry and the block, and the test's checks (no key on another item's id, wearables have a
  key) move into `items validate` and the registry seed. The item data is regenerated, not merged: take main's
  `data/config/items`, run the hygiene, `items import-cache`, rebuild, as `item-store/CLAUDE.md` records. Note on
  main as it is: `resolveItem` does `_.merge(item, fromCache(gameId))`, which mutates the stored `ItemDetails` on
  every call; the cache block removes that.

### 1.3 The client

Read on master `c7dd2b37`; `dynaquest` differs only in `gradle.properties`, docs, four GPU files and
`HarnessCommands`. Paths under `src/main/java/org/runejs/client/`.

- Config archive is index 2: groups 10 items, 9 NPCs, 6 objects, 12 sequences, 13 spot anims, 14 varbits,
  16 varps (`ItemDefinition.java:106`, `ActorDefinition.java:54`, `GameObjectDefinition.java:139`, ...).
- **Archive 2 is read once, at startup, and kept in memory for the whole session.** `GameStartup.java:61` loads it
  with group-content clearing off for encryptable content (`Game.java:1868-1873`); `decodeGroup` unpacks every file
  into `fileContentCache[group][file]` (`CacheArchive.java:528-529`) and never drops it (`:602-604`).
- Definitions decode lazily per id into small LRU caches: items `definitionCache` 64, `modelCache` 50,
  `imageCache` 100 (`ItemDefinition.java:22-24`); NPCs, objects, sequences likewise.
- `Game.clearCaches()` (`Game.java:1793-1820`), on logout (`:1676`) and every region load (`Landscape.java:98,212`),
  clears every definition, model and sprite cache, and the file contents of archives 0, 1, 3-12, **not archive 2**.
  After a clear, `forId` decodes again from the same startup bytes.
- **Reference tables and CRCs are fetched once per process.** The CRC table (255/255) is requested only while
  `crcTableBuffer == null` (`UpdateServer.java:430-439`), nothing resets it, and `new CacheArchive` happens only at
  startup (`Game.java:1873`). Logout returns to the login screen without rerunning startup. Each login sends the
  13 `crc8` values computed at startup (`login/RS435LoginProtocol.java:287-302`). **The server ignores them**:
  `@runejs/login-server` reads them as `buffer.get('int'); // Cache indices` and discards them
  (`node_modules/@runejs/login-server/lib/login-server.js:91`).
- So **a relog never picks up a changed config group; only a client restart does**, and today nothing tells a
  stale client to restart. (A fetch of new group bytes would also fail the client's CRC check against the stale
  reference table, `UpdateServer.java:231-239`.)
- Counts: `ItemDefinition.count = fileLength(10)` (`ItemDefinition.java:256`) is used only by the chatbox item
  search (`frame/ChatBox.java:215`) and a console command. No array is sized by it. An id past the end decodes as a
  default definition named "null" with model 0 (items), crashes at render for NPCs (`models == null`,
  `ActorDefinition.java:87`, inferred), falls back to `data/loc.dat` for objects.
- Wire limits: item and object ids are unsigned shorts; **NPC ids are 13 bits, at most 8191**
  (`UpdateNPCsMessageDecoder.java:48`).
- Names and options are read from the definition on every hover (`MovedStatics.java:1039-1047`, ground items
  `:786-792`); examine is server-side. Inventory icons are cached sprites keyed by id in `imageCache`, redrawn only
  when the stack size changes (`ItemDefinition.java:127-131,228-229`). Item models also sit in
  `GameInterface.interfaceModelCache` and worn models in `PlayerAppearance.playerModelCache`.
- Incoming packets: a decoder registered for an opcode gets a buffer of its size, up to 65535 for variable-short
  (`net/IncomingPackets.java:70-87`); **any opcode without a decoder logs the client out** ("T1", `:93-107`). No
  packet carries definition data today. RuneJS added a client-to-server release report, opcode 200, one int,
  sent once after login by release builds only (`RS435LoginProtocol.java:221-227`); the server's
  `client-version.plugin.ts` reads it into `player.metadata.clientRelease`.

Conclusion: "on the fly" needs a client change. A server-to-client packet that carries definition bytes, kept in an
override table the client checks before archive 2, survives `clearCaches()` and needs no array growth. A relog or
cache resync cannot work without a much larger client change (re-fetching the CRC table and reference tables
mid-session).

## 2. Design

### 2.1 Principles

Restated from the operator's doc, adapted:

- **Numeric ids are hidden.** Every item has a permanent key. Content, saga data, commands, tests name keys; ids
  exist in the registry, the ledger, the network edge and the save file (next to the key).
- **The data files are the item.** The 435 cache is an import input only.
- **Ids are stable.** Static ids never change once assigned (saves and the live host depend on it); the id shuffle
  test proves no code depends on which id an item got.
- **Zero visible change** for existing items until a feature is switched on.
- **Safe saves.** Every existing save loads without loss, and no id can come back as a different item.

### 2.2 Keys and the two id ranges

| Range | Who assigns | Where recorded | Reaches the client by |
|---|---|---|---|
| items 0 - 19999 | `items` tool / build, on the Mac | `data/config/item-registry.json`, git | JS5 cache, client restart |
| items 20000 - 29999 (phase 9b) | game server, at `item_add` | `data/quests/dynamic/item-additions.json`, canon volume; the registry once folded | definition packet, live; the JS5 cache after the fold |
| items 30000 - 59999 | game server, at merge or `dq_item` | `data/quests/dynamic/ids.json`, canon volume | definition packet, live |
| NPCs: static 0 - 6999 (435 has 5046), dynamic 7000 - 8191 (the 13-bit wire limit) | same | same files | same |
| items 60000 - 65534 | game server, at staging | memory and staging volume only, never the ledger | definition packet, live, provisional |
| objects: static 0 - 39999 (435 has 19122), dynamic 40000 - 65534 | same | same files | same |

The split means a static item added in git and deployed can never collide with a dynamic item allocated on the host
in the meantime. 30000 leaves three times today's static count. Dynamic definitions are not in the JS5 group, so the
group stays 9932-plus-static files and the client's item search and count are unaffected.

Keys: `rs:` for items in `data/config/items` (as today), `dq:<saga>/<local id>` for quest items, for example
`dq:the_unholy_grail/lancelot_grail` (the saga id is already `dq:the_unholy_grail`). Derived suffixes keep the
`:<suffix>` rule. `findItem`, `gameId` and the container APIs accept both.

### 2.3 How a quest declares an item

Saga items gain a second form. The existing form stays valid for items the story really means to be ordinary
(`rs:jug` as "a jug"), but validation warns when a saga item that is given or checked with `hasItem` is a plain
`rs:` item, because any copy counts.

```json
"items": [
  {
    "id": "lancelot_grail",
    "clone": "rs:steel_med_helm",
    "name": "Lancelot's grail",
    "examine": "It looks a great deal like a polished helmet.",
    "colours": [[61, 5652]],
    "options": ["Polish", null, null, null, "Drop"],
    "wearable": false,
    "as": "Sir Lancelot's grail, which looks a great deal like a polished helmet"
  }
]
```

- `clone` names any registered item (`rs:` or another `dq:`). The new item starts as a copy of its whole
  definition: the `cache` block (models, zoom, rotation, colours, worn models) and the server config
  (weight, equipment data, presets resolved).
- Overrides allowed now, only what quests need: `name`, `examine` and `colours` (recolouring existing; a 435 item has no texture swap, the client reads no opcode 41,
  models), `options` (five slots, `null` for none), `value`, `stackable`, `weight`, `wearable: false` (drops
  equipment data and the Wield/Wear option). Models cannot be overridden: a new model needs a cache build and a
  client restart, which is the static path.
- Quest items default to `tradable: false`, not noted, no stack variants. `members` is copied.
- Validation: the clone target exists, the name fits the client's limits, colours are 16-bit HSL, options are at
  most five, and the resolved definition encodes. The existing `give`/`take`/`hasItem` rules are unchanged: a local
  id now resolves to the saga item's own key.

**Who declares** (coordinator, 2026-12-15: same as beats and cutscenes). Game masters declare items in an `items`
list on a staged beat; the keeper merges them with the beat, or adds and changes canon items with a keeper tool
`dq_item` (like `dq_home`). **Permanent ids are allocated only at merge**, never for staged content, so rejected
drafts do not burn ids in the append-only ledger.

A staged beat still plays at once for the player it was written for, and may give its new item. That player gets
the item under a **provisional id** from a scratch range (60000 - 65534) held in memory and in the staging volume,
never in the ledger. The save stores the item's key (section 2.7), so:
- at merge the key gets its permanent id; online holders get the definition under the new id and a container
  resend, offline holders resolve the key to the new id at their next login;
- at rejection the key stops resolving; the item goes to `unmappedItems` like any vanished item (the beat is gone
  for everyone else, and the player keeps it in their history, as with beats today).
The runejs-quests MCP descriptions and the context pack gain the item rules.

**The ledger.** `data/quests/dynamic/ids.json`: `{ "next": { "item": 30004 }, "items": { "dq:...": 30000 } }`,
append-only, in the canon volume so `canon.sh pull` brings it to git with the saga that uses it. Rules:

- An id is allocated when a key becomes canon (a merge or `dq_item`) and written before anything uses it.
- Never reused, never reassigned. A key whose declaration is gone keeps its entry.
- On load and on `dq_reload`, the server unions the file with what it holds in memory; an entry that maps a key to
  a different id, or an id to a different key, is a refusal to load, not a warning. That protects against
  `canon.sh push` overwriting the server's newer ledger with an older Mac copy: the older file is a subset, so the
  union keeps the server's allocations. `canon.sh push` also refuses when the remote `next` is higher than the
  local one.

**Changing a declared item.** `dq_item` may change name, examine, colours and options of an existing quest item;
the server re-pushes the definition to every online client. Changing `clone` is refused (models of items players
hold would change under them; declare a new item).

### 2.4 The hot-add path

```
dq_item / staged beat with items
  -> validate, allocate id in ids.json, write it
  -> resolve: clone definition + overrides -> ItemDetails + encoded definition bytes (the cache encoder)
  -> register in itemMap / itemIdMap / the dynamic table
  -> push "item definition" packet to every online client that supports it
login (after the client's release report)
  -> push every dynamic definition (dozens of items, ~50 bytes each), then resend inventory, equipment, bank
```

**The packet** (new, server to client, variable-short): `id` (unsigned short), then the definition's opcode stream,
exactly the bytes a cache file would hold (so the client decodes it with `ItemDefinitionLoader`, no second format).
The client:

1. stores the bytes in `ItemDefinition.overrides` (id to bytes), which `forId` checks before
   `definitionArchive.getFile` and which `clearCaches()` does not touch;
2. removes the id from `definitionCache`, `modelCache` and `imageCache`, and clears
   `GameInterface.interfaceModelCache` and `PlayerAppearance.playerModelCache` (cheap; they refill on demand);
3. leaves `count` alone.

Later the same packet shape carries NPC and object definitions with a type byte; phase 4 builds only items but
reserves the byte.

**Old clients.** An unknown opcode logs the client out, so the server sends the packet only to clients that said
they can take it. As built: the release report (opcode 200) carries the release in its low 16 bits (0 from a
development build) and feature bits in its high 16 (1 = definitions); every build sends it now, dev builds included.
No new inbound opcode, so a new client is safe on an old server (which reads a large version, never outdated), and the
feature does not depend on release numbering. The report arrives after login, so login sends the definitions after it
and then resends inventory and equipment. When the client change ships, `minimumClientVersion` rises to that release
(the coordinator's step) so every player's client can show quest items.

Rejected alternative, from the operator's doc: resolve a dynamic item to its clone base's id for clients that
cannot take the packet. Inbound packets carry the id back, so every item action would need translating both ways;
the version gate is simpler and the team updates clients anyway.

### 2.5 Static items: the cold path

Unchanged from the item store, plus two fixes for the host:

- The container builds `.cache/build` when it starts, before the update server, with the registry read-only
  (`RUNEJS_REGISTRY_READONLY=1` in the image): the build fails when the committed registry does not record the
  group it encodes.
- **Stale clients are told to restart, only when the static cache really changed.** The login path compares the
  client's archive-2 `crc8` with the built cache's and, on a mismatch, answers with an update notice worded like the
  version check's (`client-version.ts`), then logs the player out. Since quest items travel by packet, this happens
  only on deploys that change static items. `@runejs/login-server` discards the CRCs today; the check moves into the
  repo with the update server, or into the game server's login path if the CRCs can be handed on. Decide in phase 2
  by reading where the cheaper seam is.

### 2.6 Variations and per-stack data

What quests need now is covered by clones: a "special variation" is a new type with its own key and id, sharing
models and recolouring them. Static variations already exist in item config (`variations`, `extends` an item).

Deferred, with the reason:

- **Per-stack data** (`ItemStack.data`, charges, durability, owner) and the doc's stacking rule. No quest needs it
  yet, it changes stacking in every container and the save format, and 435's few charged items keep working as
  separate ids. When a quest needs an item that remembers something, the first step is a save field `data` on an
  item, empty for all existing ones, with "merge only if equal".
- **Folding notes and stack variants into states of one type** (doc phases 3 and 4). They work as derived keys
  (`<key>:noted`) on the registry, which is what quests need. No placeholders, no GE in 435.
- **Rolled unique items** (doc phase 7). Nothing asks for it.
- **References with state** (`key[noted]`, `key#instance`). The `<key>:<suffix>` keys serve until per-stack data
  exists.

### 2.7 Save safety

Saves store `{ "itemId": 4151, "amount": 1 }` (`PlayerSave`, `player-data.ts:56`) in inventory, bank, equipment.

- **Write the key next to the id**: `{ "itemId": 30000, "amount": 1, "key": "dq:the_unholy_grail/lancelot_grail" }`.
  Additive: an older server ignores the field.
- **Load**: a key that resolves wins, and its id is used. A key that does not resolve (a quest deleted) or an id
  with no key (a legacy save) that does not resolve goes to `savedMetadata.unmappedItems` with its slot and the
  log line; nothing is dropped, and an admin op can restore them. A legacy entry with a resolving id loads as today
  and gains its key at the next save.
- **Migrator**: a script that loads every save with the new loader, writes it, and compares item lists by
  `(id, amount)` per slot before and after; any difference or unmapped entry fails. Dry-run on copies of the host's
  saves (taken read-only from the volume or the 02:50 backup), then on the live volume during an empty-server
  deploy, with the backup taken right before.
- **Rollback**: `runejs:prev` reads the extra field fine, but would not know dynamic ids; quest items in a save
  would load as unregistered. A rollback past phase 3 is therefore a data-loss risk for quest items only, written
  in the deploy notes.
- **Unholy Grail conversion** (phase 5) is a save change too: players mid-quest hold a plain `rs:steel_med_helm`
  etc. given by the quest. See open question 2.

### 2.8 Other cache data, and the order

| Order | What | Why now / later | Client limit to respect |
|---|---|---|---|
| 1 | Items | quests need their own items | unsigned short ids |
| 2 | NPCs (group 9) | bosses and cast with their own names, levels, options, recolours ("The False Knight"); `npc-config.ts` still reads the cache per game id | 13-bit ids; unknown id crashes the client at render, so the definition must arrive before the NPC does |
| 3 | Objects (group 6) and the varbits they use (group 14) | quest props with their own names and options; per-player object states through varbit transforms ("multilocs") are the most useful thing here for quests; the server reads object defs for collision and footprint | object models are also held in scene renderables: a changed definition needs a region rebuild |
| later, only on demand | sequences, spot anims (12, 13), varps (16) | need new animation frames or are pure state: little gain without new models | |
| not planned | interfaces (archive 3), models, textures, maps | separate formats, need new assets; cold path only | |

NPCs and objects follow the same pattern as items: a `cache` block in their config, imported from 435, a registry,
a group built by the same code, a dynamic range and the same definition packet with its type byte.

## 3. Phases

Each phase ends with an exit check; the next does not start until it passes. Tests: unit tests (`npm test`), and
harness scenes against a real client. Scenes for phases 4 onward use my own client build (a worktree of the client
on my branch, `RUNEJS_CLIENT_DIR` pointed at it), never the shared jars.

### Phase 0: the item store on the main line

1. Rebuild `feat/cache-data` from `feat/item-store`'s code commits on top of main, regenerate the item data from
   main's files (hygiene, `import-cache`, registry seed from current game ids, rebuild).
2. Move the encoders, the import's fixed decoder and the update server into the repo; drop the `file:` deps.
3. Fold `resolveItem` / `item-ids.test.ts` into the registry and `items validate`; finish the last 3 `itemIds.`
   references.
4. Registry read-only at boot; build before the image; stamp check.

Exit:
- **Round trip over every id**: decode the 435 group, import, build, decode the built group: all 9932 definitions
  equal opcode for opcode (the item store's `build-cache.test.ts`), and every other index byte-identical.
- **ItemDetails diff**: for every key on main before the switch, `findItem(key)` before and after is equal
  (name, value, options, stackable, equipment data, weight, examine), and every id main's `item-ids.test.ts`
  checked still resolves to its own item.
- `items validate` clean; `grep -rn "itemIds\." src` empty; unit tests pass; the full scene suite passes file by
  file (known pre-existing failure: woodcutting "reaching a new level stops the chop", if still failing on main).
- A Docker image builds from the branch with `deploy/host/Dockerfile` and boots (on the host as a non-live tag, or
  locally).

### Phase 1: save safety

Keys in saved items, the load rule, `unmappedItems`, the migrator.

Exit:
- Unit tests: legacy save loads identically; key wins over a wrong id; an unknown key lands in `unmappedItems`.
- **Id shuffle for saves**: load each save, re-map the registry with a random permutation of ids, load the written
  save again: every slot holds the same key and amount.
- The migrator passes on a copy of every host save with zero unmapped items.

### Phase 2: the static path end to end

Stale-client check at login (2.5), deploy path with the built cache.

Exit:
- **Id shuffle test** (the doc's): build the cache with the static registry permuted, run the unit suite and the
  item-heavy scenes (bank, shop, combat, cooking, smithing); results equal the normal run. Anything that differs is
  a hidden int, fixed before the exit.
- A scene: rename an item in config, rebuild, restart; a client started before the rebuild is told to reload, a
  restarted client shows the new name.

### Phase 3: dynamic items on the server

The ledger, `clone` saga items, `dq:` keys in `findItem`/containers, `dq_item`, staged-beat `items`, validation,
context-pack and MCP text. No client change yet: dynamic items exist on the server only.

Exit (unit and service tests):
- Declaring a clone allocates an id in the 30000 range, writes the ledger, registers the key; restart and reload
  keep the same id; an older ledger copy pushed over the newer one loses nothing; a conflicting ledger refuses to
  load.
- The quest gives, checks and takes the clone; a plain steel med helm does not satisfy `hasItem lancelot_grail`.
- Bank, drop, pick up, save and load keep a dynamic item and its key.
- **Shuffle for the ledger**: the same tests pass with the dynamic range starting at a random offset.

### Phase 4: the definition packet (client change)

Client branch off master (`feat/definition-push`): the packet decoder and handler, the override table in
`ItemDefinition.forId`, the cache invalidation, release report from dev builds. Server: the packet encoder, the
login push after the release report with the container resend, the broadcast on declare/change, the version gate.

Exit, as harness scenes with my client build:
- A player is logged in; the keeper declares `lancelot_grail`; the quest gives it; the player's inventory shows an
  icon (non-blank screenshot crop, recoloured), the menu reads "Polish Lancelot's grail" and "Drop", examine shows
  the new text.
- Rename it while logged in: the menu changes without relog.
- Bank it, drop it, pick it up, region change (`clearCaches`), relog, server restart: still named, still the same
  key.
- A client reporting an old release gets no packet and is not logged out by it.
- The full scene suite passes file by file with the new client and server. Report to the coordinator with commit
  ids, for the client version bump and the merge.

### Phase 5: convert The Unholy Grail

The canon is the host's volume, and `canon.sh pull` overwrites this checkout's copy, so the conversion is not a
commit here: after the deploy, the keeper sends these four with `dq_item` (quest `dq:the_unholy_grail`), then
`canon.sh pull` brings `saga.json` and `ids.json` here to commit.

```json
[
    {
        "id": "lancelot_grail",
        "clone": "rs:steel_med_helm",
        "name": "Lancelot's grail",
        "examine": "A grail, Sir Lancelot insists. It has a visor.",
        "wearable": false,
        "replaces": { "item": "rs:steel_med_helm", "acts": [1, 2], "when": [{ "flag": "got_lancelot" }] },
        "as": "Sir Lancelot's grail, which looks a great deal like a polished helmet"
    },
    {
        "id": "gawain_grail",
        "clone": "rs:bowl",
        "name": "Gawain's grail",
        "examine": "A grail, Sir Gawain insists. It smells of soup.",
        "replaces": { "item": "rs:bowl", "acts": [1, 2], "when": [{ "flag": "got_gawain" }] },
        "as": "Sir Gawain's grail, a hermit's wooden soup bowl"
    },
    {
        "id": "kay_grail",
        "clone": "rs:jug",
        "name": "Kay's grail",
        "examine": "A grail, Sir Kay insists. There is gravy at the bottom.",
        "replaces": { "item": "rs:jug", "acts": [1, 2], "when": [{ "flag": "got_kay" }] },
        "as": "Sir Kay's grail, a jug from behind the third cauldron"
    },
    {
        "id": "holy_grail",
        "clone": "rs:holy_grail",
        "examine": "It is very plain.",
        "replaces": { "item": "rs:holy_grail", "acts": [5], "when": [{ "flag": "got_grail" }] },
        "as": "The Holy Grail. It is very plain."
    }
]
```

`replaces` (built in `b3755764`): at a player's first login after the change, an own item with it is considered
once; if the player is in one of its acts, its conditions hold, the quest is not complete and they hold the ordinary
item but not the quest's, one ordinary item in the pack becomes the quest's. Otherwise nothing is swapped, ever.

Exit, met on a copy: the quest's scene plays through 12 of 12 against the converted copy (ledger 30000 to 30003), and
the host saves hold no player mid-quest (every account was reset), so no swap is owed.

### Phase 6: fixes found while planning phases 7 to 9

Evidence from mapping every place an item is created, moved or read (feat/dynamic-quest-system at `f7057a64`):

- **Item ids above 32767 are read as negative in two inbound packets**: examine (`examine.packet.ts:7`) and one item
  option variant (`item-interaction.packet.ts:47`) read a signed short. Every other item id read is unsigned. Quest
  items have ids from 30000 and provisional ones from 60000, so examining a provisional item, or that option on one,
  fails. Phase 4's scenes used 30000 to 30003 and never crossed it. Fix: read unsigned; scene with an id of 60000 up
  through every inventory action, examine and the item option.
- **Config examine text is never shown.** The examine packet carries only an id and answers from
  `data/config/examine-item-data.yaml`; the item config's `examine` (static items, and every quest item's) is loaded
  and never read. Fix: the config's examine where it has one, the yaml otherwise; a scene examines a quest item.
- Seen along the way, left to their owners unless they get in the way of phase 8: the shop buy path always uses
  inventory slot 0 (`buy-from-shop.plugin.ts:79`) and sends a debug line with the item key; selling, banking and
  depositing ignore the clicked slot; `despawnWorldItem` removes the first ground item with the same id and amount,
  not the one passed; ground item amounts go out as a short; the quest `take` of a stackable can take fewer than
  asked.

### Phase 7: a quest item's own stats

An own saga item (saga or beat) may set what a wearable clone does, over the clone's:

```json
"equipment": {
    "requirements": { "skills": { "attack": 40 } },
    "offensive": { "stab": 30, "slash": 25, "crush": 0, "magic": 0, "ranged": 0, "speed": 5 },
    "defensive": { "stab": 0, "slash": 0, "crush": 0, "magic": 0, "ranged": 0 },
    "skill": { "strength": 28, "prayer": 2 },
    "weapon": { "style": "slash_sword", "animations": { "attack": { "slash": 390 }, "block": 388 } }
}
```

- Merged over the clone's `equipmentData` field by field. Slot and equipment type stay the clone's: the worn models
  belong to them (a helm's models cannot be worn as a body). A clone with no equipment data, or `wearable: false`, may
  not set any: there is nothing to wear.
- Every consumer already reads stats by id through `findItem` (bonuses and the stats screen `player.ts:1569-1597`,
  `1325-1345`; weapon speed, style, range and animations `combat/core/weapons.ts`, `attack-styles.ts`; can-equip
  `player.ts:1193-1217`), and a declared item is registered in the item maps, so they read the quest item's stats
  with no change. The exit proves it, not the reading.
- Validation, as errors: known skill names and levels 1 to 99; bonuses whole numbers within the range the static
  items use for that slot (computed from data/config/items, not written down); speed 1 to 10 ticks; a weapon style
  from the combat style table; animation ids that are sequences in the cache. As warnings, for the keeper: a total of
  bonuses above the best static item in that slot. Balance stays the keeper's judgement.

Exit: unit tests for the merge and every validation rule; a scene in which the player wields a quest weapon with its
own stats, the stats screen shows them, the combat tab names its style, a hit uses its speed and animation, and
requirements refuse a player below them.

### Phase 8: per-item data

**As built (`0897b54b`), where it differs from the text below:** `ItemData` holds `durability` only, the one field
content uses; charges, finder and inscription are added with the first thing that needs them, rather than shipped
unused. A per-stack name for a quest is a quest item cloned from another quest item (`"clone": "dq:<quest>/cup"`,
its own name): its own key and id, sent by the definition packet; nothing else was needed. No "Check" option (2006
showed a piece's stage, not its points).


**Model.** `Item` gains `data?: ItemData`, absent for every existing item:
`{ durability?: number; charges?: number; finder?: string; inscription?: string }`, closed (unknown fields are
refused). The client still sees only ids, so **whatever must look different gets its own id**: the server never
shows the client one id while holding another. Evidence: every inbound item packet names the item by id (and the slot)
and the server checks that id against the slot's (`item-interaction.packet.ts`, `drop-item.packet.ts:13`, the
item-on-x packets); examine and pickup send the id alone; names, menus and icons in the client come from the
definition for that id. A display id that differs from the stored id would make nearly every action fail or need a
translation at every inbound packet.

- **Display state to id** (the operator doc's resolver): a family declares how data maps to ids. Barrows: durability
  maps to the five stage ids the 435 cache already has (`rs:dharoks_helm_100` 4880 down to `_0` 4884). A stack's id
  is always `display(type, data)`; when data changes across a stage boundary the slot's id changes with it.
- **Per-stack name or inscription: no new client packet.** A stack whose name differs gets a variant id: a dynamic
  item cloned from its type with that name, sent with the existing definition packet, from the ledger (ids
  30000-59999), one id per distinct (type, display) pair, reused by every stack that shows the same. A per-slot name
  packet would need changes to how the client draws every item widget and menu; the definition packet already does
  the job, and examine and the menu then follow the id with no further change.
- **Data that does not change the look** (exact durability within a stage, charges, finder) stays on the stack and
  shows through the server: examine for what the id determines, and a "Check" option (the option packet names the
  slot, examine does not) for charges and durability, as 2006 did for charged items.

**Stacking.** Two stacks merge only when id and data are equal (`ItemContainer.add`, `addStacking`; today they merge
by id and rebuild the slot, dropping data, `item-container.ts:161-176`, `210-216`). Items with data are not noted.

**Where data must survive**, from the map (about 70 sites rebuild `{ itemId, amount }`; most are skills replacing an
item with another and never see data): the container merge; bank deposit and withdraw (made slot-aware for items with
data; they ignore the clicked slot today); equip and unequip (move references: kept); ground items (`WorldItem` gains
data; spawn, respawn, despawn by object, not by id and amount; pickup of a tile with several same-id stacks takes the
first and keeps its data); death (`death-drops.ts` keeps data on kept and dropped stacks); arena held items; saves.
**There is no player-to-player trade**: when one is built it carries the stack.

**Saves.** `SavedItem` gains `data`. The key written stays the key of the id shown (`rs:dharoks_helm_75`), so an older
server, or a rollback, still loads the right stage; a family resolves the display id again from (type, data) on load.
Legacy read path: a save without data loads as today; a Barrows stage id with no data decodes to its family with the
durability at the top of that stage. Migrator: `saves:migrate` compares data too; dry run on read-only copies of the
host saves (no data today, so the dry run proves the legacy path), then the live volume at an empty-server deploy with a
backup taken first.

**Barrows, the proof.** One item per piece with durability; the cache's stage ids for display; degrading while worn in
combat; the stage changes as durability crosses each quarter; broken at 0.

The rules, checked 2026-12-15 (2004scape has no Barrows: they came in 2005). The RuneScape wiki's history: degradation
began on 17 May 2005, and the 100/75/50/25/0 stages ran unchanged until 1 September 2015, so late 2006 had them. The
mechanics are from the Old School wiki (OSRS is the August 2007 game, the closest record of late 2006; its numbers come
from Jagex's own posts):
- 1000 points per piece, four quarters of 250: 15 hours of combat. One point on entering combat, then one per 90
  ticks while still in combat, attacking or attacked, whether or not damage is taken.
- A fresh piece has no number; the first use in combat makes it "100". Then 75, 50, 25 at each quarter, and 0.
- 0 is broken: no bonuses, cannot be equipped; a piece that breaks while worn stays on until removed.
- Dropped, any piece becomes 0.
- Repair: 100 coins per missing point for a weapon, 90 a body, 80 legs, 60 a helm (a broken helm is 60,000), at Bob in
  Lumbridge among others.
- Traded only fully repaired or fully broken.
- Death, where the sources are silent: the only rule found is a 2015 change protecting degraded pieces outside PvP.
  Before it, a lost piece was dropped, and dropping breaks it. Chosen, as the simplest consistent with both: kept
  pieces keep their points, lost pieces drop broken (0).
- Not built: a "Check" option. Nothing in 2006 showed a piece's exact points; the stage is what players saw.

Exit:
- Round trip over every id in every family: `display(decode(id)) === id`; every family id decodes to exactly one
  (type, data).
- Unit tests for the stacking rule, each surviving path, and the save format with its legacy read path; the migrator
  dry run on host save copies with zero unmapped and zero changed.
- Scene: a Barrows piece worn in combat degrades and its icon and name change at the stage; it survives bank,
  drop and pickup, death, save and load with its exact durability; "Check" reports it; two pieces at different
  durability never stack. A second scene: an inscribed quest item shows its own name in the client and keeps it.

### Phase 9: live changes to normal items

**As built (`f85d631e`):** as below, with the edits applied by laying them over the configs as the loader reads them
(so presets, variations and the cache block resolve as from files), only top-level item keys editable, and `canon.sh
push` guarding ids.json and item-edits.json against an older copy (promised in phase 3, built here).


Editing a static (`rs:`) item reaches online clients without a restart, as quest items do:

- **What may change live**: server facts (equipment data, weight, examine, metadata) and the client definition's
  name, options, colours, value and model choice among existing models. Not live: a new key (the registry is read-only
  on the host; quest items are the way to add), noting and stack sizes (they change derived ids).
- **How it arrives**: an admin op and MCP tool `item_edit` (keeper or operator) with a partial config for one key,
  and `items_reload`, which reads data/config/items again (for a developer's machine, or files copied into the
  container). The server validates, applies server facts at once, re-encodes the definition, and sends it to every
  client with the definitions bit, and at login to every later one.
- **Built cache and the stale notice**: the built cache always encodes committed config. Live edits are overrides on
  top, kept as a list, sent at login. A client's archive CRC therefore still matches the boot build, so a live-updated
  client is not told to restart. The edits are kept in a file beside the quest canon (see question 1), so they survive
  a restart and come back here with `canon.sh pull`; `items fold-edits` writes them into data/config/items to commit.
  The next build then encodes them: exit test that the bytes the server sent for an edited item equal that item's
  file in the build made after folding. After that deploy, clients started before it are told to restart, which is
  correct: their cache is older.
- Clients without the definitions bit do not see live client-visible edits (v4 makes that every client).

Exit: unit tests (apply, validate, refuse what may not change, the fold and the byte equality); a scene: an item's
name, options and colours change in a logged-in client, its stats change in the stats screen, the same client is not
told to restart at its next login, and a server restart keeps the edit.

### Phase 9b: new static items on a running server

**As built:** as below, with the coordinator's decisions (2026-12-15): an added item is live-only, in
item-additions.json and nowhere else, until someone runs `items fold-additions` on a pulled copy (nothing folds by
itself, a deploy never does); the 20000 split; phase 7's stat limits for operator items too, warnings above the best.
What came out of building it:

- Every live change, an edit too, is judged on the item the loader makes of it before anything is written
  (`loadLiveItems`, then `applyItems`), one at a time (`liveItemChange`). Phase 9's `item_edit` wrote the edit and
  took the whole key's edit back on a failure, losing an earlier one; that is gone with it.
- The checks (`live-item-checks.ts`) report only what the change brought, so an item's own old quirks never block an
  unrelated edit, and a clone starts from its source's. Limits come from the committed items only: a live item never
  widens the range for the next.
- `items fold-additions` refuses a key the files already define, and is run before `fold-edits`.
- The harness gained `Scene.relog` (a server-side logout, the same client logs in again) and a placement that logs in
  with a save the server wrote, for the restart.
- Mod namespaces (operator, 2026-12-16): an item made live is keyed `<namespace>:<slug>` (promises:hennings_whip),
  apart from the game's rs: items. The namespace is a mod's, a content author or pack named like a GitHub account,
  given outright to item_add (never taken from who is logged in or holds the item): lower case letters and digits,
  `_` or `-` inside, never at either end (item files read `___` keys as comments); rs, dq and the harness's ref kinds
  are reserved. The ledger records who made it (`by`) and when, apart from the key. The fold puts it in
  `added/<namespace>.json`, where validate expects exactly that namespace's keys. Live edits work on it (only dq: is
  refused). `item_rename` gives a live item a new key at the same ids, and the old key, the note's too, stays as an
  alias: saves, ledger merges and `saves:migrate` (which now reads the canon's ledgers) resolve it. Quest, boss and
  cutscene content still names rs: items only. Mods as packages are MODS-PLAN.md. The harness cannot click inside the bank's containers, so the scene
  sends the bank the item actions the client's clicks would, and reads what the client draws.

The operator's ask: "we need support for those changes on the fly". Adding an `rs:` item takes a commit, a local build
for its registry id, a deploy and a restart of every client (rs:hennings_whip, `e280b872`, group version 132). A live
edit was the wrong tool for it: it changes every abyssal whip.

**What was checked before planning:**

- A live edit already reaches weapon_info and worn models: `equipment_data` (style, animations, special_attack, speed)
  and `cache.wear` are editable, and the probe of an edit giving rs:abyssal_whip a longsword's style, animations and
  special came out of the loader with all three. Combat reads them through `findItem` at every use. What is missing is
  checking them (a special key with no handler, an animation the cache lacks) and telling wearers: the combat tab is
  only redrawn on `equipment_change`, so a wearer keeps the old styles and special bar until re-wielding.
- The client needs no change. A pushed definition works for any id (`ItemDefinition.forId` reads `overrides` first),
  and `override()` already drops the definition, models, icons and the player model cache, so a new worn model shows.
  `ItemDefinition.count` is only used by the chatbox item search.
- Notes are cheap. The loader makes `<key>:noted` from `cache.noted` with an id of its own; a live item needs a
  second id for it and the client builds the note from opcodes 97 and 98, which it already does for pushed items.
- The build writes every id from 0 up, absent ones as empty files; ids up to 29999 instead of 9932 grow the item
  group by 50 bytes compressed (measured).
- Saves store the key: one holding the item loads by key, so it loads the same before and after the fold as long as
  the id stays. A key nothing defines is set aside as unmapped with its slot, not lost (phase 1).

**Design:**

- **Ids.** 20000 - 29999 is for static items born live. The registry's own counter stops at 20000 (`assign` refuses
  past it; it is at 9933), so a developer's new item and a live one can never take the same id, whichever reaches git
  first. `seed` accepts the live range without moving the counter. The build writes up to the highest id.
- **The ledger.** `data/quests/dynamic/item-additions.json`, beside item-edits.json in the canon volume:
  `{ next, ids: { key: id }, items: { key: { file, config } } }`. `ids` is append-only, as ids.json is: a note gets
  its own entry. `config` is a full raw item config, as in data/config/items; a clone is copied in full at creation,
  so a later change to the source never changes the new item. `file` is where the fold puts it (default: the
  source's file, as whips.json for the whip). The quest loader and validator ignore it (they read saga folders only);
  `canon.sh` carries it, and its push guard refuses a copy missing an id or an unfolded item the host has.
- **Loading.** The config loader takes the ledger's items as entries beside the files', and the registry (a read-only
  copy on the host) is seeded with the ledger's ids before them, so an added item is loaded like a file item:
  presets, equipment data, notes, `findItem`, `gameId`, saves, containers, banks. Live edits lay over them as over any
  item. Loaded in setupConfig before the world opens, so no save loads before them. An entry whose key the files
  already define at the same id has been folded and is skipped; at another id it stops the boot, as a ledger
  disagreement does.
- **`item_add`** (admin op and runejs-quests MCP tool; keeper or operator): `{ key, clone?, config?, edit?, file? }`,
  exactly one of `clone` and `config`. Refused when:
  - the key is not a new `rs:` key: one the registry has ever had, a ledger key, or a `dq:` key;
  - the clone is not an item's own entry (a note, a stack size, a variation);
  - the config fails the items tool's checks (schema, presets, existing models);
  - an override breaks the edit rules (no slot change, no textures, no stack sizes);
  - the stats are outside the game's range for the slot. Phase 7's rules apply, with warnings above the best item in
    the slot for the keeper to judge.
  `noted` is allowed (two ids), and `stack_variants` refused. On success the items are reloaded, the definitions go to
  feature clients now and at every login, and a client without the feature is turned away, as for quest items.
- **No delete.** An added item stays until folded; to retire it, fold it and remove it in git like any static item.
  Its name, options, stats and models change with `item_edit`.
- **More live fields (item 2).** For edits and additions alike, check what is now unchecked:
  - `weapon_info.style` names a style table;
  - animations are below the cache's sequence count;
  - `special_attack.key` names a registered special (swing or instant), with energy 1 to 100;
  - speed and attack range lie in the game's range.
  When a main-hand item changes, its wearers' combat tab is redrawn (`showAttackStyleTab`), and an armed special is
  disarmed if the weapon no longer has one. Worn models need nothing new beyond a scene check.
- **The fold.** `items fold-edits` also takes the additions file. It writes each item's config into its file, seeds
  the registry with its id and its note's, and removes the config from the pulled copy, keeping the ids. Then the
  edits are folded as now. The next build encodes the item at the same id.
- **The stale-cache notice.** An addition never changes the build, so no client is told to restart for it. After the
  fold's deploy the group's version moves and clients started before it are told, as for any deploy.

**Exit.**

- Unit tests:
  - ids: the counter stops at 20000; `seed` in the live range; the build writes up to the highest id;
  - the ledger: append-only; merge and disagreement;
  - `item_add` validation;
  - the definition sent for an added item (and its note) equals its file in a build made after folding;
  - a save holding the item, written before the fold, loads the same item, id and data after it;
  - the weapon_info checks.
- Scene, on client 86490 with a temporary canon copy:
  - `item_add` clones rs:abyssal_whip with a new name, colours, stats and a different special;
  - a logged-in client shows the name at once; the item is given, wielded (bonuses, the new special bar) and banked,
    then withdrawn as a note and back;
  - relog, then a server restart: all intact, and the client is never told its cache is stale;
  - a legacy client is turned away;
  - an `item_edit` changes the item's special and a wearer's combat tab follows.
- The full scene suite before merge-ready.

### Phase 10: NPCs. Phase 11: objects and varbits.

Each gets its own short plan section before it starts, following phases 0, 3 and 4 for its group, with the round
trip over every id of the group, the shuffle test, and a scene: a boss shows its own name; a quest prop shows its
own options and changes state for one player only.

## 4. Decisions (coordinator, 2026-12-15)

1. Encoders and update server move into the server repo: a working host build is non-negotiable.
2. Convert The Unholy Grail's four items. Every account was reset and nobody has progressed; still, on login swap
   an old plain item for the quest copy only when the player's quest state says the quest gave it (for example
   `got_lancelot` plus a steel med helm). Never swap an item owned for other reasons; when unsure, leave it.
3. Game masters declare items in staged beats, the keeper merges; ids only at merge (section 2.3).
4. The client is the coordinator's to version. The change goes on a branch off client master; it gets the next
   version, and `minimumClientVersion` rises to match when the server starts sending the packet.
5. Read-only copies of host saves into the scratchpad (`ssh henning@192.168.2.95`,
   `docker exec runejs-runejs-1 cat data/saves/<name>.json`). Never write to the host.
6. Stale-cache restart notice, only when the static cache changed, worded like the version check (section 2.5).
7. Retire `feat/item-store` once its work is on `feat/cache-data` and verified: remove the `RuneJS/item-store`
   worktrees, keep the branch as tag `archive/item-store`.

Reports go to the coordinator at each phase's exit check, with commit ids from git output.

## 5. Open questions for phases 6 to 9

1. **Where live edits to normal items are kept on the host.** Proposed: `data/quests/dynamic/item-edits.json` in the
   canon volume, the only volume that already travels to git (`canon.sh pull`). It is not quest data; the clean
   alternative is a fourth volume, which is a host compose change for docker-host-management.
2. **Barrows rules in late 2006**: settled from the wikis, phase 8 lists them with their sources.
3. **Stat bounds for quest items**: hard limits from the static items' range per slot, a warning above the best static
   item in the slot, the keeper deciding the rest. Or stricter (refuse anything above the best static item)?
4. **Variant ids for per-stack names** come from the same ledger as quest items (30000-59999), one per distinct name
   shown. Acceptable, or should inscriptions be limited (to quest items, say)?
5. **Examine precedence**: config examine over the yaml file for every item, which changes the text of any static item
   whose config examine differs from the yaml. Or config examine only for quest items?
