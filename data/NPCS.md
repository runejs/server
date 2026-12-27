# NPC definitions

For whoever fills in NPC configs. This says what the server reads from an NPC's config, what each field does in
a fight, and where the numbers come from, so an NPC written now does not need a second pass.

Written 2026-09-06 against the combat work on `feat/tick-queue-clean`. The schema is `NpcServerConfig` in
`src/engine/config/npc-config.ts`; the combat plugins that read it are under `src/plugins/combat/`. The
companion for items is `data/EQUIPMENT.md`.

## Where things live

NPCs are JSON under `data/config/npcs/`, one area or family per file: `goblins.json`, `lumbridge.json`,
`animals.json`. Put a new NPC in the file its family or area already has; make a new file for a new one. A file
is an object of NPCs keyed `rs:<name>` in snake case, unique across every file, plus an optional `presets`
object of partial NPCs that others `extends`. Keys are lower case: `rs:Giant_rat` in `port-sarim.json` is the
one exception and a mistake to leave behind, not a convention.

Where an NPC stands is a separate file: `data/config/npc-spawns/<area>/<file>.json`, a list of
`{ "npc": "rs:key", "spawn_x", "spawn_y", "movement_radius" }` (and `"spawn_level"` above ground). The
`movement_radius` is the NPC's wander range and, unless the combat block says otherwise, how far it will chase
a target beyond that (two tiles more).

Players must be able to get there. `npm run ways:check` walks the map from where they land, takes every door, ladder and ship
that answers, and fails on an NPC that does something, or a rock or altar that gives something, where nobody can come. Open the
way in with it, or give the reason with `--add "quest: <its name>"` (`src/tools/ways/known-unreached.json`).

A monster must do something, too. `npm run idle:check` sets every one that fights on a player, in the open and with railings between, and fails on
one that stands there and neither attacks nor moves nor lets go; one that rightly does has its reason in
`src/tools/idle-monsters/known-idle.json`.

```json
{
    "presets": {
        "rs:giant_rat_base": {
            "killable": true,
            "respawn_time": 60,
            "skills": { "hitpoints": 5, "attack": 2, "strength": 3, "defence": 2 },
            "offensive_stats": { "speed": 4, "attack": 0, "strength": 0 },
            "defensive_stats": { "stab": 0, "slash": 0, "crush": 0, "magic": 0, "ranged": 0 },
            "combat": { "type": "melee", "attack_type": "stab", "sounds": { "attack": 8, "defend": 7, "death": 6 } },
            "animations": { "attack": 138, "defend": 139, "death": 141 },
            "drop_table": [
                { "itemKey": "rs:bones", "frequency": "always", "amount": 1 },
                { "itemKey": "rs:raw_rat_meat", "frequency": "always", "amount": 1 }
            ],
            "metadata": { "level": 3, "wikiId": "Giant_rat" }
        }
    },
    "rs:giant_rat": { "extends": "rs:giant_rat_base", "game_id": 86 },
    "rs:giant_rat_2": { "extends": "rs:giant_rat_base", "game_id": 4924 }
}
```

The NPC's name, combat level, size (the cache's `boundary`), right-click options, walk and stand animations and
models come from the game cache by `game_id` and are merged in; do not write them. `variations` (a list of
`{ "suffix", ...overrides }`) makes `rs:name:suffix` NPCs that share the base; the loader merges the raw
variation over the raw base before translating, so a variation can change one field of a nested block. The
guards in `guards.json` are the worked example: one melee base, a crossbowman as a variation.

## Every field, and who reads it

| Field | Type | Read by | Notes |
| --- | --- | --- | --- |
| `game_id` | number | everything | The cache NPC id. Required. The OSRS wiki's id is the same for anything that existed in 2006 |
| `extends` | string or list | loader | Preset keys to merge under this NPC |
| `killable` | boolean | nothing yet | Write `true` for anything with a combat block; a later pass will refuse attacks on the others by it |
| `respawn_time` | number | respawn | Ticks between the body vanishing and the NPC returning. The wiki's "Respawn time" in seconds × 5/3; 2004scape's `respawnrate` is already in ticks |
| `skills` | object | rolls, hitpoints | `hitpoints`, `attack`, `strength`, `defence`, `magic`, `ranged`, lower case. Absent skills are 1. Hitpoints here is the full bar; the bar comes back a point a minute |
| `offensive_stats.speed` | number | attack timer | Ticks between attacks; 4 when absent. The wiki's "Attack speed" |
| `offensive_stats.attack` | number | accuracy | The attack bonus, the wiki's "Attack bonus" (2004scape `attackbonus`); may be negative |
| `offensive_stats.strength` | number | max hit | The strength bonus (`strengthbonus`) |
| `offensive_stats.magic`, `magic_strength` | number | magic NPCs | Magic attack bonus; the strength is unused until magic damage bonuses exist |
| `offensive_stats.ranged`, `ranged_strength` | number | ranged NPCs | Ranged attack and ranged strength bonuses |
| `defensive_stats` | object | the player's hit roll | `stab`, `slash`, `crush`, `magic`, `ranged` defence bonuses, zeros included; may be negative |
| `combat` | object | everything below | Absent means the NPC cannot be attacked at all ("You can't attack this npc.") |
| `combat.type` | enum | attack strategy | `melee` (default), `ranged` or `magic` |
| `combat.attack_type` | enum | the NPC's hit roll | Which of the player's defence bonuses it rolls against: `stab`, `slash`, `crush` (default), `ranged`, `magic`. 2004scape's `damagetype` |
| `combat.aggressive` | boolean | hunting | Attacks players in range on its own; only players of no more than twice its combat level. 2004scape has it when a `huntmode` line is present |
| `combat.aggression_radius` | number | hunting | Tiles around it that it watches; 3 when absent. 2004scape's `huntrange` |
| `combat.attack_range` | number | reach | Tiles it can attack from; 1 for melee. A ranged or magic NPC needs a line of sight beyond 1 |
| `combat.max_range` | number | leash | Tiles from its spawn it will pursue to; the spawn's `movement_radius` plus 2 when absent. 2004scape's `maxrange` |
| `combat.retaliates` | boolean | being hit | Fights back when hit; `true` when absent. Chickens do not |
| `combat.death_ticks` | number | death | Ticks the death animation is given before the body goes; 2 when absent |
| `combat.projectile` | object | ranged NPCs | `{ "launch": 19, "travel": 10 }`, the graphic over its head and the one that flies; the same ids as the ammunition's `metadata.projectile` |
| `combat.ammunition` | string | ranged NPCs | Item key of what it shoots, so one in five falls at the target's feet |
| `combat.spell` | string | magic NPCs | Key from `data/config/combat-spells.json`, e.g. `rs:fire_strike`; the cast plays that spell's graphics and sounds |
| `combat.retreat_hitpoints` | number | fleeing | At or below this it stops fighting and runs; chickens use 1 |
| `combat.poison_severity` | number | poison | A hit of more than nothing leaves this severity on the target; the poison scorpion's 15 |
| `combat.sounds` | object | sounds | `{ "attack", "defend", "death" }` synth ids: the attack to the player struck, the block to whoever struck it, the death to everyone within twelve tiles |
| `animations` | object | animations | `attack` (one id, or a list to pick from at random), `defend`, `death`. Required for anything with a combat block; without a death animation the player's 836 plays |
| `drop_table` | list | death | `{ "itemKey", "frequency", "amount", "amountMax", "questRequirement" }`; `frequency` is `"always"` or a fraction `"1/128"`; `amountMax` makes a random amount; `questRequirement` gates a drop on `{ "questId", "stage" }`; `ground` (`"above"` or `"below"`) one on where the killer stands |
| `___nothing` | object | – | `{ "drops": "<who says so>" }`: why it rightly leaves nothing. `npm run monsters:check` fails on a spawned monster that can be fought, drops nothing and gives no reason; one whose drops are still to come has its reason in `src/tools/hollow-monsters/known-dropless.json` |
| `metadata.level` | number | nothing | The combat level, for the reader; the game shows the cache's |
| `metadata.wikiId` | string | nothing | The wiki page name, `Giant_rat` for `https://oldschool.runescape.wiki/w/Giant_rat` |

## How the numbers are used

The rolls are the 2004scape ones, which are OSRS's: an NPC's effective level is the skill plus 9, and a roll is
`effective × (bonus + 64)`. Accuracy rolls its attack against the target's defence; the max hit is
`floor(0.5 + effective strength × (strength bonus + 64) / 640)`. So a goblin with strength 1 and a strength
bonus of −15 hits for at most `floor(0.5 + 10 × 49 / 640)` = 1, and a scorpion with strength 12 and no bonus
for `floor(0.5 + 21 × 64 / 640)` = 2, as the wiki says. Check a new NPC's max hit against the wiki's before
moving on: it is the quickest way to catch a wrong strength or bonus.

The wiki's "Aggressive: Yes" is `aggressive: true`; its "Poisonous" is `poison_severity`; its "Attack style"
is `attack_type` for melee and `type` for the rest. Size is not written: the cache knows it, and a two-tile
NPC is reached and hit as two tiles.

## Animations and sounds

Nothing checks the ids when the NPC is loaded: a wrong animation shows as the NPC standing still or the
client dropping it, so watch a new NPC in a scene (below) before moving on. The ids come from 2004scape's
packs, which the 435 cache shares for anything from 2004:

- `data/src/pack/seq.pack` in the 2004scape clone lists animations as `id=name`; the NPC's `.npc` config (or
  `_unpack/all.npc`) names them: `param=attack_anim,giantrat_attack` → `138=giantrat_attack`.
- Sounds are the one thing the 2004scape packs get wrong for this cache: its `synth.pack` numbers sounds 0 to
  434 in the 2004 order, while the 435 cache uses the numbering OSRS still has. Take the *name* from the NPC's
  config (`param=defend_sound,rat_hit`) and the id from the OSRS wiki's "List of sound IDs", which carries the
  same names: `713: rat_hit`. Anything numbered 3239 or above is newer than this cache.
- `data/src/pack/npc.pack` maps the NPC's own id to its 2004scape name, which is how to find its entry:
  `86=giantrat`.

An NPC that 2004scape does not have (anything from after May 2004) takes its animations from the OSRS wiki's
infobox, where the ids are the same for content that existed in 2006, and its sounds from a relative that
sounds the same in game.

## What to fill first

1. `game_id`, then `skills` and `respawn_time` from the wiki.
2. `offensive_stats`, `defensive_stats` and `combat.attack_type`, zeros and negatives included: the rolls read
   every one of them.
3. `animations`, all three; then `combat.sounds`.
4. `combat.aggressive` and `aggression_radius` where the wiki says aggressive; `retaliates: false` for the
   handful that run instead.
5. `drop_table`, `metadata`.

Ranged and magic NPCs add `type`, `attack_range`, and `projectile` with `ammunition` or `spell`. The guard
crossbowman in `guards.json` and the dark wizard in `wizards.json` are the examples.

## Checking a file

The files are strict JSON and the loader reads every file in the folder, so a stray comma takes every NPC in
that file down with it. A spawn that names a key with no config logs "Npc file not found" at start-up; the
Lumbridge scenes log a few of those today, from spawns written ahead of their NPCs. The fastest check of a new
NPC is a scene: place a player beside it, `scene.spawnNpc('rs:key', tile)`, and `scene.truth().npcs` shows its
hitpoints and target; the client's `look()` shows its name and options, `player.animation(id)` whether an
animation exists. `src/harness/npc-samples.scene.test.ts` fights the sample cow and giant rat this way and is
the pattern to copy for a new NPC.
