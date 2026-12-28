# Dynamic quests

A dynamic quest is a quest whose dialogue and story grow while people play it. Its author writes the premise, the
cast, the acts and the endings, and a few opening beats; whenever a player does something nobody has written an
answer for, that point is queued, an AI game master writes the next beat, and it plays for that player. A keeper
then decides whether the beat becomes canon for everyone. This document describes the system as the server
implements it: the content format, where content lives, how a beat plays, the operations and tools around it, and
the items quests declare.

- [Overview](#overview)
- [Where content lives](#where-content-lives)
  - [The canon root](#the-canon-root)
  - [The staging root](#the-staging-root)
  - [Committed and host-only files](#committed-and-host-only-files)
- [Content format](#content-format)
  - [Saga](#saga)
  - [Beats](#beats)
  - [Entries and triggers](#entries-and-triggers)
  - [Lines](#lines)
  - [Options](#options)
  - [Conditions](#conditions)
  - [Effects](#effects)
  - [Saga items](#saga-items)
  - [Cutscenes](#cutscenes)
  - [World file](#world-file)
  - [Example](#example)
- [Validation](#validation)
- [Playing a beat](#playing-a-beat)
  - [Choosing the beat](#choosing-the-beat)
  - [Lines, effects and options](#lines-effects-and-options)
  - [Frontiers](#frontiers)
  - [Fights](#fights)
  - [Player state](#player-state)
  - [Journal and quest tab](#journal-and-quest-tab)
  - [Homes](#homes)
- [The quest service](#the-quest-service)
  - [Frontier queue](#frontier-queue)
  - [Staging a beat](#staging-a-beat)
  - [Merging and rejecting](#merging-and-rejecting)
  - [Superseding](#superseding)
  - [Planted objects](#planted-objects)
  - [Staged cutscenes](#staged-cutscenes)
  - [Context pack](#context-pack)
- [Listening and observations](#listening-and-observations)
- [Admin operations](#admin-operations)
- [MCP tools](#mcp-tools)
- [The director](#the-director)
- [Quest items](#quest-items)
  - [Item ids](#item-ids)
  - [Definitions sent to clients](#definitions-sent-to-clients)
  - [Replaced items](#replaced-items)
- [Command line](#command-line)
- [Settings](#settings)

## Overview

| Term | Meaning |
| --- | --- |
| Saga | One quest's fixed frame: id, title, cast, places, items, acts, endings, rewards (`saga.json`). |
| Beat | One exchange: what is said (lines), what changes (effects), and what the player may say next (options). |
| Entry | Where a beat is entered from: a trigger on a cast member or a planted object, or an option of another beat. |
| Frontier | A point the graph has no beat for yet: a trigger nothing answers in the player's state, or an option nothing follows. |
| Canon | The quest as its folder holds it; it plays for every player. |
| Staged | A beat (or cutscene) written for one player's frontier; it plays for that player at once, and for nobody else until merged. |
| Game master | Writes beats for one player's frontiers through the [MCP tools](#mcp-tools). |
| Keeper | Merges or rejects staged beats, supersedes canon beats, and shapes the quest's world and items. |
| Director | A loop that starts and wakes game masters and keepers when there is work ([The director](#the-director)). |

A quest is a graph of beats. The same steps give the same result: which beat answers a trigger depends only on the
stored beats, the player's act, the trigger and the conditions the beat declares. Players who agree on those get
the same beat, so a beat written for one player can serve everyone once merged.

The pieces, by source file under `src/plugins/quests/dynamic/`:

| File | Role |
| --- | --- |
| `schema.ts` | The content format (zod schemas). |
| `store.ts` | Reads a quest folder; `DynamicQuest`, the lookups that choose a beat. |
| `validate.ts` | The checks the schema cannot make. |
| `play.ts`, `rules.ts` | Plays a beat for a player; conditions and effects. |
| `state.ts`, `journal.ts` | A player's state in a quest; the quest journal. |
| `fights.ts`, `turned.ts` | Fight effects and cast members turned hostile. |
| `service.ts` | The quest service: frontiers, staging, merges. |
| `context.ts` | The context pack a game master is given. |
| `observe.ts`, `listen.ts` | The observation log of what players do in a quest's areas. |
| `replaced-items.ts` | Swapping an ordinary item an earlier version gave for the quest's own. |
| `registry.ts` | Loads and validates every quest against the game's configs. |
| `dynamic-quests.plugin.ts` | Wires it into the server: hooks, quest registration, `dq_*` admin operations. |

Tools are in `src/tools/dynamic-quests/` (`cli.ts`, `mcp.ts`, `director.ts`, `wake-policy.ts`); quest items are
declared through `src/engine/config/dynamic-items.ts`.

## Where content lives

### The canon root

Quests are read from `data/quests/dynamic`, or from `RUNEJS_DYNAMIC_QUESTS` when it is set. Each folder in it with
a `saga.json` is one quest:

```
data/quests/dynamic/
  ids.json                  ledger of quest item ids (see Item ids)
  item-additions.json       items added live (docs/LIVE-ITEMS.md), not committed
  item-edits.json           live edits of static items, not committed
  <quest>/
    saga.json               the saga
    beats/*.json            each file one beat or a list of beats
    cutscenes/<id>.json     one cutscene each, named after its id
    world.json              optional: areas the quest listens to, cast homes
```

Beat files are read in name order. A merged or superseding beat is written as `beats/grown-<beat id>.json`. A file
that does not parse or does not match the schema keeps the whole quest from loading, and the problem names the file
and the field.

### The staging root

Everything not yet canon is kept under the staging root: `RUNEJS_DQ_STAGING`, else `.dq-staging` in the server
folder. Quest folders here are the quest id with every character outside `[a-z0-9_]` replaced by `_`
(`dq:the_unholy_grail` becomes `dq_the_unholy_grail`).

| Path | Contents |
| --- | --- |
| `frontiers.json` | The frontier queue, so a restart loses nothing. |
| `<quest>/<player>/<beat id>.json` | A staged beat: `{ beat, frontier, player, stagedAt, status: "staged" or "rejected", reason? }`. A planted beat's `frontier` is `"plant"`. |
| `<quest>/<player>/cutscenes/<id>.json` | A staged cutscene: `{ cutscene, player, stagedAt, status, reason? }`. |
| `<quest>/observations.json` | The quest's observation log. |
| `briefs/`, `runejs-quests.mcp.json` | Written by the director for the sessions it starts. |

### Committed and host-only files

The repository holds a copy of canon: each quest's `saga.json`, `beats/`, `cutscenes/`, `world.json`, and the item
ledger `ids.json`. The keeper's operations write canon on the running server; the keeper then commits those files.

In the Docker host deployment (`deploy/host/compose.yaml`) the canon root is a volume, seeded from the image when
it is first created and never replaced by a deploy; the staging root is a second volume. There the server's copy is
the newer one: `deploy/host/canon.sh pull` copies the host's canon into a checkout to commit it, and `canon.sh push`
copies a checkout's canon to the host (it refuses when the host holds ledger ids, live item edits or live item
additions the checkout lacks), after which `dq_reload` and `items_reload` load it.

Never committed: the staging root (frontiers, staged beats and cutscenes, observation logs), and
`item-additions.json` and `item-edits.json` (ignored by git; carried by `canon.sh`).

## Content format

The schemas are in `src/plugins/quests/dynamic/schema.ts`. Every object is strict: unknown fields are errors. Local
names (cast roles, places, items, flags, endings, beats, options) are lower case letters, digits and underscores.
Config keys look like `rs:bucket`.

### Saga

`saga.json`:

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `dq:<name>` | The quest's id. |
| `title` | 1-40 chars | Shown in the quest tab and journal. |
| `questTabId` | int | The quest-tab line (a child of widget 274) this quest takes over: an unimplemented quest's line. |
| `points` | 1-10 | Quest points. |
| `premise`, `tone` | string | For whoever writes beats. |
| `inspirations`, `rules` | string[] | For whoever writes beats. |
| `cast` | CastMember[], at least 1 | `{ role, npc, name?, voice?, idle }`. `name` replaces the NPC's name over the chathead (the right-click menu keeps the cache name); `idle` is what they say when no beat answers. |
| `places` | Place[] | `{ id, x, y, level?, description }`. |
| `items` | SagaItem[] | The quest's whole economy (see [Saga items](#saga-items)). |
| `acts` | Act[], at least 1 | `{ n, title, goal, journal, boss? }`, numbered from 1 without gaps. `journal` is the journal's summary while the act is current. With `boss` (`boss:<id>`, from `data/config/bosses`) the act ends only by beating that boss. |
| `endings` | Ending[], at least 1 | `{ id, summary, journal }`. |
| `journal` | `{ notStarted }` | The journal before the quest starts. |
| `rewards` | `{ text, xp?, scrollItem? }` | Up to 5 lines on the completion scroll, experience by skill, and the item the scroll shows. |
| `budget` | `{ maxBeats }` | More beats than this is a validation error. |

Act 0 is the quest not started. A beat with the effect `{ "act": 1 }` starts it.

### Beats

A beat:

| Field | Meaning |
| --- | --- |
| `id` | Unique in the quest, across canon and every player's staging. |
| `supersedes` | The beat this one replaces (see [Superseding](#superseding)). |
| `entry` | Where it is entered from (see [Entries and triggers](#entries-and-triggers)). |
| `lines` | At least one [line](#lines). |
| `effects` | Applied once every line has been shown, before the options. A conversation abandoned midway applies nothing. |
| `options` | 2 to 5 [options](#options); none ends the conversation. |
| `journal` | Up to 200 chars: one sentence for the journal, from the player's side. |
| `items` | Up to 5 of the quest's own items this beat brings into the story ([Saga items](#saga-items), own form). |

### Entries and triggers

An entry is either a trigger entry, `{ on, acts?, when? }`, or a continuation, `{ after: { beat, option } }`.

A trigger entry answers something the player did, in the acts it lists (all acts, act 0 included, when absent),
when every condition in `when` holds. Triggers:

| Trigger | Fires when |
| --- | --- |
| `{ "talk": role }` | The player picks Talk-to on the cast member. |
| `{ "use": item, "on": role }` | The player uses an item (a saga item id or an `rs:` key) on the cast member. |
| `{ "kill": role }` | The player kills the cast member. |
| `{ "defeat": role }` | The player beats the cast member in a fight; it yields instead of dying ([Fights](#fights)). |
| `{ "object": id, "at": { x, y, level? }, "option": text }` | The player uses one option on one map object on one tile: a [planted object](#planted-objects). |

A continuation plays after the player picks that option of that beat.

### Lines

`{ who, emote?, item?, text }`, `text` 1 to 400 chars.

| `who` | Shown as |
| --- | --- |
| `npc` | The cast member the player is dealing with. |
| `player` | The player. |
| `text` | A plain narration box. |
| `item` | A narration box with a picture of `item` (a saga item or an `rs:` key) beside it. Only `item` lines name an item. |

`emote` is one of the dialogue engine's emotes (`GENERIC` when absent).

### Options

`{ id, text, when?, goto?, end? }`, `text` up to 60 chars.

- `goto` leads to an existing beat (its newest version).
- `end: true` closes the conversation.
- With neither, the option leads to the beat whose entry is `after` this option; until one exists, it is a frontier.
- `when` hides the option unless its conditions hold.

### Conditions

| Condition | Holds when |
| --- | --- |
| `{ "flag": f }` | The player has the flag. |
| `{ "notFlag": f }` | The player does not. |
| `{ "hasItem": item, "count"? }` | The player carries (inventory and equipment) at least `count` (1). |
| `{ "lacksItem": item }` | The player carries none. |
| `{ "skill": name, "atLeast": n }` | The skill's current level is at least `n`. |
| `{ "ending": e }` | The quest ended this way: lets the cast answer differently afterwards. |

### Effects

| Effect | Does |
| --- | --- |
| `{ "setFlag": f }`, `{ "clearFlag": f }` | Sets or clears a flag. |
| `{ "give": item, "count"? }` | Gives one of the saga's items (only those). |
| `{ "take": item, "count"? }` | Takes an item from the inventory. |
| `{ "act": n }` | Moves the quest to act `n`; act 1 starts it. |
| `{ "complete": ending }` | Ends the quest with that ending; the quest's completion gives the rewards. |
| `{ "fight": true, "as"?, "arena"?, "boss"? }` | The cast member attacks the player ([Fights](#fights)). |
| `{ "cutscene": id }` | Plays one of the quest's [cutscenes](#cutscenes) for the player. |

Effects are all or nothing: when the inventory has too little room for what is given (taken items free their slots
first), or the player no longer holds what is taken, nothing is applied, the player is told why, and talking again
replays the beat. What the quest remembers (flags, items, the act, the ending) changes at once; takes are applied
before gives. Cutscenes and fights then play in the order written, each after the last has ended, so a cutscene cut
short loses no progress and a cutscene written before a fight introduces it.

### Saga items

A saga item is either plain or the quest's own.

A plain item, `{ id, item, as }`, is an ordinary configured item used as it is: any copy of it counts. Validation
warns about every plain item.

An own item is a copy of an existing item with its own identity. Its key is `<quest id>/<id>`, for example
`dq:the_unholy_grail/kay_grail`, so only the quest hands it out and only it counts.

| Field | Meaning |
| --- | --- |
| `id`, `as` | Its local id, and what it is in the story. |
| `clone` | The item it copies (models, worn look, weight, everything not overridden): an `rs:` key or another quest item's key. |
| `name`, `examine` | Up to 40 and 200 chars. |
| `colours` | Up to 20 `[from, to]` 16-bit HSL pairs, replacing the clone's. |
| `textures` | Refused: a 435 client reads no texture swap for items. |
| `options` | The five inventory options, `null` for none. |
| `value`, `stackable`, `weight` | Overrides. |
| `wearable` | `false` makes a wearable clone something only to carry. |
| `equipment` | Stats laid over the clone's, field by field: `requirements.skills`, `offensive`, `defensive`, `skill`, `weapon { style, animations, attack_range }`. Slot and equipment type stay the clone's. |
| `replaces` | `{ item, acts, when? }`: see [Replaced items](#replaced-items). |

Own items are declared in `saga.items` or brought in by a beat's `items`. How they become server items is in
[Quest items](#quest-items).

### Cutscenes

`cutscenes/<id>.json` is a cutscene in the format the engine's cutscene runner plays
(`src/engine/world/actor/player/cutscene/schema.ts`): `id`, a `stage`, an optional player placement, `actors`,
`steps` on a tick timeline (camera, actor walks, emotes, speech, objects, ground items, spot animations,
projectiles), an optional `length` (at most 200 ticks) and an `end`. A quest's cutscene differs in one way: an actor
is either an NPC by config key (`npc`) or a cast member by role (`cast`), exactly one of the two. A cast member plays
as a copy of their NPC on the cutscene's stage. The file must be named after the cutscene's id.

### World file

`world.json` is optional; without it the quest listens nowhere.

| Field | Meaning |
| --- | --- |
| `areas` | `{ id, description, from, to, levels? }`: a rectangle the quest [listens to](#listening-and-observations). `from` is the south-west corner and `to` the north-east one, both inclusive; all floors unless `levels`. At most 192 tiles a side. |
| `homes` | `{ role, at: { x, y, level }, radius?, reason }`: where a cast member lives, for everyone ([Homes](#homes)). Radius 0 to 10. |
| `signalAfter` | How many separate play sessions must stand just outside an area before it signals; 2 when absent. |

### Example

A saga, shortened (the real one has more cast, places, items and acts):

```json
{
    "id": "dq:the_unholy_grail",
    "title": "The Unholy Grail",
    "questTabId": 77,
    "points": 3,
    "premise": "...",
    "tone": "...",
    "inspirations": [],
    "rules": [],
    "cast": [
        {
            "role": "arthur",
            "npc": "rs:king_arthur",
            "voice": "Weary, kind, a little pompous; wants this settled so he can eat.",
            "idle": "Not now, I'm thinking about lunch."
        }
    ],
    "places": [{ "id": "throne_room", "x": 2764, "y": 3515, "description": "King Arthur's throne room, Camelot ground floor." }],
    "items": [
        {
            "id": "kay_grail",
            "clone": "rs:jug",
            "name": "Kay's grail",
            "examine": "A grail, Sir Kay insists. There is gravy at the bottom.",
            "as": "Sir Kay's grail, a jug from behind the third cauldron"
        }
    ],
    "acts": [
        {
            "n": 1,
            "title": "Three Grails",
            "goal": "Collect the grails of Sir Lancelot, Sir Gawain and Sir Kay and bring word to King Arthur.",
            "journal": "King Arthur wants all three grails his knights have found."
        }
    ],
    "endings": [{ "id": "truth", "summary": "...", "journal": "I told King Arthur the truth." }],
    "journal": { "notStarted": "I can start this quest by speaking to King Arthur in his throne room in Camelot." },
    "rewards": { "text": ["3,000 Prayer XP"], "xp": { "prayer": 3000 }, "scrollItem": "rs:holy_grail" },
    "budget": { "maxBeats": 500 }
}
```

Two beats from `beats/act0-arthur.json`: a trigger beat, and the beat that follows its `help` option and starts
the quest.

```json
[
    {
        "id": "arthur_intro",
        "entry": { "on": { "talk": "arthur" }, "acts": [0] },
        "lines": [
            { "who": "npc", "emote": "HAPPY", "text": "Ah, a stranger! Splendid. Tell me, stranger, do you know anything about grails?" },
            { "who": "player", "emote": "WONDERING", "text": "Grails?" }
        ],
        "options": [
            { "id": "three", "text": "Three times?" },
            { "id": "help", "text": "I could help you work out which one is real." },
            { "id": "no", "text": "I'm not much of a grail person.", "end": true }
        ]
    },
    {
        "id": "arthur_accept",
        "entry": { "after": { "beat": "arthur_intro", "option": "help" } },
        "lines": [
            { "who": "player", "emote": "GENERIC", "text": "I could help you work out which one is real." },
            { "who": "npc", "emote": "HAPPY", "text": "Would you? Bring me all three." }
        ],
        "effects": [{ "act": 1 }],
        "journal": "King Arthur asked me to bring him the three grails his knights have found, so that Merlin can say which is real."
    }
]
```

## Validation

The schema checks shapes; `validateQuest` and `validateWorld` (`validate.ts`) check the rest against the quest and
the game. An error keeps a quest from loading (and refuses a stage, merge or keeper change); a warning is logged
and the quest loads.

Errors:

- The cast: a role cast twice, an NPC playing two roles, an NPC that is not configured.
- Items: an id declared twice; a plain item or `rs:` reference that is not configured; an own item whose
  declaration has problems ([Quest items](#quest-items)); a `rewards.scrollItem` that is not configured.
- Acts not numbered 1, 2, 3 without gaps; a beat naming an act, ending, role, saga item or cutscene that does not
  exist; a `give` of anything but a saga item.
- More beats than `budget.maxBeats`.
- Beat ids used twice; a `supersedes` naming a beat that does not exist, entering differently, or a beat superseded
  twice.
- A continuation following a beat or option that does not exist, or an option that already has `goto` or `end`.
- Two beats claiming the same entry: the same continuation, or the same trigger in the same acts under the same
  conditions.
- An option with both `goto` and `end`, a `goto` to a beat that does not exist, an option id used twice in a beat.
- An `npc` line in a beat answering a kill (the NPC is dead) or a planted object (nobody is there).
- A planted object that is not on its tile with that option (checked only with a world loaded).
- A fight: in a beat with options; in a conversation that started from a kill or a defeat; `as` not a configured
  NPC; `boss` not defined; `boss` with `arena: false`.
- A cutscene: in a beat with options; written after a fight in the same beat; with a timeline that does not hold
  together; naming NPCs, objects, animations, spot animations or items that do not exist; placing anyone on a tile
  that is not open floor (checked with a world loaded); two cutscenes with one id; an actor naming a role not cast.
- Boss milestones: an act with a `boss` where no cast member's talk beat (playable in that act) sends the player
  into that boss's fight; or a beat moving on from that act (or completing the quest from the last act) whose
  conversation did not start from the defeat of such a cast member.
- No beat moves to act 1, so the quest can never start.
- The world: duplicate area ids, corners the wrong way round, an area over 192 tiles a side, a home for a role not
  cast, two homes for one role, a home outside every area or on a tile nobody can stand on.

Warnings: every plain saga item; an own item whose stats total above the best item of its slot; an option nothing
follows yet (a frontier); a cutscene no beat plays.

## Playing a beat

The plugin registers hooks for every cast member's NPC: Talk-to, items used on them, their death, and their defeat
in a fight; and for every planted object, pinned to its tile and option. What they listen for is refilled from canon
and staged beats whenever what can play changes (a beat staged, rejected, merged, superseded or planted, an item or
the world changed, a reload), without a restart. Items used on a cast member are heard when some beat answers them,
and so are all of a quest's own items, canon or staged, so that using one a beat has just handed out reaches a
frontier a game master can answer.

### Choosing the beat

For a trigger, the quest's lookup returns the most specific beat whose conditions all hold: beats that name their
acts before beats for every act, then beats with more conditions, then by id, so the choice never depends on load
order. Only the newest version of a superseded beat is looked up.

Each player plays a quest as canon plus the beats staged for them that the keeper has not rejected.

When an NPC is cast in more than one quest, its quests are tried in order: those the player is in the middle of,
then those not started, then finished ones. The first quest with a beat that plays for the player now (the act and
every condition checked, as playing it checks them) plays it; when none has, one quest answers with its idle line
or a frontier: the quest whose own item was used, if one was, else the first.

### Lines, effects and options

A beat plays its lines, then its effects (see [Effects](#effects)), records the beat in the player's history and,
if it has a journal sentence, in their journal. Then it offers the options whose conditions hold. No visible
option ends the conversation; exactly one is taken without asking; two or more are shown as a menu. The option
picked leads to its continuation, and so on until a beat ends the conversation. A player who walks away midway
leaves the beat unapplied.

### Frontiers

| Where | What the player sees | What is recorded |
| --- | --- | --- |
| Talk-to with no beat | The cast member's `idle` line | A trigger frontier, priority `waiting` |
| A defeat with no beat | "Enough! I yield. Let me catch my breath." | A trigger frontier, `waiting` |
| Use (of an item some beat names in a `use` trigger) or kill, with no beat | Nothing | A trigger frontier, `waiting` |
| An option nothing follows, picked | "Hmm. Let me think on that. Come back to me in a little while." | An option frontier, `waiting` |
| An option nothing follows, shown | The option, as usual | An option frontier, `prefetch` |
| A planted object with no beat for this player | "You find nothing of interest." | Nothing: objects never make frontiers |

A trigger frontier records the quest, the trigger, the player's act and flags; an option frontier the beat and the
option. Prefetching lets a game master write the beat while the player is still reading the menu.

When a beat is staged (or merged) for a frontier the player was waiting at, the cast member, if within 15 tiles,
says "Ah, there you are. I have thought about what you said." and the player is told "<name> would like another word
with you."

### Fights

A `fight` effect starts a fight with the cast member the player is dealing with:

- In an arena (the default): the player fades out, into a private, sealed copy of the place (a world instance at the
  real coordinates that nobody else sees), is held there until the fight is over (no walking out, teleporting or
  logging out), and faces a copy of the cast member, or of the `as` NPC when given, which does not respawn. The
  shared cast member never changes. Death, logout or leaving closes the arena, and the quest is as it was.
- With `arena: false`: the cast member itself turns hostile in the shared world, becoming the `as` NPC when given
  (a cast member that cannot fight). A fight nobody wins ends too: once the player has logged out, died, been taken
  elsewhere, or neither has gone for the other for as long as combat lasts (8 ticks), the cast member is itself again
  at full hitpoints, nobody fights it, and it walks back to its place. The quest is as it was. Nothing of a fight is
  saved: after a server start the cast member stands there as spawned.
- With `boss`: the player fights that boss, always in an arena, with its phases; winning plays the cast member's
  defeat beat.

A cast member beaten in a fight yields instead of dying: always when a quest turned it, and otherwise only when a
`defeat` beat answers for this player (so a cast member who is a fighter by nature can still be killed and answer
a `kill` beat). It stands down, the arena closes, and its `defeat` beat plays, spoken by the shared cast member
when the player is near one.

### Player state

A player's place in a quest is kept in the save, in the quest's `PlayerQuest.metadata.dynamic`:

| Field | Meaning |
| --- | --- |
| `act` | 0 before the quest starts, then the current act. |
| `flags` | The flags set. |
| `journal` | The beats whose journal sentence the player has earned, in order. |
| `played` | The last 30 beats the player saw, oldest first: the path a game master reads. |
| `ending` | The ending, once complete. |

`PlayerQuest.progress` mirrors the act (and `complete`), so quest-tab colours, quest points and quest requirements
work as for hand-written quests.

### Journal and quest tab

Every loaded saga is registered as a quest on its `questTabId` line, with its title, points, rewards and a journal
for every act. The journal shows `journal.notStarted` before the quest starts; then the journal sentences of the
beats the player has played, struck through, followed by the current act's `journal`; once complete, the sentences,
the ending's `journal` and QUEST COMPLETE. Two players who took different branches read different journals. A saga
that arrives after startup (a reload) is registered when it loads.

### Homes

A cast member with a home in `world.json` is moved there in the shared world and wanders within its radius; taking
the home away sends it back where the game spawned it. Only the copy the game spawned inside one of the quest's
areas is moved; arena copies and turned cast members are left alone. Homes apply at startup, on every canon change,
and when the NPC respawns.

## The quest service

`QuestService` (`service.ts`) holds canon, the frontier queue and staging. It is the only source of truth: the
tools and the director hold no quest state.

### Frontier queue

A frontier reached by a player becomes a record with a stable id (a hash of the quest, the entry, the player and,
for a trigger, the act and flags). The same frontier reached twice by one player is one record; reaching a
`prefetch` while waiting raises it to `waiting`.

| Status | Meaning |
| --- | --- |
| `queued` | Waiting for a game master. |
| `claimed` | Taken by `dq_next`; queued again if not answered within 10 minutes. |
| `staged` | Answered by a beat (staged for this player, or merged from another's). |
| `deferred` | Given back by a game master, with a reason; queued again later ([Deferrals](#deferrals)), the reason kept (`deferred earlier: …`). |
| `ruling` | Another player's staged beat already answers it; it waits for the keeper to merge that beat (which answers it) or reject it (which queues it). |

`dq_next` claims the most urgent queued frontier, for one player or any: a waiting player before a prefetch, then
the oldest. Claims and deferrals whose time is up are queued again whenever the queue is read, so `dq_next` and the
director (which wakes on queued frontiers) see them. A frontier of a quest not in canon now (dropped at a reload) is
parked: kept, but in no list or queue but `dq_frontiers` with `parked`, until the quest loads again.

### Deferrals

A frontier a game master gives back (`dq_defer`) is queued again, and wakes a game master, when one of these comes
first:

- A phase that turns the boss into another NPC (`as`) ends the player's own attack, as any such change does: they click on it again,
  unless its next blow has auto-retaliate turn them back.
- Its wait is over. The wait backs off each time the frontier is given back again: 30 minutes, 2 hours, 8 hours,
  then a day each time (`DEFER_BACKOFF_MS`). The record counts the deferrals (`deferrals`).
- Something it may have waited for happened, which queues it at once and starts the backoff over: in its quest a
  beat is merged or superseded, an item added or changed, a cutscene merged, or a reload changed the quest's files;
  or its player moved on in the quest (an act started, or the quest completed). A merged beat that answers the
  frontier answers it outright. The reason then says what happened (`…; queued again: beat x was merged`).
- The game master said what it waits for, with `until`, which replaces the wait. `"after act 2"` (or `{ "act": 2 }`)
  brings it back only once its player is in act 2, and nothing else wakes it; a time (`{ "at": … }`, an ISO date)
  brings it back then, or earlier on a change as above.

Records deferred before deferrals were counted wait as a first deferral, timed from when they were deferred (or
reached).

### Staging a beat

`dq_stage` accepts a beat for a frontier only when:

1. It matches the beat schema and has no `supersedes`.
2. Its entry answers exactly that frontier. For an option frontier, `after` names that beat and option. For a
   trigger frontier, the same trigger, `acts` naming the player's act, and every `when` condition holding for the
   player: checked live when the player is online, otherwise against the flags and ending recorded with the
   frontier.
3. It grows a branch, not the spine: an `act` effect moves at most one act forward, and `complete` only from the
   last act.
4. Its id is not used in canon or any player's staging.
5. No own item it brings in has the id of one another player's staged beat brings in as something else (a quest
   item's key is the quest's and the id, the same for every player). The same declaration may be staged by two.
6. The player's quest with the beat added still validates.

Otherwise nothing is staged and the errors say what to fix. A staged beat plays for its player from their next
click: the items it brings in exist, and what it listens for is heard, as soon as it is staged.

### Merging and rejecting

`dq_staged` lists every staged beat not yet ruled on: those other players are waiting on (`wantedBy`) first, then
the oldest.

`dq_merge` makes a staged beat canon: it must keep the act order (rule 3, against the frontier it answered, or for a
planted beat every act its entry can play in) and validate against canon alone (so a beat that follows another
staged beat can be merged only after it), is written to `beats/grown-<id>.json`, and leaves staging. Every other
player's open frontier it answers (queued, claimed, deferred, or ruling on it) is answered, and waiting players are
hailed.

`dq_reject` takes a staged beat out of play with a reason. It stays readable for its player (their journal and
history may name it) but no longer plays; its own frontier, and every frontier ruling on it, goes back to the queue
with the reason. Items only it brought in stop existing.

### Superseding

`dq_supersede` (keeper only) writes a new version of a canon beat straight into canon: it names the old one in
`supersedes` and keeps its entry exactly. Later players get the new version; continuations are keyed by a beat's
first version, so a conversation in the old version still finds what follows, and `goto` leads to the newest
version. A beat can be superseded by one version only.

### Planted objects

`dq_plant` stages, for one player, a beat whose entry is an object trigger: one map object, on its tile, with one
option (usually one listed in the context pack's `nearby`). It answers no frontier and goes to the keeper like any
staged beat, and keeps the act order in every act its entry can play in: one that moves the act must name its
`acts`. Only objects a beat names this way take part in a quest; every other object keeps its ordinary behaviour.

### Staged cutscenes

`dq_cutscene` with action `stage` stages a cutscene for one player: it must not reuse a canon cutscene's id
(restaging an id replaces that player's earlier one) and the quest with it must validate. It plays for that player
when a beat staged for them names it. `merge` writes it to `cutscenes/<id>.json` (a beat naming a staged cutscene
can only be merged after it); `reject` takes it out of play; `list` shows canon's and the staged ones.

### Context pack

`dq_next` and `dq_context` return the frontier record with a context pack (`context.ts`): everything needed to
answer one frontier, so a game master never has to remember a quest between frontiers.

| Field | Contents |
| --- | --- |
| `frontier` | Id, kind, player, act, flags, ending; the trigger, or the beat, option and option text. |
| `write` | The entry the answer must have, and the writing rules it is checked against. |
| `saga` | The whole saga. |
| `role` | The cast role whose beat this is. |
| `path` | The beats the player saw last, oldest first. |
| `parent` | The beat whose option this frontier follows. |
| `neighbours` | Beats answering the same trigger under other conditions, or following the parent's other options. |
| `flags` | Every flag any beat sets or reads. |
| `index` | Every beat's id, entry and first line: candidates for `goto`. |
| `bosses` | The bosses a fight can name. |
| `nearby` | Objects with options within 6 tiles of the cast member, when the player is online near them. |
| `cutscenes` | The cutscenes a beat for this player may play. |
| `schema`, `cutsceneSchema` | JSON Schemas of a beat and a quest cutscene. |

## Listening and observations

What players do in a quest's areas is recorded for the keeper and never answered on the spot. Every action that
passes through the server's action pipeline is looked at; what is done to cast members is left out (that is the
beats' business). Where players stand is sampled every 10 ticks.

| Kind | Recorded for |
| --- | --- |
| `npc` | An option on an NPC outside the cast. |
| `object` | An option on an object. |
| `pass` | An option that only moves the player (open, close, climb, enter, exit and similar). |
| `use` | An item used on an NPC or object. |
| `pickup`, `drop` | Items on the ground. |
| `kill` | An NPC outside the cast killed. |
| `visit` | The player stood in an 8 by 8 chunk. |

An observation belongs to the area containing it, or, marked `inside: false`, to an area within 16 tiles. Entries
count repeats, distinct play sessions (one per login), players and the acts they were in.

Signals are what the keeper should look at: every new interaction since the keeper last settled the entry, except
with objects marked uninteresting; and standing just outside an area in at least `signalAfter` new sessions. Doors
and standing inside an area never signal. `dq_settle` marks an entry `ignored` or `acted` (quiet until the next
interaction), or, for an object or item only, `uninteresting` (that target in that area never signals again). NPCs
cannot be marked uninteresting.

## Admin operations

The plugin registers these operations on the server's admin channel, which is only opened when `adminPort` is
configured. A request is one JSON line `{ id, op, ...params }`.

| Operation | Parameters | Does |
| --- | --- | --- |
| `dq_frontiers` | `player?`, `status?`, `parked?` | Lists frontier records of quests in canon; with `parked: true`, those of quests not loaded now. |
| `dq_next` | `player?` | Claims the most urgent open frontier; returns `{ record, context }` or null. |
| `dq_context` | `frontier` | The record and context pack, without claiming. |
| `dq_stage` | `frontier`, `beat` | [Stages a beat](#staging-a-beat); returns `{ staged, beat?, errors }`. |
| `dq_defer` | `frontier`, `reason`, `until?` | Marks a frontier deferred; see [Deferrals](#deferrals) for when it comes back. `until` is `"after act N"`, a time, `{ act }` or `{ at }`. |
| `dq_staged` | | Staged beats awaiting the keeper. |
| `dq_merge` | `quest`, `player`, `beat` | Merges a staged beat; returns `{ errors }`. |
| `dq_reject` | `quest`, `player`, `beat`, `reason` | Rejects a staged beat. |
| `dq_supersede` | `quest`, `beat` | Writes a new version of a canon beat; returns `{ errors }`. |
| `dq_plant` | `quest`, `player`, `beat` | Stages a planted-object beat. |
| `dq_cutscene` | `action` (`stage`, `merge`, `reject`, `list`), `quest`, `player?`, `cutscene?`, `id?`, `reason?` | [Staged cutscenes](#staged-cutscenes). |
| `dq_item` | `quest`, `item` | Adds or changes an own item in `saga.json` (not one a beat brought in); returns `{ errors }`. |
| `dq_area` | `quest`, `area` | Adds an area to `world.json`, or redraws the one with that id. |
| `dq_home` | `quest`, `role`, `home?` | Sets a cast member's home in `world.json`; without `home`, removes it. |
| `dq_world` | `quest` | The saga's places, the world, and each cast member's tile, home and nearby object names. |
| `dq_observations` | `quest`, `limit?` (40) | The world, the signals, and the busiest recorded entries. |
| `dq_settle` | `quest`, `key`, `verdict`, `note` | Settles an observation. |
| `dq_signals` | | Per quest, how many signals wait (for the director). |
| `dq_reload` | | Reads the quest folders, the item ledger and the boss files again; canon becomes exactly what loads. Returns `{ reloaded, dropped, unloaded }`: a quest whose folder is gone or fails validation is dropped from canon, and from the quest tab and quest points as after a restart; its frontiers are parked (on disk, out of every queue: `dq_next` never hands one out, and acting on one says the quest is not loaded) and its staging stays, both back in play when it loads again. `unloaded` says why each folder did not load. |

Keeper changes (`dq_merge`, `dq_supersede`, `dq_item`, `dq_area`, `dq_home`, cutscene merges) are written to the
canon root at once and take effect without a restart.

## MCP tools

`runejs-quests` (`src/tools/dynamic-quests/mcp.ts`) is an MCP server over stdio that forwards each tool to one admin
operation of a running game server; all logic stays in the quest service. It connects to `RUNEJS_ADMIN_HOST`
(default `127.0.0.1`) on `RUNEJS_ADMIN_PORT` (default 43590), with a new connection per call.

```
claude mcp add runejs-quests -e RUNEJS_ADMIN_PORT=43590 -- npm --prefix /path/to/server run -s quests:mcp
```

| Tool | Operation | Used by |
| --- | --- | --- |
| `dq_next_frontier` | `dq_next` | Game master: claim the next frontier with its context pack. |
| `dq_context` | `dq_context` | Game master: a frontier's context pack without claiming it. |
| `dq_stage_beat` | `dq_stage` | Game master: answer a frontier with a beat. |
| `dq_defer` | `dq_defer` | Game master: give a frontier back with a reason, and optionally what it waits for (`until`). |
| `dq_frontiers` | `dq_frontiers` | List frontiers by player or status. |
| `dq_plant` | `dq_plant` | Game master: plant a beat in an object. |
| `dq_cutscene` | `dq_cutscene` | Game master stages; keeper merges or rejects; either lists. |
| `dq_staged` | `dq_staged` | Keeper: staged beats awaiting a decision. |
| `dq_merge` | `dq_merge` | Keeper: make a staged beat canon. |
| `dq_reject` | `dq_reject` | Keeper: reject a staged beat. |
| `dq_supersede` | `dq_supersede` | Keeper: replace a canon beat. |
| `dq_item` | `dq_item` | Keeper: add or change one of the quest's own items. |
| `dq_observations` | `dq_observations` | Keeper: read the observation log. |
| `dq_settle` | `dq_settle` | Keeper: settle a signal. |
| `dq_area` | `dq_area` | Keeper: add or redraw an area. |
| `dq_world` | `dq_world` | Keeper: places, areas, homes and where the cast stands. |
| `dq_home` | `dq_home` | Keeper: move a cast member. |
| `dq_reload` | `dq_reload` | Reload canon after hand edits or a pull. |
| `item_edit`, `item_edit_remove`, `item_edits`, `item_add`, `item_rename`, `item_additions`, `items_reload` | Same names | Live static items: see [docs/LIVE-ITEMS.md](LIVE-ITEMS.md). |

`dq_signals` has no tool; only the director reads it.

## The director

The director (`src/tools/dynamic-quests/director.ts`, run as `node dist/tools/dynamic-quests/director.js` from the
server folder) is a loop, not an AI session, and holds no quest state. Every `--interval` seconds (10) it asks the
server, over the admin channel, for queued frontiers, staged beats and signals, and keeps Claude Code sessions for
the work through a Claudiverse orchestrator (`CLAUDIVERSE_URL` and `CLAUDIVERSE_TOKEN` must be set):

- For every player with queued frontiers, a game master titled `dq-gm-<player>`, working in an empty folder
  `<seats>/gm-<player>`, started with the brief `data/quests/briefs/game-master.md`.
- For every quest with staged beats or signals, a keeper titled `dq-keeper-<quest name>`, working in the server
  checkout (where it commits canon), started with `data/quests/briefs/keeper.md`.

Briefs are templates whose `{{name}}` placeholders are filled in (the player, the quest, and the keeper's commit
step); the filled copy is written to `.dq-staging/briefs/`. Each session gets the `runejs-quests` tools through
`.dq-staging/runejs-quests.mcp.json`.

A live session is woken with a message naming its work; a session that is gone is started again. Wakes follow
`wake-policy.ts`: at most one per minute per session, and only when its work changed, or after 15 minutes of the
same work in case the first wake went unread. Starts are at least 10 seconds apart and capped by `--max-seats`
(5). A title still held by an ended session is retried with a suffix (`-2` to `-9`).

| Flag | Default | Meaning |
| --- | --- | --- |
| `--admin-port` | `RUNEJS_ADMIN_PORT`, else 43590 | The game server's admin channel. |
| `--interval` | 10 | Seconds between passes. |
| `--seats` | `../seats` | Where game masters' folders are made. |
| `--model` | `claude-opus-5-5` | The model sessions run on. |
| `--max-seats` | 5 | Most sessions alive at once. |
| `--fleet` | `runejs` | The orchestrator fleet. |
| `--runtime`, `--cv-spawn`, `--seat-mcp` | | The Claude Code binary, the orchestrator's spawn script, and an extra MCP config for sessions. |
| `--remote-canon` | off | The server runs elsewhere: the keeper runs `deploy/host/canon.sh pull` before committing. |
| `--once` | off | One pass, then exit. |

## Quest items

Own items ([Saga items](#saga-items)) become real server items: registered in the item maps under their key, so
`findItem`, containers and saves treat them like any other item. They never enter the cache. Each is a deep copy of
its clone with the declaration's overrides, always untradeable, never noted, without stack sizes. A clone may be
another of the quest's own items, declared in any order. Declarations are checked before any id is spent: the clone
must exist; names 1 to 40 chars; colour pairs 0 to 65535; at most five options; a whole, non-negative value; stats
only on a wearable clone, each bonus within the range the game's own items in that slot have (above the best total
of the slot is a warning); weapon data only on a weapon, with a known style, its attack animations and a block
animation. An item's clone cannot change once it has a permanent id: declare a new item instead.

Which items exist is resynchronised whenever what can play changes: every own item in canon, every own item a
staged beat brings in, and none that nothing declares any more (a rejected beat's items are withdrawn).

### Item ids

Every quest item's number comes from the item registry's one allocator: the lowest number no item holds, past the
game's own (see [MODS.md](MODS.md#numbering)). An own item in canon (the saga's, and merged beats') gets a permanent
one; an own item only a staged beat brings in gets a provisional one. Numbers given before there was one allocator
(30000 and up) keep their keys.

Permanent ids are recorded in the ledger, `ids.json` in the canon root: `{ "next": { "item": n }, "items": { key: id } }`.
It is append-only: an id once given is its key's forever, even after the declaration is gone, because saves and
clients may hold it. The ledger is read again before every allocation and on `dq_reload`, and merged with what the
server knows; a key with two ids, or an id with two keys, stops it with an error.

Provisional ids are handed out in memory and may differ after a restart; saves name items by key, so that does not
matter. When a staged item is merged, it moves to its permanent id and every stack of it players hold (inventory,
equipment, bank) moves with it. A withdrawn item's key and id stop resolving.

### Definitions sent to clients

Clients learn quest items from definitions, not from their cache. A client that reports the definitions feature
(value 1 in the feature bits of the release report it sends after login, opcode 200) is sent every quest item's
definition (packet 86: a type byte, the item id, and the item's cache-file opcode stream), and each item again
whenever one appears, changes or moves id; its inventory and equipment are redrawn. An item only staged beats bring
in is sent to the players they are staged for, and to anyone else the moment it comes into their inventory,
equipment or bank (picked up after another player dropped it), not to everyone; once merged it is sent to all. A client without the feature is
sent nothing: once the world has items no cache has, it is told to update and logged out a few seconds later. See
[docs/LIVE-ITEMS.md](LIVE-ITEMS.md#what-the-client-is-sent).

### Replaced items

`replaces: { item, acts, when? }` on an own item is for an item an earlier version of the quest handed out as an
ordinary one. At a player's first login after the change, each such own item is considered once: it is owed when
the player is in one of `acts`, every `when` holds, the quest is not complete, the player holds none of the own item
and holds the ordinary one. Then one ordinary item in the inventory becomes the own item. What is not owed at that
first look is never swapped later; the keys considered are remembered in the player's save (`questItemSwaps`).

## Command line

```
npm run -s quests -- validate [--root <quest dir>]
```

Checks every quest under the canon root (or `--root`) the way the server does at load, against the checkout's
configs and cache, and prints a JSON report: per quest its directory, id, beat and cutscene counts, whether it
loads, schema problems and findings. Without a world loaded, planted objects, cutscene object placement and open
floor are not checked. It exits 1 when any quest would not load and 2 on a usage or config error.

## Settings

| Variable | Default | Meaning |
| --- | --- | --- |
| `RUNEJS_DYNAMIC_QUESTS` | `data/quests/dynamic` | The canon root. |
| `RUNEJS_DQ_STAGING` | `.dq-staging` | The staging root. |
| `RUNEJS_ADMIN_PORT` | 43590 | Admin port the MCP server and director connect to. |
| `RUNEJS_ADMIN_HOST` | `127.0.0.1` | Admin host the MCP server connects to. |
| `CLAUDIVERSE_URL`, `CLAUDIVERSE_TOKEN` | | Required by the director. |
