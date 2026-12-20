# Equipment definitions

For whoever fills in item configs. This says what the server reads from an item's config today, what the combat
work will read next, and where the numbers come from, so an item written now does not need a second pass.

Written 2026-09-05 against the combat work on `feat/tick-queue-clean`. The schema is `ItemConfiguration` in
`src/engine/config/item-config.ts`; the attack style tables are `data/config/combat-styles.json`.

## Where things live

Items are JSON under `data/config/items/`, one family per file: `equipment/daggers.json`,
`equipment/standard-metals/bronze-weapons.json`, and so on. Put a new item in the file its family already has;
make a new file for a new family. A file is an object of items keyed `rs:<name>` in snake case, unique across
every file, plus an optional `presets` object of partial items that others `extends`.

```json
{
    "presets": {
        "rs:bronze_weapon_base": {
            "tradable": true,
            "equippable": true,
            "equipment_data": { "requirements": { "skills": { "attack": 1 } } },
            "groups": ["bronze_metal", "equipment", "weapon"]
        }
    },
    "rs:bronze_scimitar": {
        "extends": "rs:bronze_weapon_base",
        "examine": "A vicious, curved sword.",
        "weight": 1.814,
        "equipment_data": {
            "equipment_slot": "main_hand",
            "equipment_type": "one_handed",
            "offensive_bonuses": { "speed": 4, "stab": 1, "slash": 7, "crush": -2, "magic": 0, "ranged": 0 },
            "defensive_bonuses": { "stab": 0, "slash": 1, "crush": 0, "magic": 0, "ranged": 0 },
            "skill_bonuses": { "strength": 6, "prayer": 0 },
            "weapon_info": {
                "style": "slash_sword",
                "animations": { "attack": { "slash": 451, "stab": 412 }, "block": 404 }
            }
        },
        "groups": ["main_hand", "scimitar"],
        "cache": {
            "name": "Bronze scimitar",
            "value": 32,
            "inventory_options": [null, "Wield", null, null, null],
            "model": { "inventory": 2373, "zoom": 1040, "rotation_x": 464, "rotation_y": 1208, "offset_x": 2 },
            "wear": { "male": [2420, -1, -1], "female": [2420, -1, -1], "male_offset": 0, "female_offset": 0 },
            "noted": true
        }
    }
}
```

The item has no id in the file. `data/config/item-registry.json` gives every key its id, once, and never changes it;
a key the registry has not seen gets the next free id when the server boots, and the registry is saved and
committed with the change. The `cache` block is what the client sees: name, value, stackability, the options,
the models. It is written in full for every item (the import from the 435 cache wrote it for everything that
existed in 2006), and the cache the client downloads is built from it. `noted: true` makes `rs:name:noted`, the
note for the item, without another entry. A `cache` block is atomic: a variation's replaces its base's whole,
and a preset never carries one. `variations` (a list of `{ "suffix", ...overrides }`) makes `rs:name:suffix`
items that share the base's server-side fields, used for things like poisoned weapons and charged jewellery.

## Every field, and who reads it

| Field | Type | Read by | Notes |
|---|---|---|---|
| `cache` | object | the client, via the built cache | Required on every item. `name`, `value`, `stackable`, `members`, `inventory_options`, `ground_options` (five slots, `null` for empty, never "Hidden"), `model`, `wear`, `colours` (the only swap: a 435 item has no texture opcode), `rendering`, `team`, `noted`, `stack_variants`. See `src/engine/config/item-cache-config.ts` for each field's opcode |
| `extends` | string or list | loader | Preset keys to merge under this item |
| `examine` | string | Examine option | The wiki's examine text |
| `weight` | number | run energy | Kilograms, from the wiki; running costs more the heavier the load, to 64 kg |
| `tradable` | boolean | trading, shops | |
| `equippable` | boolean | equip option | Required true for equipment |
| `groups` | list of strings | content filters | Free tags. Conventions: the slot (`main_hand`, `legs`), the material (`bronze_metal`), `equipment`, `weapon`, the class (`dagger`, `scimitar`) |
| `metadata` | object | plugins | Free; `wikiId` is the wiki page name. See "fields to write now for later" |
| `equipment_data.equipment_slot` | enum | equipping | `head`, `back`, `neck`, `main_hand`, `torso`, `off_hand`, `legs`, `hands`, `feet`, `ring`, `quiver`. Required for equipment |
| `equipment_data.equipment_type` | enum | appearance, equipping | Head, by what of the wearer's head it hides: `hat` nothing (hats), `medium_helmet` the hair (med helms, coifs), `helmet` hair and beard (full helms), `mask` the beard; the cache's hair and jaw wear slots decide it (OSRS cache, matched by id where the worn models are the same). An untyped head item shows as a `medium_helmet`. Torso: `full_top` hides the arms (platebodies), `torso` shows them (chainbodies, leather); the cache decides it, as a body whose wear block has a second male model (its sleeves) is a `full_top` and one without is a `torso`, whose wearer's own arms show. Main hand: `one_handed` or `two_handed`; two-handed unequips the shield |
| `equipment_data.requirements.skills` | object | equipping | `{ "attack": 20, "defence": 20 }`; skill names in lower case |
| `equipment_data.requirements.quests` | object | equipping | `{ "<questId>": <stage> }` |
| `equipment_data.offensive_bonuses` | object | combat | `speed` (weapons, in ticks) and the wiki's "Attack bonus" row: `stab`, `slash`, `crush`, `magic`, `ranged` |
| `equipment_data.defensive_bonuses` | object | combat | The wiki's "Defence bonus" row: `stab`, `slash`, `crush`, `magic`, `ranged` |
| `equipment_data.skill_bonuses` | object | combat | The wiki's "Other bonuses": `strength`, `prayer` today; `ranged_strength` and `magic_damage` when ranged and magic arrive (write them now) |
| `equipment_data.weapon_info.style` | enum | combat tab, melee | One of the 19 weapon styles below. Main-hand weapons only |
| `equipment_data.weapon_info.animations` | object | melee | `attack`: animation id per animation key of the style; `block`: the animation when hit; `stand`, `walk`, `run`: optional stance animations the weapon changes (later) |

Write every bonus, including the zeros. A missing bonus reads as zero, but a written zero says the number was
looked up rather than forgotten.

## Weapon styles

The style decides which combat tab the weapon shows and which attack styles the player can pick. Each style's
buttons expect animations under particular keys.

| `style` | Weapons | Tab shows | Animation keys needed |
|---|---|---|---|
| `dagger` | daggers | Stab, Lunge, Slash, Block | `stab`, `slash` |
| `slash_sword` | swords, scimitars, longswords | Chop, Slash, Lunge, Block | `slash`, `stab` |
| `2h_sword` | two-handed swords | Chop, Slash, Smash, Block | `slash`, `crush` |
| `axe` | battleaxes | Chop, Hack, Smash, Block | `slash`, `crush` |
| `pickaxe` | pickaxes | Spike, Impale, Smash, Block | `stab`, `crush` |
| `mace` | maces | Pound, Pummel, Spike, Block | `crush`, `stab` |
| `hammer` | warhammers | Pound, Pummel, Block | `crush` |
| `spear` | spears | Lunge, Swipe, Pound, Block | `stab`, `slash`, `crush` |
| `halberd` | halberds | Jab, Swipe, Fend | `stab`, `slash` |
| `claws` | claws | Chop, Slash, Lunge, Block | `slash`, `stab` |
| `scythe` | scythe | Reap, Chop, Jab, Block | `slash`, `crush` |
| `whip` | abyssal whip | Flick, Lash, Deflect | `slash` |
| `polestaff` | non-magic staffs | Bash, Pound, Block | `crush` |
| `magical_staff` | magic staffs | Bash, Pound, Focus, Spell | `crush` (Spell casts with the spellbook's animation) |
| `bow` | bows | Accurate, Rapid, Longrange | `shoot` |
| `crossbow` | crossbows | Accurate, Rapid, Longrange | `shoot` |
| `darts` | darts, knives, thrown | Accurate, Rapid, Longrange | `shoot` |
| `gun` | one joke item | Kick, Aim and Fire | `kick`, `shoot` |
| `unarmed` | nothing wielded | Punch, Kick, Block | in `combat-styles.json`, not on an item |

Hatchets and pickaxes are also skilling tools; their `style` is for fighting with them.

## Speed

`offensive_bonuses.speed`, in ticks of 0.6 seconds between swings. The wiki's "attack speed" number is the same
unit.

| Speed | Weapons |
|---|---|
| 3 | none in melee; a shortbow on rapid is 3 (the server subtracts one for rapid) |
| 4 | dagger, sword, scimitar, whip, claws, shortbow, darts, knives, unarmed |
| 5 | longsword, mace, spear, pickaxe, staff, crossbow |
| 6 | battleaxe, warhammer, longbow, javelin |
| 7 | two-handed sword, halberd |

## Animations

Animation ids are the client's sequence ids. They must exist in the 435 cache and must look right on a player,
and the two are checked differently.

Existence and length: the harness reports them. In a Claude Code session with the harness MCP, create a scene
(`scene_create`, `scene_begin`) and call `player_animation` with the id; it returns whether the id exists, its
frame lengths and its length in ticks. An attack animation is about 1.3 ticks long; a block is 1.8 to 2.2; a
death ends in a frame held for thousands of cycles, which is the corpse. An id that "exists" but has two-cycle
frames looping is not the animation you want.

Appearance: only a person in a client can judge it. Wield the item, attack a goblin, and watch the swing and the
block. The Lumbridge goblins are east of the castle around 3263, 3232.

Verified so far, on a player in the client:

| Weapon | `attack.stab` | `attack.slash` | `attack.crush` | `block` |
|---|---|---|---|---|
| dagger | 400 | 451 | | 397 |
| unarmed | | | 422 punch, 423 kick | 424 |

Present in the cache with plausible lengths, not yet watched: battleaxe `slash` 395, `crush` 401, `block` 397.

Starting points for the rest, from the ids the 2006-era client family used; every one needs watching before it
is trusted:

| Weapons | `stab` | `slash` | `crush` | `block` |
|---|---|---|---|---|
| sword, scimitar, longsword | 412 | 451 | | 404 |
| two-handed sword | | 407 | 406 | 410 |
| mace | 412 | | 401 | 403 |
| warhammer | | | 401 | 403 |
| pickaxe | 412 | | 401 | 397 |
| spear | 2080 | 2081 | 2082 | 2079 |
| halberd | 440 | 440 | | 430 |
| staff | | | 419 | 420 |
| whip | | 1658 | | 1659 |
| bow (`shoot`) | 426 | | | 424 |
| crossbow (`shoot`) | 4230 | | | 424 |
| darts, knives (`shoot`) | 582 (darts), 806 (knives) | | | 424 |

Swing sounds are read: the weapon style's table in `combat-styles.json` carries one per attack type (the
2004scape `stab_sound`, `slash_sound`, `crush_sound` and `rangeattack_sound` params by weapon family), so most
weapons need nothing. A weapon whose sound differs from its family's, a longbow (183) against a shortbow (191),
writes `weapon_info.attack_sound` by Jagex's name, `"attack_sound": "rs:sound/longbow"` (the names are in
`data/config/registry/sound-names.json`, from the 435's own numbering, which the OSRS wiki's "List of sound IDs" also
uses: `2700: longbow`, `2699: javelin`; not 2004scape's or Lost City's `synth.pack`, which number their own builds). New
content names sounds so, not by number; `npm run sounds:audit` lists every number still written, with its name. A
number still works for the 435's own. Anything numbered 3239 or above is newer than this cache: a mod brings it under its
own key.

## Fields to write now for later

The ranged fields are read since the ranged plugins landed; the rest are not yet. Writing them now means the
item is finished when the feature lands.

| Field | For | Shape |
|---|---|---|
| `skill_bonuses.ranged_strength` | ranged, read | The wiki's "Ranged strength" for ammunition and thrown weapons; summed over worn items into the max hit |
| `skill_bonuses.magic_damage` | magic | Percent, as on the wiki |
| `weapon_info.attack_range` | every weapon, read | Tiles: 1 when absent (the tile beside the target), 2 for a halberd, 7 for most bows, 10 for longbows; longrange adds 2. Beyond 1 a clear line of sight is needed too, so a halberd or a bow reaches over a fence but not through a wall |
| `weapon_info.ammunition` | bows, crossbows, read | The `groups` tag the ammunition carries, e.g. `"arrows"`; ammunition items carry `equipment_slot: "quiver"` and that tag, with `requirements.skills.ranged` for the arrow's own level, which may not exceed the bow's |
| `metadata.projectile` | ammunition, read | `{ "launch": 19, "travel": 10 }`: the graphic played over the archer and the one that flies, from the cache's spot animations (bronze 19/10, iron 18/9, steel 20/11, mithril 21/12, adamant 22/13, rune 24/15). The plain arrow's when absent |
| `weapon_info.autocast` | magic staffs | `true` on staffs that can autocast |
| `metadata.rune_substitute` | elemental staffs | `"air"`, `"water"`, `"earth"`, `"fire"`, or a list |
| `weapon_info.special_attack` | weapons with a special | `{ "energy": 25, "key": "rs:dragon_dagger" }`; the key names the plugin that implements it |
| `weapon_info.attack_sound` | weapons whose swing differs from their family's, read | The swing's sound, `rs:sound/<name>` (a number still works); absent, the weapon style's sound for the attack type plays |
| `metadata.poison` | poisoned weapons and ammunition, read | `{ "damage": 4 }` for p, 5 for p+, 6 for p++, as a `variations` entry on the base weapon. The first poison hit is that damage; the poison's severity is five times it and falls by one a hit. A blade poisons one hit in four, an arrow one in eight and fourteen weaker |
| `weight` | run energy | Already in the schema; fill it |

## What to fill first

In order of how often a player meets them:

1. The standard metals, bronze to rune: dagger, sword, scimitar, longsword, mace, battleaxe, warhammer,
   two-handed sword; med helm, full helm, chainbody, platebody, platelegs, plateskirt, square shield,
   kiteshield. Files under `equipment/standard-metals/`, one per metal for weapons and one for armour, as bronze
   has.
2. Leather, studded and hard leather; the amulets and rings a new player wears.
3. Shortbow, longbow, oak and willow bows, with bronze to mithril arrows as ammunition.
4. The elemental staffs and the battlestaffs.
5. The common drops from the NPCs that fight: bones, and whatever the goblin, man, cow, chicken and giant rat
   tables name.

Iron, steel and mithril already have a battleaxe each and bronze a dagger; those files show the shape.

## Checking a file

- `npm run typecheck && npm test` in `server/`: the attack style tables are tested, and a JSON error fails the
  config load.
- `npx biome format data/config/items` for the formatting.
- Ids: `npm run -s items -- inspect rs:x` shows the id the registry gives a key, which for anything from 2006
  is the OSRS wiki's id. Models in the `cache` block are checked only by looking; a wrong model id equips the
  wrong thing.
- The server logs `Item <key> not registered` at startup for anything content references that is missing.
