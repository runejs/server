# Cutscenes

A cutscene is data: who is on stage, where the camera is, and what happens on which tick. The server plays it for
one player, who watches while it plays. Quest content writes cutscenes as JSON files. This page describes the
format and how the server plays it, as built. The code it describes is `src/engine/world/actor/player/cutscene/`:
`schema.ts` (the format), `problems.ts` (the checks) and `runner.ts` (the player).

- [What a cutscene is](#what-a-cutscene-is)
- [How a cutscene plays](#how-a-cutscene-plays)
  - [Before the first tick](#before-the-first-tick)
  - [Timing](#timing)
  - [The end](#the-end)
  - [Cut short](#cut-short)
  - [While the player is held](#while-the-player-is-held)
- [The format](#the-format)
  - [Top-level fields](#top-level-fields)
  - [Names, keys and tiles](#names-keys-and-tiles)
  - [Stages](#stages)
  - [Actors](#actors)
- [Steps](#steps)
  - [Actor steps](#actor-steps)
  - [World steps](#world-steps)
  - [Camera](#camera)
  - [Shake](#shake)
  - [Fade and darkness](#fade-and-darkness)
  - [Dialogue](#dialogue)
  - [Objects](#objects)
  - [Ground items](#ground-items)
  - [Spot animations](#spot-animations)
  - [Projectiles](#projectiles)
  - [Sound and music](#sound-and-music)
  - [Messages, minimap and tabs](#messages-minimap-and-tabs)
- [Validation](#validation)
  - [Problems](#problems)
  - [Checks against the game](#checks-against-the-game)
- [Cutscenes in quests](#cutscenes-in-quests)
  - [The cutscene effect](#the-cutscene-effect)
  - [Cast members as actors](#cast-members-as-actors)
  - [Staging a cutscene](#staging-a-cutscene)
- [Example](#example)

## What a cutscene is

A cutscene is a timeline of steps on the ticks of its own clock: camera moves, actors walking, turning, animating
and speaking, dialogue in the chatbox, objects and ground items put down or taken away, spot animations,
projectiles, sounds, music, fades, and changes to the minimap and side tabs.

It plays for one player at a time. Everything it puts on stage is that player's alone: nobody else sees its
actors, objects, items or effects. The stage is either the shared world in place, or a private copy of a place that
only the player is in (see [Stages](#stages)). The player is held for the whole cutscene: their own clicks do
nothing, the logout button does nothing and nothing attacks them. When it is over, however it ended, they have their own
camera, minimap and tabs back, and every actor, object and item it put down is gone.

A player can watch only one cutscene at a time: starting a second while one plays is an error.

## How a cutscene plays

### Before the first tick

1. The player stops: what they were doing is cancelled, their walk is cleared and their interfaces close. What the
   cutscene `hides` goes from the screen, and its `caption` shows in the chatbox.
2. If the cutscene fades (`fade` is on unless set to `false`), the screen goes to black over 4 world ticks.
3. The stage is set. A private stage opens: the player is moved into the copy, onto the stage's `around` tile.
   Then the player is put on `player.at` and turned to `player.face`, when given, and every actor without an
   `enters` tick (or with `enters: 0`) is spawned on its tile, facing its `face`.
4. The clock starts at tick 0. If the cutscene fades, the screen starts to lighten on tick 0 and is light on
   tick 3, while the steps play.

The fade hides the player's move onto the stage.

### Timing

A cutscene's clock counts ticks from 0. A tick of the clock is a world tick (600 ms) unless a dialogue holds it.
Each tick of the clock, in this order:

1. Actors whose `enters` is this tick (above 0) are spawned.
2. The steps whose `at` is this tick play, in the order they are listed. A [dialogue](#dialogue) step waits until
   the player has clicked through its lines: the clock stands still meanwhile, and nothing on stage moves on to
   the next tick's steps until the dialogue is done.
3. Walks whose time is up are settled (see [Actor steps](#actor-steps)).
4. The cutscene waits for the next world tick.

The cutscene runs for `length` ticks: ticks 0 to `length - 1`. Without `length` it is one past the last step's
`at`. No cutscene runs longer than 200 ticks of its clock (two minutes, not counting time a dialogue holds it).

Several steps may share a tick; list them in the order they should happen. Steps must be listed in order of `at`.

### The end

When the last tick has played:

1. If the cutscene fades, the screen goes to black over 4 ticks, or fewer if it was dark already.
2. The camera is given back to the player (which also stops any shake), the music a `song` step took is given back
   after 2 more ticks, the minimap goes back to normal and the side tabs come back, if a step changed them, and the
   player has their own look back if a step transformed them (on a logout, before they are saved). The
   player's walk is cleared, their animation stopped and their facing cleared, an `overlay` is taken off, and the
   chatbox closes; a `caption` stays until the screen is light again.
3. Every actor is despawned, every object the cutscene added is removed, every map object it took away is put
   back, and every ground item it added is removed.
4. A private stage closes, which puts the player back in the shared world where they stood when the cutscene
   started.
5. The player is put where `end` says:

   | `end`              | Where the player is afterwards                                                                 |
   | ------------------ | ---------------------------------------------------------------------------------------------- |
   | `"return"` (default) | Where they stood when the cutscene started.                                                  |
   | `"stay"`           | Where the cutscene left them, in the shared world.                                             |
   | `{ "at": Tile }`   | On that tile (its `level` defaults to the stage's floor).                                      |

6. If the cutscene fades, or has `lightens`, the screen lightens over 3 ticks; then the player is free. Code that plays it is told in
   `onPutBack` before that, when it was not cut short: a quest completed there has its scroll open a tick later, in the dusk, as filmed.

### Cut short

A cutscene stops early, at the next chance, when:

- the player dies (nothing attacks a player in a cutscene, but a death can still happen): the respawn takes them
  where it takes them; after a death on a private stage that is where they stood when the cutscene started;
- the player is logged out anyway (the logout button itself is refused): they are saved where they stood before the
  cutscene, unless the stage is shared and `end` is `"stay"`, when they are saved where they are;
- on a private stage, something other than the cutscene teleports the player, or the stage is closed by anything
  but the cutscene: a teleport leaves them where it took them.

A cut-short cutscene cleans up as in [The end](#the-end), steps 2 and 3 and the private stage's closing, but does
not fade back in: any darkness is cleared at once. Only if the stage was closed by something other than a death,
logout or teleport is the player put where `end` says.

Code that plays a cutscene (`playCutscene` in `runner.ts`) gets `"finished"` or `"aborted"` back.

### While the player is held

While a cutscene holds the player, the server drops every packet from their client except: keepalives, focus and
mouse reports and camera turns; the client's release check; private messages, friends and ignore lists and chat settings; examining an item,
NPC or object; clicking a flashing tab; clicks on the dialogue open in the chatbox and closing it; and, for admins,
commands. The logout button answers "You can't log out during a cutscene." Combat refuses the player as a target
and hunting NPCs do not pick them.

## The format

A cutscene is one JSON object. Every object in the format is strict: a field not listed here is an error.

### Top-level fields

| Field    | Type                                    | Required | Default                 | Limits and meaning |
| -------- | --------------------------------------- | -------- | ----------------------- | ------------------ |
| `id`     | name                                    | yes      |                         | Lower case letters, digits and underscores. In a quest, the file is `cutscenes/<id>.json`. |
| `stage`  | `"shared"` or `{ around, radiusChunks }` | yes      |                         | Where it plays: see [Stages](#stages). |
| `player` | `{ at?: Tile, face?: Direction }`       | no       |                         | Where the player stands when it starts, and which way they face. `at` is required on a shared stage. Without `at` on a private stage the player stands on `around`. |
| `actors` | object of name to actor                 | no       | none                    | The NPCs on stage, by the name steps use: see [Actors](#actors). |
| `caption` | string                                 | no       | none                    | 1 to 80 characters the chatbox shows from before the first fade until after the last, with nothing to click. Not together with `dialogue` steps. |
| `hides`  | `{ minimap?, tabs? }`                   | no       | nothing                 | What is off the screen from before the first fade: `minimap` `"locked"` or `"black"`; `tabs` `"all"`, or `{ "but": [names] }` for all but these (`combat`, `skills`, `quests`, `inventory`, `equipment`, `prayers`, `spells`, `friends`, `ignores`, `logout`, `emotes`, `settings`, `music`). Back at the end. |
| `fade`   | boolean                                 | no       | `true`                  | Fade to black on the way in and out. |
| `darkAfter` | 2 to 5                              | no       | 4                       | How many ticks the screen has to go black, on the way in and out: the stage is set, and the player back, as they are over. The fade itself takes 1.6 seconds, so at 2 the new place is seen dimly for a moment before it is black. A cutscene that is to stay dark from its beginning says so on tick 0, with `fade: "out"`, which lets it run on, or `darkness: 4`, black at once; otherwise the light comes back from there. |
| `darkWhenBack` | 1 to 5                           | no       | none                    | How many ticks it stays dark once the player is back in their own place. |
| `dressedInTheDark` | `true`                      | no       |                         | With `darkWhenBack`: the minimap and the tabs are there again as soon as the player is back, and not when that dark lifts. |
| `lightens` | boolean                               | no       | `false`                 | The player's own place comes back out of the dark at the end, though the cutscene did not go dark before it. With `fade` it does so anyway. |
| `steps`  | array of steps                          | yes      |                         | 1 to 400 steps, in order of `at`: see [Steps](#steps). |
| `length` | integer                                 | no       | last step's `at` + 1    | 1 to 200: how many ticks the cutscene runs. Every step's `at` must be below it. |
| `end`    | `"return"`, `"stay"` or `{ at: Tile }`  | no       | `"return"`              | Where the player is afterwards: see [The end](#the-end). |

### Names, keys and tiles

- A **name** (cutscene ids, actor names) is lower case letters, digits and underscores: `^[a-z0-9_]+$`. The name
  `player` always means the player watching; no actor may be called that.
- A **config key** (NPCs, items) is an `rs:` key: `^rs:[A-Za-z0-9_:]+$`, such as `rs:white_knight`.
- A **tile** is `{ "x": int, "y": int, "level"?: int }` in world coordinates. `x` and `y` are 0 or more; `level`
  is 0 to 3 and defaults to the stage's floor: `around.level` (0 when absent) on a private stage, `player.at.level`
  on a shared stage, which must give it. The runner and the checks use the same floor.
- A **direction** is one of `NORTH`, `SOUTH`, `EAST`, `WEST`, `NORTHEAST`, `NORTHWEST`, `SOUTHEAST`,
  `SOUTHWEST`.
- An **actor reference** is an actor's name or `player`.
- A **tick** is an integer from 0 to 200.

### Stages

| `stage`                                   | Meaning |
| ----------------------------------------- | ------- |
| `"shared"`                                | In place, in the shared world. Actors, objects, items and effects are the player's alone; everyone else is still about, and the player still sees them. `player.at` is required. |
| `{ "around": Tile, "radiusChunks"?: int, "more"?: { north?, east?, south?, west? }, "cut"?: int }` | A private copy of the place around the tile, for the player alone: the same tiles, objects and collision, but nobody else is in it and nobody else sees it. `radiusChunks` (0 to 3, default 1) is how many 8-tile chunks it reaches past the middle chunk each way; 1 makes a 24 by 24 tile square. `more` gives it further chunks on some sides (1 to 3). Beyond them the world lies empty, or with `cut` (1 to 4, how many floors the copy has) there is nothing to be seen beyond or above: for a copy a recording or a film shows to end there. The copy is sealed: the player cannot walk out of it. |

A private stage covers whole chunks: from `((around.x >> 3) - radiusChunks) * 8` to
`((around.x >> 3) + radiusChunks) * 8 + 7`, and the same for `y`, on `around`'s floor. Every tile a cutscene on a
private stage stands something on must be inside it (see [Problems](#problems)).

The stage's middle is `around` on a private stage and `player.at` on a shared one. Camera targets must be within 32
tiles of it (the client loads 104 tiles around the player).

### Actors

`actors` maps a name to an actor:

| Field    | Type       | Required | Default        | Meaning |
| -------- | ---------- | -------- | -------------- | ------- |
| `npc`    | config key | yes      |                | The NPC to spawn: a fresh copy, which does not respawn. |
| `at`     | Tile       | yes      |                | Where it appears. |
| `face`   | Direction  | no       | `SOUTH`        | Which way it faces when it appears. |
| `enters` | tick       | no       | on from the start | The tick it steps onto the stage. Steps may not use the actor before it. |

In a quest's cutscene an actor may be a cast member instead of an NPC: see
[Cast members as actors](#cast-members-as-actors).

Code that plays a cutscene on a shared stage has two more ways (`CutsceneOptions` in `runner.ts`):

- `cast`, NPCs of the world by actor name: they play the part themselves instead of a copy. One starts from where it
  stands, does not wander meanwhile, and goes back to what it did afterwards. A `despawn` step takes it out of the world
  as a death does, to come back after its respawn time. `isPerforming(npc)` says whether one is in somebody's cutscene.
- `openly`, played in the world everyone is in: others see the actors, objects and spot animations too. The camera,
  sounds and words stay the watching player's.

## Steps

Every step has `at`, the tick it plays on (0 to 200). A step is either an actor step, which has an `actor` field, or
one world step, which has exactly one of the world fields beside `at`.

### Actor steps

What an actor (or the player) does on a tick. Several things may happen in one step: a knight can draw his sword,
shout and turn at once. A step must do at least one thing, and may only use one of `walk`, `run`, `teleport` and
`exactMove`.

| Field       | Type                                        | Limits | Meaning |
| ----------- | ------------------------------------------- | ------ | ------- |
| `at`        | tick                                        | 0 to 200 | When. |
| `actor`     | actor reference                             | a declared actor or `player` | Who. |
| `walk`      | array of Tile                               | 1 to 16 tiles | Walk through these tiles in turn, in straight lines between them, one tile a tick. |
| `run`       | array of Tile                               | 1 to 16 tiles | The same, running two tiles a tick. |
| `ticks`     | integer                                     | 1 to 200; only with `walk` or `run` | The walk's budget: when it runs out the actor is put on the last tile if they have not reached it (a forced walk is not). |
| `forced`    | `true`                                      | only with `walk` or `run` | Take every step as given, through walls, doors and tiles the map refuses, and never put the actor on the last tile: Lost City's `~forcemove`, which "doesnt respect clipping" (content-377 skill_agility/scripts/agility.rs2:123-128). |
| `cutShort`  | `true`                                      | only with `walk` or `run` | The walk may still be going when the cutscene ends: an actor who runs off while the last words are read, which a quick reader cuts short. |
| `face`      | Tile or actor reference                     |        | Turn to a tile, or to an actor or the player. |
| `anim`      | integer, `{ id, delay }` or `null`          | `id` 0 to 65534, `delay` 0 to 255 | Play an animation (sequence) id, with `delay` so many client cycles (20 ms) into the tick; `null` stops the one playing. |
| `gfx`       | `{ id, height?, delay? }`                   | `id` 0 to 65534; `height` and `delay` 0 to 65535, default 0 | A spot animation on the actor. |
| `hit`       | `{ damage, left, of }`                      | `damage` 0 to 255; `left` 0 or more, not above `of` | A hit splat and the bar over the actor's head, `left` of `of` full, for show: nobody loses hitpoints. |
| `say`       | string                                      | 1 to 80 characters | Words over the actor's head. The player's own line also shows in their chatbox. |
| `transform` | config key                                  |        | An NPC actor becomes another NPC where it stands. The player takes the NPC's look (the appearance's NPC form, its stand and walk animations too) until the cutscene ends, however it ends: a vision that plays the player as someone else. |
| `hidden`    | boolean                                     | the player only | Out of the picture where they stand (`true`), or back in it. They are back when the cutscene ends, however it ends. |
| `teleport`  | Tile                                        |        | Put the actor on the tile at once. |
| `exactMove` | `{ to: Tile, ticks: int, direction }`       | the player only; `ticks` 1 to 10; `direction` `NORTH`, `EAST`, `SOUTH` or `WEST` | Move the player along a straight line to `to` over `ticks` ticks, facing `direction`, as a jump or a knockback moves them. NPCs have no such move in this client: they walk, run or teleport. |
| `despawn`   | `true`                                      | NPC actors only | Take the actor off the stage. Later steps may not use it. |

The parts of one step play in this order: `teleport`, `exactMove`, `walk` or `run`, `face`, `anim`, `gfx`, `hit`,
`say`, `transform`, `hidden`, `despawn`.

Walks: the distance of a walk is counted tile by tile from where the actor stands, a diagonal step counting as one
(the largest of the x and y differences, summed over the legs). Walking needs that many ticks, running half of it
rounded up. With `ticks`, the walk is settled at the end of tick `at + ticks`; without it, at the end of tick
`at + needed + 2`. Settling puts an actor who has not arrived straight onto the last tile; a forced walk is not
settled, as every one of its steps is taken. A new walk of the same actor replaces the one it was on, settling and
all. A walk must finish
within the cutscene: `at + (ticks or the ticks it needs)` may not be past `length`, and `ticks` may not be fewer
than the walk needs.

Moving the player (by `player.at`, `teleport`, `exactMove` or a settled walk) reloads the client's map region only
when the tile is not comfortably inside the region it has loaded, or is on another floor. A region reload drops the
stage's objects and spot animations from the client and ends its cutscene camera (the server sends the camera back
afterwards), so keep the player's moves short and on one floor. `exactMove` has the server put the player on the end
tile at once while the client glides them there.

A step about an actor who is not on stage at that moment does nothing.

### World steps

Each world step is `{ "at": tick, "<kind>": ... }` with exactly one kind:

| Kind          | Value | Section |
| ------------- | ----- | ------- |
| `camera`      | `"reset"` or `{ moveTo?, lookAt?, speed? }` | [Camera](#camera) |
| `shake`       | `{ axis, jitter, amplitude, frequency }` | [Shake](#shake) |
| `fade`        | `"in"` or `"out"` | [Fade and darkness](#fade-and-darkness) |
| `darkness`    | integer 0 to 4 | [Fade and darkness](#fade-and-darkness) |
| `dialogue`    | array of 1 to 12 lines | [Dialogue](#dialogue) |
| `object`      | `{ add }`, `{ remove }` or `{ animate }` | [Objects](#objects) |
| `groundItem`  | `{ add }` or `{ remove }` | [Ground items](#ground-items) |
| `spotAnim`    | `{ id, at, height?, delay? }` | [Spot animations](#spot-animations) |
| `projectile`  | `{ from, to, gfx, ticks?, startHeight?, endHeight?, delay?, duration?, slope?, offset? }` | [Projectiles](#projectiles) |
| `sound`       | `{ id, delay?, from?, radius? }` | [Sound and music](#sound-and-music) |
| `overlay`     | interface id or `null` | [Messages, minimap and tabs](#messages-minimap-and-tabs) |
| `jingle`      | song key or integer 0 to 65535 | [Sound and music](#sound-and-music) |
| `song`        | song key | [Sound and music](#sound-and-music) |
| `message`     | string, 1 to 80 characters | [Messages, minimap and tabs](#messages-minimap-and-tabs) |
| `minimap`     | `"normal"`, `"locked"` or `"black"` | [Messages, minimap and tabs](#messages-minimap-and-tabs) |
| `tabs`        | `"shown"` or `"hidden"` | [Messages, minimap and tabs](#messages-minimap-and-tabs) |

### Camera

`camera` takes the player's view away from them: the camera stands at one point and looks at another.

| Field    | Type                          | Meaning |
| -------- | ----------------------------- | ------- |
| `moveTo` | `{ x, y, height }`            | Where the camera stands. |
| `lookAt` | `{ x, y, height }`            | What it looks at. |
| `speed`  | `{ base, scale }`             | How it gets there; absent, it is there at once (`base` 0, `scale` 100). |

A camera step has `moveTo`, `lookAt` or both. A target's `x` and `y` are a world tile (0 or more), and `height`
(0 to 4000) is world units above the ground at that tile, 128 to a tile; the ground is taken on the player's own
floor. Each target must be within 40 tiles (in x and in y) of the stage's middle.

`speed`: every 20 ms (30 times a tick) the client moves the camera `base` units (0 to 255) plus `scale`
thousandths (0 to 255) of the distance left. A `scale` of 100 or more puts it there at once, but the client keeps
both rates and turns by them every cycle after, to keep the camera on its look target as it or the target moves
(client Game.java:1158-1260): a snap's rates are sent as given, as RuneScript sends them, and recordings snap with
rates such as 232 and 0. The client divides in whole units, so `base` 0 stops 1000/`scale`
units short of the target and a small move never starts: the slowest move that arrives is `base` 1 (thirty units a
tick), and `base` 1 with a `scale` of 20 to 50 eases out and arrives. Larger bases are fast: `base` 2 turns about ten
degrees a tick.

`"reset"` gives the player their own camera back at once and stops every shake. The camera is always given back
when the cutscene ends.

### Shake

`shake` shakes the camera along one axis until the camera is reset (by a `"reset"` camera step or the end).

| Field       | Type    | Limits | Meaning |
| ----------- | ------- | ------ | ------- |
| `axis`      | string  | `x`, `height`, `y`, `yaw` or `pitch` | What moves. |
| `jitter`    | integer | 0 to 255 | Random noise either way. |
| `amplitude` | integer | 0 to 255 | The size of the swing. |
| `frequency` | integer | 0 to 255 | How fast it swings. |

### Fade and darkness

A fade is the game's own (`engine/interface/fade.ts`): an animation the client plays by itself, evenly from clear to black or back in
1.6 seconds, within the third tick.

- `fade: "out"` starts to darken the view, which stays black afterwards; `fade: "in"` starts to lighten it. A `fade` step replaces a
  fade under way, from the beginning of its own, and the opening fade-in. The light goes on changing while a line waits to be read;
  lines spoken in the dark need `darkness` 4 before them and a `fade` after them.
- `darkness: n` darkens the view at once and stops a fade under way: 0 is none, 1 to 3 ever darker, 4 black. A `fade`
  after 1 to 3 does not go on from there: it starts from clear, or from black.

Darkness left at the end is cleared: by the closing fade-in, or at once when the cutscene does not fade or was cut
short.

### Dialogue

`dialogue` shows 1 to 12 lines in the chatbox, one after another, each waiting for the player to click to continue.
The cutscene's clock stands still until the last line is clicked through. If the player closes the chatbox, the rest
of the lines are skipped and the cutscene goes on.

A line with `continue: false` is a box the game times itself: it shows without "Click here to continue" and the
cutscene goes on at once, the box staying up until the next dialogue replaces it (or the cutscene ends). Such a line
is the last of its step. A narration while an explosion plays, a cry while the speaker charges.

| Field   | Type            | Required | Meaning |
| ------- | --------------- | -------- | ------- |
| `who`   | string          | yes      | `npc` (spoken by `actor` or `npc`, with their head), `player` (the player's head) or `text` (narration). |
| `actor` | actor name      | for `npc`, or `npc` instead | The actor speaking: a declared actor, not `player`. Only `npc` lines have it. |
| `npc`   | config key      | for `npc`, or `actor` instead | A speaker who is not on stage, by NPC config: their head and name, nobody spawned. A narrator, such as Gypsy Aris telling of a vision. Never with `actor`. |
| `emote` | string          | no       | The speaker's head animation, default `GENERIC`: one of `POMPOUS`, `UNKOWN_CREATURE`, `VERY_SAD`, `HAPPY`, `SHOCKED`, `WONDERING`, `GOBLIN`, `TREE`, `GENERIC`, `SKEPTICAL`, `WORRIED`, `DROWZY`, `LAUGH`, `SAD`, `ANGRY`, `EASTER_BUNNY`, `BLANK_STARE`, `SINGLE_WORD`, `EVIL_STARE`, `LAUGH_EVIL` (spelled as listed). Ignored for `text`. |
| `name`  | string          | no       | 1 to 40 characters: the name over an `npc` line's head, the speaker's own when absent. A chorus: "Dark wizards" with one wizard's head. Only `npc` lines have it. |
| `text`  | string          | yes      | 1 to 400 characters. |
| `continue` | `false`      | no       | A box without "Click here to continue" that does not hold the clock (see above). |

The validator checks that an `npc` line's actor is on stage at that tick (declared, entered and not gone), and that an
off-stage speaker's `npc` is a configured NPC.

### Objects

`object` is one of three changes, all on the stage only and undone when the cutscene ends:

| Change    | Fields | Meaning |
| --------- | ------ | ------- |
| `add`     | `id` (0 or more), `at` (Tile), `type` (0 to 22, default 10), `rotation` (0 to 3, default 0) | Puts an object (loc) down. `type` is its shape: 10 a free-standing object, 0 a straight wall, 22 a floor decoration. |
| `remove`  | `id`, `at`  | Takes away an object the cutscene added on that tile, or else the map's own object with that id there. |
| `animate` | `id`, `at`, `anim` (0 to 65534) | Plays an animation on an object standing on that tile, the map's or one the cutscene added: a door swinging open. |

### Ground items

`groundItem` is one of:

| Change   | Fields | Meaning |
| -------- | ------ | ------- |
| `add`    | `item` (config key), `at` (Tile), `amount` (1 or more, default 1) | Puts an item on the ground. |
| `remove` | `item`, `at` | Takes away an item this cutscene put on that tile. Items it did not put down are not touched. |

Items the cutscene put down are gone when it ends; the player cannot keep them.

### Spot animations

`spotAnim` plays a spot animation on a tile.

| Field    | Type    | Required | Limits |
| -------- | ------- | -------- | ------ |
| `id`     | integer | yes      | 0 to 65534 |
| `at`     | Tile    | yes      | |
| `height` | integer | no       | 0 to 255, default 0 |
| `delay`  | integer | no       | 0 to 65535, default 0 |

### Projectiles

`projectile` flies a spell, an arrow or a thrown thing from one end to the other. It is sent to the watching player
only.

| Field         | Type                       | Required | Limits and meaning |
| ------------- | -------------------------- | -------- | ------------------ |
| `from`        | Tile or actor reference    | yes      | Where it starts: a tile, or where the actor stands. |
| `to`          | Tile or actor reference    | yes      | Where it lands. Aimed at an actor, it locks on and follows them if they move. |
| `gfx`         | integer                    | yes      | 0 to 65534: the projectile's spot animation. |
| `ticks`       | integer                    | no       | 1 to 10, default 1: how long it flies after its delay. Not with `duration`. |
| `startHeight` | integer                    | no       | 0 to 255, default 43: height above the ground at the start, in units of 4 (43 is about chest height, a stand-in). |
| `endHeight`   | integer                    | no       | 0 to 255, default 43: the same at the end. |
| `delay`       | integer                    | no       | 0 to 65535 client cycles (20 ms, 30 a tick), default 0: how long before it sets off. |
| `duration`    | integer                    | no       | 1 to 65535 client cycles, counted from when it is sent with the delay included, so more than `delay`: when it lands. Default `delay` + 30 × `ticks`. |
| `slope`       | integer                    | no       | 0 to 255, default 16 (a spell's): the arc's slope, the angle it sets off at in 256ths of a turn; 0 flies flat. |
| `offset`      | integer                    | no       | 0 to 255, default 64: how far along its line it starts, in world units (128 a tile) from its start tile toward the target. |

`delay`, `duration`, `slope` and `offset` are RuneScript's own per-call numbers, the last two its peak and arc:
`projanim_map(from, to, spotanim, srcHeight, dstHeight, delay, duration, peak, arc)` (Lost City content-377
engine.rs2:70-74), sent as the client reads
them (client CreateProjectileMessageHandler.java:23, Projectile.java:92-101). Lost City's `~coord_projectile` works
its duration out as delay + length + distance × step (skill_combat/scripts/projectile.rs2:25-29).

A projectile from or to an actor who is not on stage at that moment is not sent.

### Sound and music

| Kind     | Value | Meaning |
| -------- | ----- | ------- |
| `sound`  | `{ id: 0 to 65535, delay?: 0 to 65535 }` | A sound effect for the player, played once, after `delay` client cycles of 20 ms (none by default). The 435 has no volume for a sound. With `from` (a Tile) and `radius` (1 to 15 tiles), one as good as the other, it comes from that tile, fainter the farther the player is and unheard past the radius; its `delay` is then 255 at most. |
| `jingle` | song key, or the jingle archive's id (0 to 65535) | A jingle over the music. An id `n` means `rs:jingle_<n>`. A key that names no jingle plays nothing. |
| `song`   | song key | Takes the music over with a song from this tick until the cutscene is over and 2 ticks after, so a fight that follows can carry it on; then the area's song comes back unless something else takes the music. A second `song` step changes the song. A key that names no song plays nothing. |

A song key is `<namespace>:<slug>`, the slug lower case letters, digits and underscores, and the namespace `rs` for
the game's own (`rs:lightwalk`, `rs:jingle_12`) or a mod's namespace.

### Messages, minimap and tabs

| Kind      | Value | Meaning |
| --------- | ----- | ------- |
| `message` | string, 1 to 80 characters | A line in the player's chatbox. |
| `minimap` | `"normal"`, `"locked"` or `"black"` | The minimap as usual, drawn but not clickable, or blacked out. Put back to normal at the end if changed. |
| `tabs`    | `"shown"` or `"hidden"` | Hides every side tab, or shows them again. Shown again at the end if hidden. |
| `overlay` | interface id (0 to 65534) or `null` | An interface over the game view, under any fade or darkness: a cracked lens. `null`, or the end, takes it off. |

### Porting RuneScript camera work

Lost City's and 2004scape's scripts move the camera with `cam_moveto(coord, height, rate, rate2)`,
`cam_lookat(coord, height, rate, rate2)`, `cam_shake(axis, random, amplitude, rate)` and `cam_reset`. They send the
packets this client reads, so their numbers carry over one for one: `rate` and `rate2` are a camera step's `speed`
`base` and `scale`, a `rate2` of 100 or more is at once with both rates kept (only 0 and 100, what a step without a
speed sends, is left out), and `cam_shake`'s axis is the client's 0 to 4
(`x`, `height`, `y`, `yaw`, `pitch`). `cutscene/runescript.ts` writes the steps from those arguments:

```ts
camMoveTo(0, '0_40_49_45_24', 270, 0, 100),   // cam_moveto(0_40_49_45_24, 270, 0, 100);
camLookAt(2, '0_40_49_43_15', 270, 1, 1),     // cam_lookat(0_40_49_43_15, 270, 1, 1);
camShake(3, 4, 0, 30, 2),                     // cam_shake(4, 0, 30, 2);
camReset(9),                                  // cam_reset;
```

`rsCoord('0_40_49_45_24')` reads RuneScript's `level_mx_mz_lx_lz` as a tile.

`npm run cam-bridge -- <script.rs2> <block>` lays a whole block out as a cutscene's steps. It counts the ticks the
script waits as Lost City's engine-377 does:

- `p_delay(n)`, `world_delay(n)` and `npc_delay(n)` hold it n + 1 ticks (`delay(n)` is no RuneScript command and is
  left a comment);
- `~forcemove` walks the player a tile a tick, through walls: a `forced` walk;
- chat waits for the click, and the script goes on on the click's own tick, so a chat takes no tick of the
  cutscene's clock: its dialogue holds the clock instead, and what follows plays on the same `at`, after the click. A line put at the
  next tick leaves the chat bare for a tick, which the game's own talks never do. After the cutscene's last line it ends in the tick of the click too.

A wait it cannot count (a variable's or a proc's `p_delay`, `p_arrivedelay`, a choice, an item box, a chat it cannot
read) is left a comment that says so and is listed as unresolved, and the skeleton's head says `SHORT` from the tick
it happens: every tick after it is early by it.

Camera calls come out as the builders above. The player's moves come out as steps: `p_teleport` and `p_telejump` as
a `teleport` (with the floor, which `movecoord` can change), except that a `p_teleport` of 1 or 2 tiles on one floor
is a forced `walk` or `run` of one tick, as the game shows it (no jump: Lost City engine-377
engine/entity/PathingEntity.ts:287-335, client Actor.java:467-493). The bridge follows where the player stands
through `p_teleport`, `p_telejump`, `p_exactmove` and `~forcemove`; after a `p_walk`, a move it cannot place, or a
move behind a condition, it no longer knows, and calls placed by `coord` after it are listed rather than guessed.
`projanim_map` and `~coord_projectile` come out as projectile steps with their delay, duration, peak (`slope`) and
arc (`offset`); a
spotanim by name, or `npc_coord` as the actor `'npc'`, is listed for the porter to fill in. Chat comes out as
dialogue with its mood (`<p,shock>`) as the `emote`, by `src/plugins/quests/mesanim.ts`, and `|` as a line break.

Every other line stays a comment at its tick, as do the script's own comments: a door, an NPC, a condition, left for
whoever ports the script. Branches are not followed, so a branch's camera work is there to keep or to cut. A move,
wait, camera call or projectile behind an `if` or `else` on its own line (`if(coordx(coord) = 2893)
p_teleport(...)`) is not laid out: it stays a comment with its condition and is listed. A script fades nothing and
leaves the player where it put them, so the skeleton sets `fade: false` and `end: 'stay'`. `--from x,y,level` says
where the player stands as the block starts (the script's `coord`), and `--loc x,y,level` the object it is about
(`loc_coord`). Without them, calls placed by those are listed rather than guessed. The output names the file, its last
commit and whether its history has Lost City's "(377)" tag. Some of Lost City's camera numbers are their own
estimates, and their comments say so. `--all <scripts dir>` reports every block in a clone that moves the camera, by
its trigger and name, a block with a wait it could not count marked `+`.

## Validation

A cutscene is checked in three layers. The schema (the field types and limits above) refuses a file that does not
match. The [problems](#problems) check refuses one whose parts do not hang together; the server refuses to play a
cutscene with any, and quest validation reports each as an error. For a quest, [the game itself](#checks-against-the-game)
is checked too.

Besides field types and limits, the schema refuses:

- an actor step that does nothing;
- an actor step with more than one of `walk`, `run`, `teleport` and `exactMove`;
- `ticks`, `forced` or `cutShort` on an actor step without `walk` or `run`;
- a `hit` with more left than there is of the bar;
- a sound with one of `from` and `radius` and not the other, or from a tile with a `delay` over 255;
- a projectile with both `ticks` and `duration`, or a `duration` not past its `delay`;
- a camera step with neither `moveTo` nor `lookAt`;
- a dialogue line whose `actor` is present on a line that is not `npc`, or missing on an `npc` line;
- any field the format does not have.

### Problems

Each problem is reported as `"<where>: <what>"`, `where` a path such as `steps.3.walk.0`.

| Problem | Where |
| ------- | ----- |
| An actor is named `player`. | `actors.player` |
| A shared-stage cutscene has no `player.at`. | `player.at` |
| A shared-stage cutscene's `player.at` has no `level`. | `player.at.level` |
| An actor's `enters` is at or past the cutscene's length: it would never come on. | `actors.<name>.enters` |
| A tile is off a private stage: `player.at`, an actor's `at`, a step's `teleport`, `exactMove.to`, any `walk` or `run` tile, an `object`'s tile, a `groundItem`'s tile, a `spotAnim`'s tile, a `sound`'s `from`, a `projectile`'s tile end. A tile on another floor than the stage's is off it. | the field |
| A step's `at` is below the step before it: steps are listed in the order they play. | `steps.<n>` |
| A step's `at` is not below the cutscene's length. | `steps.<n>` |
| A camera target is more than 40 tiles from the stage's middle. | `steps.<n>.camera` |
| A dialogue line's `actor` is not on stage at the step's tick (see below), or is `player`. | `steps.<n>.dialogue.<line>` |
| A cutscene with a `caption` has a `dialogue` step. | `steps.<n>.dialogue` |
| A projectile end names an actor that is not on stage at the step's tick. | `steps.<n>.projectile` |
| An actor step's actor is not on stage at its tick. | `steps.<n>` |
| The player is despawned. | `steps.<n>` |
| A line with `continue: false` is not the last of its step. | `steps.<n>.dialogue.<line>` |
| An NPC is given an `exactMove`. | `steps.<n>.exactMove` |
| A `face` names an actor that is not on stage at the step's tick. | `steps.<n>.face` |
| A walk or run's `ticks` is fewer than its distance needs. | `steps.<n>.ticks` |
| A walk or run is still going when the cutscene ends. | `steps.<n>` |

An actor is **on stage** at a tick when it is declared (or is `player`), its `enters` is not after the tick, and no
earlier step (in list order, the same tick included) has despawned it. The message says which of the three failed.

Walks are measured from where the actor stands at that point in the steps: its `at`, then each `teleport`,
`exactMove` and walk in turn. The player's walks are measured only when `player.at` is given.

### Checks against the game

When a quest loads, and when a game master stages a cutscene, each of the quest's cutscenes is also checked against
the game's config and cache. Each of these is an error, at `cutscenes.<id>.<path>`:

- an actor whose `npc` is not a configured NPC, or whose `cast` is not one of the saga's cast roles;
- a tile that is not open floor: `player.at`, every actor's `at`, `end.at`, the last tile of each walk or run, each
  `teleport`, each `exactMove.to`;
- an animation not in the cache: an actor step's `anim`, an object's `animate.anim`;
- a spot animation not in the cache: an actor step's `gfx.id`, a `spotAnim`'s `id`, a `projectile`'s `gfx`;
- a `transform` that is not a configured NPC;
- an object `add` whose id is not in the cache;
- an object `remove` or `animate` with no such object on that tile, unless an earlier step of the cutscene added it
  there;
- a `groundItem` whose item is not a configured item;
- two cutscenes with the same id, and a file not named `<id>.json`.

A cutscene that no beat plays is a warning, not an error.

The offline validate command has no world loaded: it skips the open-floor checks and trusts that removed and
animated objects stand where the cutscene says. Without the cache it also skips the object, animation and spot
animation ids. A tile without `level` is checked on the stage's floor, as the runner plays it; on a shared stage
without `player.at.level` (itself a problem) such tiles are not checked.

## Cutscenes in quests

A dynamic quest keeps its cutscenes beside its saga, one per file: `cutscenes/<id>.json` in the quest's folder
(`data/quests/dynamic/<quest>/`). The file is the format above, except that actors may be
[cast members](#cast-members-as-actors).

### The cutscene effect

A beat plays a cutscene with the effect `{ "cutscene": "<id>" }`, `id` one of the quest's cutscenes. The beat's
lines are shown first. Then everything the quest remembers changes at once (flags, items, the act, the ending), so a
cutscene cut short loses no progress. Then the cutscenes and fights among the effects play in the order they are
written, each after the one before has ended.

A beat that plays a cutscene:

- cannot offer options: the cutscene takes over the screen;
- must list the cutscene before any `fight` effect: a cutscene after a fight would play over it. A cutscene before a
  fight introduces it.

A cutscene that cannot play (it names a role the saga does not cast, or the player is already watching one) is
logged and skipped; the beat's other effects stand.

### Cast members as actors

In a quest's cutscene an actor has exactly one of:

| Field  | Type       | Meaning |
| ------ | ---------- | ------- |
| `npc`  | config key | Any NPC by its key. |
| `cast` | name       | A cast member by role: a copy of the cast member's NPC, on the cutscene's stage alone. |

The other actor fields (`at`, `face`, `enters`) are as in [Actors](#actors).

### Staging a cutscene

A game master stages a cutscene for the player they write for with the `dq_cutscene` tool, action `stage`, giving
the quest, the player and the cutscene JSON. It is checked against the schema and then with the whole quest (the
[problems](#problems) and the [checks against the game](#checks-against-the-game)); any error refuses it. An id that
a canon cutscene already has is refused; staging again with the id of one already staged for the same player replaces
it.

A staged cutscene is available to that player's quest at once: a beat staged for them that names it plays it. It
does not play when it is staged. The keeper then rules on it:

- `merge` makes it canon, written to `cutscenes/<id>.json` in the quest's folder, if the quest still validates with
  it. A beat that names it can only be merged once it is.
- `reject` takes it out of play, with a reason the game master sees in `list`.
- `list` shows the quest's canon cutscenes and those staged.

`dq_context` gives a game master the ids of the cutscenes their player's beats may play (canon's and those staged
for that player) and the cutscene file's JSON schema. Its guidance: use a cutscene for a moment that matters to the
story (an arrival, a reveal, the start of a boss fight), not for ordinary talk, and keep it to 10 to 40 ticks.

## Example

A white knight walks out of the hall into a private copy of Camelot's courtyard, shouts and swings, and speaks;
Merlin appears, turns on him and throws a wind strike, and the knight vanishes in a flash. Something glints where he
stood, and the player walks up to it. Afterwards the player is back where they started.

```json
{
    "id": "knight_at_the_hall",
    "stage": { "around": { "x": 2758, "y": 3500 }, "radiusChunks": 1 },
    "player": { "at": { "x": 2758, "y": 3496 }, "face": "NORTH" },
    "actors": {
        "knight": { "npc": "rs:white_knight", "at": { "x": 2758, "y": 3506 }, "face": "SOUTH" },
        "merlin": { "npc": "rs:merlin", "at": { "x": 2762, "y": 3497 }, "face": "WEST", "enters": 6 }
    },
    "steps": [
        { "at": 0, "camera": { "moveTo": { "x": 2753, "y": 3493, "height": 720 }, "lookAt": { "x": 2758, "y": 3502, "height": 150 } } },
        { "at": 0, "minimap": "black" },
        { "at": 0, "tabs": "hidden" },
        { "at": 0, "object": { "remove": { "id": 1519, "at": { "x": 2758, "y": 3503 } } } },
        { "at": 1, "actor": "knight", "walk": [{ "x": 2758, "y": 3501 }], "ticks": 6 },
        { "at": 4, "camera": { "lookAt": { "x": 2758, "y": 3500, "height": 120 }, "speed": { "base": 1, "scale": 30 } } },
        { "at": 7, "actor": "knight", "say": "The Grail. Now.", "anim": 422 },
        { "at": 7, "actor": "player", "face": "knight" },
        {
            "at": 8,
            "dialogue": [
                { "who": "npc", "actor": "knight", "emote": "ANGRY", "text": "You heard me. Hand it over, or I take it." },
                { "who": "player", "emote": "WORRIED", "text": "I don't have it." }
            ]
        },
        { "at": 9, "actor": "merlin", "face": "knight", "say": "Begone!" },
        { "at": 10, "projectile": { "from": "merlin", "to": "knight", "gfx": 91, "ticks": 2 } },
        { "at": 12, "spotAnim": { "id": 111, "at": { "x": 2758, "y": 3501 } } },
        { "at": 12, "actor": "knight", "despawn": true },
        { "at": 12, "shake": { "axis": "height", "jitter": 2, "amplitude": 10, "frequency": 40 } },
        { "at": 13, "camera": "reset" },
        { "at": 13, "groundItem": { "add": { "item": "rs:holy_grail", "at": { "x": 2758, "y": 3501 } } } },
        { "at": 14, "actor": "player", "walk": [{ "x": 2758, "y": 3500 }], "ticks": 4 },
        { "at": 18, "message": "Something glints where the knight stood." }
    ],
    "length": 20,
    "end": "return"
}
```

It plays for 20 ticks of its clock, plus the time the player spends reading the two dialogue lines on tick 8, plus
the fades on the way in and out. The hall door (object 1519) is gone for the cutscene so the knight can walk out
through the doorway, and back afterwards; the grail on the ground goes with the cutscene.
