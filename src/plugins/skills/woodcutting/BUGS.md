# Woodcutting: bugs found and fixed, features added, and what the engine and cache cannot yet do

The plugin was rewritten against the late-2006 (revision 435) spec and validated by a lockstep scene test that
drives the real client. What the old plugin got wrong, and what is fixed:

## Fixed in the plugin

- **The success formula was inverted.** It read `random() * (baseChance + bonus) < level + bonus`, so trees with a
  low or negative base chance (teak, maple, hollow at 0; mahogany, yew, magic negative) succeeded on every swing,
  and higher-level trees were easier than lower ones. Replaced with `chance.ts`: per-tree odds out of 256,
  interpolated by level and scaled by axe speed, rolled once per swing. Verified statistically over seeded runs.

- **The chop-sound volume cycle never advanced.** `handleSoundCycle` took `currentTick % 3` but was called only on
  the 3-tick timer, so it always landed on the same volume. Every swing now plays one of the three axe-swing
  sounds at a normal volume; the dead cycle is gone.

- **The animation cadence was wrong and irregular.** The old loop re-sent the animation on `% 2` of a 3-tick wait.
  The swing is now sent every four ticks, the real chop cycle. Note the swing animation itself is ~1.3 ticks long
  (40 client cycles), so the player is briefly idle between swings; the scene test asserts both facts.

- **Axe item ids were the battleaxes.** The old plugin read `itemIds.axes.iron`/`steel` from the global
  `src/engine/world/config/item-ids.ts` list, where they point at 1363/1365, the battleaxes. Woodcutting now keeps
  its own cache-validated axe table (matching the `rs:*_axe` tags in `data/config/items/equipment/hatchets.json`):
  iron 1349, steel 1353, plus black (1361) and dragon (6739) with the 2006 levels (black 11, dragon 61 as of the
  August 2006 speed buff). The global id list is being retired and is not touched; note that smithing's forging
  table still reads the same wrong `itemIds.axes.iron`/`steel` entries, so it forges battleaxes where it means axes.

- **Trees were listed twice and farming-patch trees were choppable.** Dramen and hollow trees had duplicate,
  disagreeing entries; the willow and oak farming-patch objects (8487, 8467) were in the choppable set via the
  global `object-ids.ts` tree lists. Woodcutting now carries its own tree-to-stump table with one entry per tree,
  farming patches left to the Farming skill, and the dramen tree kept though it has no stump. The global list is
  left as-is.

- **Timing sits on the pipelines `TIMING-PIPELINES-PROPOSAL.md` keeps.** The swing loops use
  `TickQueue.requestTicks` without the `useGlobalTimer` option the proposal retires; regrowth and drop expiry
  use `schedule()` through the instance, which is world state.

- **Bird nests.** A nest now falls one swing in 256, rolled through the seeded RNG with the real odds (seeds most
  of the time, a ring about a third, an egg one time in a hundred), and lands as an owned ground item. The old
  code had no nests and rolled the full-inventory message's item name through the unseeded number source.

## Fixed in the engine

- **A map region flagged after `Player.tick()` was never sent.** The region packet only went out from
  `tick()`, right after movement was processed. A teleport made from a tick-queue continuation (the canoe's
  paddle handler, or anything that teleports after `await requestTicks(...)`) ran as a microtask after that
  check; the sync encoder still marked the movement as a region change, but the client was never sent the
  region, and `reset()` cleared the flag before the next tick. The server moved the player and the client kept
  its old region and position. The region is now sent at the start of `update()`, ahead of the sync packets.
  Found by the canoe scene test; written up in `TIMING-PIPELINES-PROPOSAL.md` as defect 6.

- **`updateClientConfig` chose the one-byte packet for any value not above 128, negatives included.** A config
  packs several varbits into one signed 32-bit word, so a varbit in the top lane (bits 24-31, as Edgeville's canoe
  station uses in config 674) with its high bit set produces a negative word that the byte packet truncated. The
  canoe stages never reach that bit, but the packet choice was wrong for any content that does; negative values
  now take the full-width packet. `setVarbit` in `src/engine/util/varbits.ts` is new: it writes one varbit's lane and sends the
  config, the way the client's own `setVarbitValue` does.

- **`spawnGameObject` deduped a tile by object type, ignoring the object id.** So `replaceGameObject` could not
  put a stump onto the tile a *spawned* tree occupied: the stump spawn no-oped and never reached the client. Real
  map trees are cache objects, so felling worked live and against real trees, but any content that spawns an object
  and later replaces it with another of the same type on the same tile (a stump over a tree, a door swung open)
  silently lost the replacement. The guard in `src/engine/world/instances.ts` now compares `objectId` too, so only
  the very same object spawned twice is a no-op. The scene matrix asserts the stump on every spawned falling tree.

## Features added after the rewrite, each validated through the client

- **Searching bird's nests** (`birds-nest.plugin.ts`): the nest is right-clicked in the inventory and "Search" chosen;
  the egg of its colour, a seed or a ring comes out and the nest is left empty in its slot. Nests, eggs, seeds and
  rings are defined in `data/config` (`items/skills/woodcutting.json`, `items/skills/farming.json`,
  `items/equipment/rings.json`); seed and ring odds are calibrated to the 2006 tables' shape, not sourced exactly.
- **The Varrock sawmill** (`src/plugins/npcs/varrock/sawmill-operator.plugin.ts`): the operator (cache NPC 4250,
  defined in `data/config/npcs/varrock.json`, spawned at the lumber yard) cuts wood, oak, teak and mahogany planks
  for 100, 250, 500 and 1500 coins each, through the "Buy-plank" dialogue, as many as asked, held and affordable.
- **Jungle chopping**: Karamja jungle trees and bushes ("Chop-down") are cut with a machete for 32 experience and
  nothing to carry, leaving the jungle stump. The cache does not distinguish light, medium and dense jungle, so all
  of it is treated as light jungle at level 10.
- **Tropical trees** (4845-4847) have no chop option in the cache and are scenery, not a gap.
- **Canoes** (`canoes/`): the four River Lum stations (Lumbridge, the Champions' Guild, Barbarian Village,
  Edgeville, at their exact map positions) are felled at level 12, shaped into a log, dugout, stable dugout or
  waka (12/27/42/57, for 30/60/90/150 experience) on the shaping interface, floated, and paddled from the river
  map to a station within the canoe's reach, or in a waka on to the Wilderness pond. Each station is one map
  object whose stage the server sets per player through its varbit (config 674, one 8-bit lane per station), so
  the client draws a standing tree, a canoe to shape, to float or to paddle as that player left it. The shaping
  interface lights the canoes the player has the level for (each canoe is a dim layer and a hidden lit layer;
  the server shows the right one), floating plays the push animation (3301), and the ride is the 2006 cutscene
  rebuilt from the cache: the player is put on the boat object (12167, drawn as their own canoe through varbit
  1843) in a hidden channel (1817,4514 with bullrush banks; 1845,4491 the cave, for the Wilderness), sits paddling
  (animation 3302) with the minimap blacked out and the side tabs blank, while bullrush or cave-scenery NPCs
  (3335-3339) drift past for twelve ticks, and is then landed with everything restored. `setMinimapState` is a
  new engine packet. The interfaces and their children are named in `data/config/widgets.json` under `canoe`;
  the Wilderness landing is placed from the 2006 map. Not done: the overhead "Off I go!" — the sync needs the
  chat Huffman-coded with the cache's table, and the engine has no Huffman encoder yet. The ride area is shared,
  not instanced, so two players riding at once would see each other.

  Harness note: where a lit layer is drawn the client files the row of the dim layer's text button beneath it,
  which is what a real click sends; the harness cannot yet attribute that row, so the canoe scene test presses
  those buttons through the server's button pipeline and drives everything else from the client.

## Not done, and why

- **Tree spirit random event.** The tree spirit NPCs (438-443) exist, but the engine has no NPC-initiated combat:
  `combat.ts` only defines combat styles, and nothing makes an NPC attack a player. A spawned spirit would stand
  there. Needs an aggression system first.
- **Woodcutting skillcape.** The cape, its trimmed form and the hood (9807-9809) exist, but Wilfred does not: the
  NPC store tops out at id 5045 with no skillcape master, so this cache predates the capes' 18 October 2006
  vendors. Nowhere authentic to buy it.
- **Canoes** are done: see the features list above.
- **Splitbark, Miscellania, the Tai Bwo Wannai rewards and Lost City's gate on the dramen tree** belong to
  Crafting, the kingdom, the minigame and the quest system respectively, not to woodcutting.

## A cache note, not a bug

- **Mahogany (object 9034) is a tall model** whose pick point projects above the viewport at the default camera
  pitch, so the client shows no menu for it until the camera is raised. The scene test raises the camera before
  chopping it. This is why the harness gained a `camera` action.
