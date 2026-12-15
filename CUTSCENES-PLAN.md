# Cutscenes and encounter locks — plan

Seat `rune-js-cutscenes`, worktree `RuneJS/cutscenes/server`, branch `feat/cutscenes` (off `feat/dynamic-quest-system`
at 87172d51). Coordinator: `RuneJS-nextgen-quests`. First content: The Unholy Grail (`data/quests/dynamic/the_unholy_grail`).

The operator wants two things:

- **Cutscenes:** choreographed scenes with camera, walking, emotes, actions, objects, items and NPCs, during which the
  player can't walk away.
- **Encounter locks:** a boss room the player can't leave until the encounter resolves, whether by a door, by walking
  or by teleport.

## 1. What the 435 client can show

Everything below was verified in `refactored-client-435` (C = `src/main/java/org/runejs/client`).

| Want | Packet / mask | Facts that matter |
|---|---|---|
| Move the camera | 253 `u8 x, u8 y, u16 height, u8 base, u8 scale` | x and y are scene-local tiles, i.e. relative to the last map region, not to the reference position. `scale >= 100` snaps. Otherwise each 20 ms cycle moves `base + scale*remaining/1000` (an ease-out). Height is above the ground at the target tile. |
| Aim the camera | 234, same layout | It aims from the current camera position, so send 253 first. Pitch is clamped to 128..383. |
| End the cutscene camera | 7 | Clears the cutscene flag and every shake. It does **not** reset camera targets, the minimap state or widgets. |
| Shake | 255 `type 0-4, jitter, amplitude, frequency` | Types: 0 X, 1 Z, 2 Y, 3 yaw, 4 pitch. It runs until packet 7. A type of 5 or more crashes the client into a logout. Client bug: during a cutscene the shake offset leaks into a camera that has speed 0. |
| Hide or lock the minimap | 235 state | 0 normal, 1 unclickable, 2 black and unclickable. Reset on login. |
| Hide the tabs | 237 tab-area overlay, or 140 with -1 per tab | No packet hides the frames; you can only cover them. |
| Fade | 56 walkable overlay | Already built: `engine/interface/fade.ts` uses widgets 97/98/96/317. No packet sets alpha. |
| Block input | **nothing client-side** | The cutscene flag does not block clicks. A fullscreen interface (195) blocks everything but hides the 3D scene too, so it is useless here. **The lock must be server-side.** |
| Player exact move | player mask **0x400** | `u8 sx, sy, ex, ey` (scene-local), `u16BE t1`, `u16LE t2`, `u8 dir` (0 N, 1 E, 2 S, 3 W). Times are client cycles, 30 to a tick. t2 must be greater than t1, or the client divides by zero and logs out. The server must move the real position too. **The server does not encode this mask yet.** |
| NPC exact move | none | NPCs have no forced-movement mask in 435, so they walk, run or teleport. |
| Animation, spot anim, facing, overhead text | player 0x1/0x200/0x4·0x10/0x80; NPC 0x10/0x20/0x4·0x8/0x40 | All already encoded by the server's sync tasks. NPC transform is 0x80. |
| Temporary objects and items | 241 / 143 / 49 / 175 / 202 / 1 (bulk 63) | They exist until the region reloads. The engine wraps them in `WorldInstance` (spawn, replace, hide, world items, graphics). 49 (animate an object) has no server method yet. |

**Two pitfalls decide the design:**

- **A region rebuild ends the client's cutscene.** `MovedStatics.method789` sets `cutsceneActive = false` and clears the
  spot-anim queue.
- **Our camera packets go out before the region packet.** The server computes the camera's local x/y from
  `lastMapRegionUpdatePosition` when the packet is queued. A teleport and a camera move in the same tick therefore aim
  the camera against the old region, and then the rebuild drops it.

2004scape avoids both: it queues `cameraPackets` and writes them in `updateMap()` after the rebuild
(`NetworkPlayer.ts:256`). We will do the same: camera packets are sent from `Player.update()` after the region, and
re-sent after any rebuild while a cutscene is active.

**Side finding, not in scope:** position hint icons (types 2-6) log the player out. `SetHintIconMessageDecoder` builds
the message as type NPC, and the handler then reads a null actor. The server sends these from `showHintIcon`. This
needs a client fix.

## 2. How 2004scape does it

Sources: the 2004Scape/Server clone, `PlayerOps.ts` and `World.ts`, plus `quest_arena/general_khazard.rs2` as a worked
cutscene.

- **Commands:** `cam_moveto` and `cam_lookat`, which are queued and sent after the map rebuild; `cam_shake`; `cam_reset`
  (packet 7).
- **The cutscene's lock is `p_delay(n)`.** While `delayed`, every input handler (MoveClick, OpLoc, OpNpc, OpObj,
  OpHeld…) drops the packet. **Scripted movement still runs:** `p_walk` waypoints and `npc_walk` move during the delay,
  and only the player's own clicks are ignored.
  - Our engine differs here. `walking-queue.ts:138` stops all walking while delayed. So **our cutscene lock cannot be a
    delay**: it would freeze the choreography too.
- **Logout:** `p_preventlogout(message, ticks)` blocks logout requests and prints the message. A connection lost for
  long enough forces the logout anyway.
- **`protect` / `canAccess()`:** a running protected script keeps other scripts (queues, timers) from acting on the
  player.
- **Typical cutscene (Fight Arena):** `p_teleport`, `cam_reset`, `cam_moveto`/`cam_lookat` (snap), `npc_add` with a
  lifetime, `npc_walk`, `~forcemove`, `loc_change`/`loc_add` with a duration, then `p_delay` between beats,
  `npc_anim`, `cam_reset`, and finally the chat lines.
  - Temporary NPCs and objects carry their own duration, so they clean themselves up.
  - `p_exactmove` (our 0x400) handles jumps and knockbacks.

## 3. What our engine already has

Built by the builder and combat seats; we reuse it and do not rebuild it.

- **Arenas** (`engine/world/arena.ts`): a private `WorldInstance` copy of a place for one player.
  - Nobody else sees the player, and the player sees no shared NPCs and no other players.
  - It can be sealed against walking out (the player is teleported back onto the last tile inside).
  - It closes with a reason (`closed | teleport | death | walked-out | logout`) and saves a logged-out player at
    `returnPosition`.
- **Fades and darkness** (`engine/interface/fade.ts`).
- **Personal NPCs** (`player.personalInstance`, `spawnNpc(..., instance)`), plus objects and ground items through
  `WorldInstance`.
- **Boss fights** (`plugins/bosses/boss-fight.ts`): fade, then a sealed arena, phases, and an outcome of
  `won | died | left`.
  - A teleport out today ends the fight as `left`; the operator does not want that possible.
- **Delays and TickQueue** (`delay-manager.ts`, `tick-queue.ts`). SOFT tasks run even while the player is delayed, and
  are rejected when the actor is destroyed, which lets a script's `finally` clean up on logout.
- **A stub `Cutscene` class** (`player/cutscenes.ts`) and `player.cutscene`, used only by goblin-diplomacy placeholder
  code. The runner replaces it.

## 4. Design

### 4.1 Player locks (engine)

A lock is not a delay. A **`PlayerLock`** on `Player` holds a set of named holds. Each hold says what it blocks.

| Hold | Blocks | Allows |
|---|---|---|
| `cutscene` | Walking (73/236/89); object, NPC, player and item ops; pickup, drop, item swap; spells; every button except the open chatbox dialogue's continue/options; the logout button ("You can't log out during a cutscene.") | Keepalive/junk, client-release, widgets-closed, private messages and friends, admin commands. |
| `encounter` | **Leaving only.** A walk step out of the encounter's bounds is refused before it is taken; a teleport that leaves the bounds is refused; the logout button is refused. | Fighting, eating, praying, interfaces and doors inside the bounds. |

**Enforcement is at choke points, not in every plugin:**

- **`handlePacket`** drops what a `cutscene` hold blocks. One opcode table, unit-tested.
- **`WalkingQueue`** asks `player.lock.mayStep(from, to)` before each step. This replaces the sealed arena's
  teleport-back, which looked like a stutter: the step is never taken.
- **`Player.teleport()`** asks `mayLeaveTo(position)`. A refused teleport does not move the player and sends
  "A magical force keeps you here."
  - Arena-internal teleports, death's respawn and the lock's own owner pass a reason that is always allowed.
  - `magic-teleports.plugin.ts` checks first, so no runes are spent.
  - Ladders and stairs are covered by the `teleport()` choke point with no edits.
- **Logout button and disconnect.** The button is refused while any hold is up. A dropped connection still logs the
  player out (the world can't keep a ghost); that ends the cutscene or encounter as `logout`. The arena already saves
  the player at its `returnPosition`.
- **Death** ends a cutscene (aborted) and resolves an encounter as `died`. The respawn teleport is always allowed.

**Attacks on a player in a cutscene are refused** in combat core (`canAttack`), so a shared-world cutscene can't be
interrupted by a goblin.

### 4.2 Encounter lock

`holdEncounter(player, { bounds, message }) → Encounter { release(outcome) }`.

- Boss fights take one for their arena's bounds automatically (boss config `arena.hold`, default true), and release it
  when the fight settles.
- The non-boss quest fights in `fights.ts` take one too. Their arenas are already sealed; the hold adds no-teleport and
  no-logout.
- Bounds can also be a plain `Area` in the shared world (a boss room with a real door, no arena). A door inside opens,
  but the step through it out of bounds is refused.

### 4.3 Cutscene runner (engine)

`playCutscene(player, timeline, { quest? }) → Promise<'finished' | 'aborted'>`. It runs as the player's script on
their **TickQueue as SOFT waits**: one wait per tick boundary, never `setTimeout`. Each step lands in the tick it names.

1. **Start.**
   - Stop what the player is doing (interaction cancel, walking cleared, weak tasks interrupted, modals closed), as
     `p_stopaction` does.
   - Put up the `cutscene` hold.
   - Optionally fade out.
   - Open the **stage**, then place the player and spawn the actors.
2. **Stage.** By default it is a private arena around `stage.around`.
   - Actors and objects are spawned into that instance.
   - The shared cast members, other players and other NPCs are invisible there, so nobody else sees anything and
     there is no duplicate Merlin.
   - `stage: "shared"` plays in place, with personal-instance actors. It is for a moment that must happen where the
     player stands.
3. **Steps** play on a cutscene clock. A dialogue step pauses the clock until the player has clicked through.
   - **Camera:** `moveTo` and `lookAt` (snap or speed), `reset`, `shake`, `fade` in/out, `darkness`.
   - **Actors** (the player or a declared actor):
     - `walk` and `run` along a path, given a tick budget; the actor is placed on the last tile when the budget ends,
       so the timeline stays deterministic;
     - `face` (an actor or a tile), `anim`, `gfx`, `say` (overhead), `transform` (NPC);
     - `exactMove` (player only, mask 0x400), `teleport`, `spawn`/`despawn` mid-scene.
   - **World:** `object` add, remove, replace or animate (types 0-22, rotation); `groundItem` add and remove;
     `spotAnim` at a tile; `projectile`; `sound`; `jingle`.
   - **UI:** `minimap` (normal or black), `tabs` (hidden or shown), `message` (a chatbox line).
   - **Dialogue:** lines in the beat DSL's own line format (`who`, `emote`, `text`), spoken by declared actors.
4. **Exit**, always run in `finally`, for finished and aborted alike:
   - packet 7;
   - minimap back to 0, tabs restored, overlay cleared, the player's animation stopped;
   - the stage closed, which despawns its actors and drops its objects;
   - the player put at `end` (`return` to where they started, `stay`, or a tile in the shared world);
   - the hold released.
   - **Abort triggers:** death, logout or disconnect (the tick queue rejects the waits), or the stage closing under
     the cutscene.

**Engine changes this needs:**

- Camera packets are deferred until after the region packet, and the active camera is re-sent after a rebuild.
- Player mask 0x400 is added to `player-sync-task.ts`.
- `animateObject` (packet 49) is added to `WorldInstance` and the outbound handler.
- The `Cutscene` stub is replaced by the runner. The goblin-diplomacy placeholder and `::looktest` (hardcoded
  test coordinates) move onto it or are deleted.

### 4.4 Timelines as quest data

Files go in `data/quests/dynamic/<quest>/cutscenes/<id>.json`. There is a zod schema beside the saga's, in
`plugins/quests/dynamic/schema.ts`. Example (shortened):

```json
{
  "id": "false_knight_arrives",
  "stage": { "around": { "x": 2758, "y": 3500 }, "radiusChunks": 1 },
  "player": { "at": { "x": 2758, "y": 3497 }, "face": "NORTH" },
  "ui": { "minimap": "black", "tabs": "hidden" },
  "actors": {
    "knight": { "npc": "rs:white_knight", "at": { "x": 2758, "y": 3509 }, "face": "SOUTH" },
    "merlin": { "cast": "merlin", "at": { "x": 2760, "y": 3497 } }
  },
  "steps": [
    { "at": 0,  "camera": { "moveTo": { "x": 2753, "y": 3493, "height": 700 }, "lookAt": { "x": 2758, "y": 3504, "height": 150 } } },
    { "at": 0,  "fade": "in" },
    { "at": 2,  "actor": "knight", "walk": [{ "x": 2758, "y": 3501 }], "ticks": 8 },
    { "at": 4,  "camera": { "lookAt": { "x": 2758, "y": 3500, "height": 150 }, "speed": { "base": 2, "scale": 6 } } },
    { "at": 10, "actor": "knight", "anim": 7, "say": "The Grail. Now." },
    { "at": 11, "actor": "merlin", "face": "knight" },
    { "at": 12, "dialogue": [{ "who": "npc", "actor": "merlin", "emote": "angry", "text": "You are no knight of mine." }] },
    { "at": 13, "fade": "out" }
  ],
  "end": "return"
}
```

**How it is played:**

- A beat effect `{ "cutscene": "<id>" }`.
- A beat's state effects (flags, items, act) apply before the cutscene, so an aborted cutscene never loses progress.
  `cutscene` and `fight` then run in the order written, and a fight waits for the cutscene. `applyEffects` becomes
  async.
- A boss definition may also name an `intro` cutscene.

**What `validateCutscenes(cutscenes, quest, catalog)` checks.** It is run by the server loader, `dq_reload`, the CLI
(which also gains `validateWorld`) and the MCP write op.

- **Ids:** NPC and item keys through the existing catalog. A `cast` reference is a saga role. An effect's id names an
  existing cutscene file.
- **Cache-checked ids:** objects, animations, spot anims and sounds. There is a new catalog
  `animationExists`/`graphicExists`, using the cache's seq/spotanim archive counts. Nothing checks these today; the
  boss schema accepts any int.
- **Tiles:** tiles are standable; walk targets are reachable within the budget (path length against ticks, with run at
  2 tiles per tick); camera and actor tiles lie inside the stage; `end` tiles are standable.
- **Timeline:** `at` never decreases; every actor is declared and spawned before use; only the player uses
  `exactMove`, with `t2 > t1`; shake types are 0-4; the length is at most 200 ticks; text is at most 400 characters.
- **Placement:** a cutscene effect is not allowed after a `fight` effect in the same beat.

**Authoring tool for seats:** `dq_cutscene` in the `runejs-quests` MCP. It validates and writes into canon, keeper-only
like `dq_area`/`dq_home`. Game masters ask the keeper for cutscenes. There is also an offline `quests validate`
that covers cutscenes. The `{cutscene}` effect appears in the game masters' schema automatically via
`z.toJSONSchema(Beat)`; `RULES` in `context.ts` gets one line on when to use one.

### 4.5 First Unholy Grail cutscenes

These are proposals; the keeper and operator decide the words. Two cutscenes prove every feature:

1. **`false_knight_arrives`**, before act 2's boss. The courtyard: the white knight walks in, the camera follows, and
   Merlin turns to face him; then a fade into the boss fight, now under an encounter lock.
2. **`mordred_steps_out`**, before act 4's boss. At Keep Le Faye's gate the door is animated open, Mordred walks out,
   and a torch is spawned and lit. The player is knocked back with an exact move and the camera shakes; then the
   locked boss room.
   - This also settles the possible bug the research found: the boss spawns 3 tiles east of Morgan, which may put it
     inside the keep, behind the locked door.

## 5. Proof: harness scenes

Each scene runs in a real client in lockstep, with `RUNEJS_CLIENT_DIR=…/client-jar-build-next`.

| Scene | Proves |
|---|---|
| `cutscene-lock.scene.test.ts` | During a cutscene a walk click, an object click, an NPC click, an inventory op and the logout button are all ignored or refused (truth position unchanged). After it ends, the player walks and clicks again. |
| `cutscene-steps.scene.test.ts` | Actors spawn, walk and arrive on the tick budget; overhead text (`npc.chat`), animations, facing, an object added/removed and a ground item are seen by the client (`look`); the dialogue pauses the clock; a player exact move ends on the right tile. A second player beside them sees none of it. |
| `cutscene-exits.scene.test.ts` | Death mid-scene: camera reset, hold gone, actors gone. Logout mid-scene: saved at the start tile, and a relog has no lock. A teleport mid-cutscene: the stage closes and it aborts cleanly. |
| `encounter-lock.scene.test.ts` | In a boss room the player can't walk out (the step is refused, not bounced), and a teleport spell is refused with no runes spent. A ladder is refused and logout is refused. Death resolves it; a win releases it. A shared-world `Area` encounter with a door is covered too. |
| `the-unholy-grail.scene.test.ts` (extended) | The two Grail cutscenes play from data through their beats into the locked boss fights. |

**Camera evidence.** The harness can't read the client's cutscene camera today (`CameraView` is yaw, pitch and loops).
There are two options:

- **(a)** Assert the server side (packets sent, deferred after the region) and let the frame review prove the client.
- **(b)** Add `cutscene: {active, x, y, z, yaw, pitch}` and `minimapState` to the client harness `camera` command, in a
  client worktree of mine. The coordinator would merge it into client master and rebuild `client-jar-build-next`.

I'll start with (a), and do (b) if the coordinator agrees.

## 6. Frames for the GPU seat

A harness helper `recordFrames(player, time, dir, ticks, { perTick })` writes `dir/frame-0001.png`… with
`player.screenshot`, one or more per tick, plus `dir/manifest.json`. The manifest holds, for each frame: tick, step
labels active, camera target, and what should be visible ("white knight 4 tiles north of the player, walking south;
camera low behind the player looking north").

The frames go to `.harness/cutscenes/<scene>/<timestamp>/` (gitignored). Recording is opt-in with
`RUNEJS_RECORD_FRAMES=1`, so the normal suite stays fast. `rune-js-gpu-render` gets the folder and the manifest.

## 7. Order of work

Each step is a commit with its scene.

1. Locks: the `cutscene` hold at `handlePacket`, logout refusal, and combat refusal. Unit tests plus `cutscene-lock`.
2. Runner core: stage, actors, walk/face/anim/say/gfx, dialogue pause, camera with deferred packets, exits. Plus
   `cutscene-steps`, `cutscene-exits` and frame recording.
3. Engine additions: player 0x400 exact move, object animate (49), shake. Extends `cutscene-steps`.
4. The encounter hold: walking-queue `mayStep`, the `teleport()` choke point, and boss fights and quest fights holding
   it. Plus `encounter-lock`.
5. Data: schema, loader, `validateCutscenes`, CLI, the `{cutscene}` effect (async `applyEffects`), `dq_cutscene` MCP
   tool, and unit tests.
6. The Grail cutscenes as data, the Grail scene extended, frames to `rune-js-gpu-render`.
7. The full scene suite file by file, then a merge-ready report to the coordinator with commit ids.

## 8. Open questions for the coordinator

1. Camera evidence: is (b), a small client harness readout, worth a client merge and rebuild of
   `client-jar-build-next`, or is (a) enough?
2. Who writes cutscenes into canon? I propose a keeper-only `dq_cutscene`, with game masters asking the keeper. Or
   should game masters stage them like beats?
3. Should a dropped connection during an encounter count as `left` (the fight is lost and the act is unchanged, as
   today), or should the encounter wait for a relog?

## 9. Decisions and progress (2026-12-15)

The coordinator's answers:

1. **Camera evidence.** Server asserts plus frame review for now. rune-js-gpu-render adds a cutscene block to the client
   harness status; camera asserts follow once a new shared jar is built.
2. **Canon.** As with beats: game masters stage cutscenes for their player, and the keeper merges or rejects them
   (`dq_cutscene stage | merge | reject | list`). Everything is gated by the validator.
3. **Disconnect in an encounter.** RuneScape's way: the character stays in the world and the fight plays out. They are
   released when it resolves, or after 100 ticks (`LINK_DEAD_TICKS`), counted as `left`.
   - A **reconnecting** client (login type 18) takes the same character back. The gateway answers 15, and the client
     resumes with the state it kept.
   - A **fresh** login (type 16) in that window is refused as "already logged in", as the game did. A fresh client has
     no state, so resuming one would need a full replay of the login packets. That is not built.

What turned out differently from the plan:

- **Pacing.** The runner paces itself on the world's ticks (`activeWorld.ticks`, as `fade.ts` and boss fights do), not
  on SOFT tick-queue tasks. A soft task closes every interface when it starts and when it resolves, which would
  close the cutscene's own dialogue. Hold breaks (logout, death) and the stage arena's `onClose` stop it instead.
- **Fades** are stepped by the runner (`setDarkness` levels). That way an aborted cutscene cannot leave a fade running
  into a black screen afterwards.
- **Player moves** go through `Player.jumpTo`, which reloads the map region only when the client's loaded region does
  not hold the tile. A reload drops the client's cutscene camera, its spawned objects and its spot animations.
- **Engine bugs found and fixed on the way:**
  - A teleport that needed no region cancelled one that an earlier move in the same tick had asked for, which left
    the client a chunk off.
  - The region packet is now built where the player stands at update time, so it sets the base the server reads
    tiles against.
- **The client echoes the local player's own overhead text into their chatbox.** That is authentic 435 behaviour,
  and the harness asserts the player's lines through it.
- **Mordred's boss fight spawned him 3 tiles east of the player, inside Keep Le Faye**, behind its locked doors, which
  are walls on the east edge of x 2763. `data/config/bosses/keep-le-faye.json` now spawns him 3 tiles west.
  `grail-cutscenes.scene.test.ts` checks that he appears outside the keep and reaches the player.

| Step | Commit | Scenes |
|---|---|---|
| Player locks, cutscene hold | 2d541cba | cutscene-lock |
| Runner core, camera director, overhead text, exits | 47ac41f0 | cutscene-steps, cutscene-exits |
| Exact move, object animation, projectile; encounter holds, link-dead | cff5c1d7 | cutscene-steps, encounter-lock |
| Cutscenes as quest data, `dq_cutscene` | 3a4c38b8 | grail-cutscenes, the-unholy-grail |
