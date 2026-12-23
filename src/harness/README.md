# In-client agent harness

Lets a test, or an AI agent, play RuneJS through the real 435 client so plugins are verified the way a player
would verify them. Two channels: a privileged **Director** (server-side, scene setup, closed once the scenario
begins) and an unprivileged **Player** (in-client, perception and input only). Act as a player, verify as an author.

## Running

```
npm run build                                   # the plugin loader lists dist/plugins
(cd ../refactored-client-435 && ./gradlew jar)  # the headless client, org.runejs.harness.HarnessMain
npm run test:scene                              # *.scene.test.ts, one scene per test
```

A scene may take four times the time limits written in it, since a busy machine is no fault of its own; RUNEJS_SCENE_PATIENCE sets
another factor (`patient-environment.ts`).

Set `RUNEJS_CLIENT_DIR` if the client checkout is not a sibling of this one. Every scene runs on one client: a build of
client master 39572e0c or later, which reads the ignore list sent at login, group 64 (feature bit 2) and has the harness op
`release` that has it present a release id at login (docs/CLIENT-RELEASES.md).

Some scenes need more, each named by a variable (`scene-needs.ts`):

| Variable | Scenes |
|---|---|
| `RUNEJS_DEFINITIONS_CLIENT_DIR`, `RUNEJS_PROJECTILE_CLIENT_DIR`, `RUNEJS_BLIT_TRACE_CLIENT_DIR`, `RUNEJS_MUSIC_CLIENT_DIR`, `RUNEJS_SOUNDBANK_CLIENT_DIR` | A client with that feature. Each is `RUNEJS_CLIENT_DIR`'s unless set itself |
| `RUNEJS_SOUNDBANK_FILE`, `RUNEJS_MUSIC_SOUNDBANK` | `soundbank`; `soundbank-kits` and part of `music`: a soundbank (SF2), which is not in the repository |
| `RUNEJS_TICK_COST=1` | `tick-cost`, a measurement |

A scene without what it needs is skipped, and **a file of which every test was skipped fails**, naming what it wants: jest would
call it passed. `RUNEJS_ALLOW_SKIPPED=1` lets such a file pass.

Nothing touches the checked-in
config, `data/saves`, `~/client-435.conf.yaml` or `~/.filestore_435`: each scene gets a temporary directory, and the
client cache is built once from `cache/` into `.harness/client-cache`.

## Shape

| Piece | Where | Role |
|---|---|---|
| `Scene` | `scene.ts` | Director: boots a world with a seed and a manual tick driver, spawns NPCs and objects, writes the harness account's save, launches and logs in the client, hands back `player` and `time`, answers `truth()` |
| `Lockstep` | `time.ts` | The clock. `advance(n)` and `until({observation, where, maxTicks})` |
| `PlayerChannel` | `player.ts` | `look()`, `map(radius?)`, `walkTo(x, y)`, `menuFor(ref)`, `click(ref, option?)`, `clickTile(x, y)`, `interfaces()`, `openTab(tab)`, `screenshot(path)` |
| `bootHarnessWorld` | `server/harness-world.ts` | World, gateway, login and update servers in-process, each on a free port |
| `ClientProcess` | `client/client-process.ts` | Spawns the headless client and speaks its JSON-lines protocol |
| `HeadlessShell` and friends | `refactored-client-435/src/main/java/org/runejs/harness/` | The real `Game` without `GameShell`; perception, menus, clicks |

## Lockstep

A server tick is 600 ms and the client loop runs every 20 ms, so `advance(1)` is exactly one server tick followed
by thirty client loop iterations. Neither side waits on the wall clock. The server ticks; the client waits until
every byte the server has written so far has arrived, runs its thirty loops reading that tick's output, and
flushes; the server waits until every byte the client wrote has arrived and been handled before its next tick.
Server first means that after every `advance` the client's view and `truth()` describe the same tick. Byte counts come from the socket on the server side and from
`GameSocket` on the client side. Logging in and loading a region are paced by I/O, so the server is not ticked
during them; the world advances a fixed number of ticks before `begin()` returns, which is what makes two runs from
one seed agree tick for tick (`lockstep.scene.test.ts`).

## Perception and action

Everything in `look()` is read from the client's own model: definitions from the cache it loaded, entities it
tracks, the container on its inventory tab, the skill levels it was last sent. Entities are named as the client
reports them (`npc:3`, `object:1276@3222,3220`, `tile:3222,3219`, `item:0`), so an agent can only refer to what it
was shown.

The option menu is assembled by the client's render pass from what the rasterizer finds under the cursor.
`menuFor` therefore moves the mouse over the entity's projected screen position and renders a frame, then reads
`MovedStatics.menuActionTexts`. `click` chooses a row from that menu through `GameInterface.processMenuActions`,
the same call a real click reaches, and refuses an option the menu does not offer, naming what it did offer.

The world around the player is read from the client's collision map (`WorldView.java`): `map(radius)` draws the
scene as text, north up, with walls, closed (`D`) and open (`d`) doors and gates, actors, items, objects, and every
tile marked reachable on foot (`.`) or not (`~`) by a flood over the same step masks the client's pathfinder uses.
`walkTo(x, y)` plans with that pathfinder and sends the walk a click on the tile would, at any distance within the
loaded scene; an unreachable target ends on the nearest tile the route can reach and names the closed door or gate
nearest the target that the player can get to, since opening it is usually the way on. The map is for orientation
and the screenshot for validation: the frame shows what a person sees, the map what a person knows.

Interfaces are read from the client's widget model laid out the way its own hit-testing lays it out
(`Widgets.java`): `interfaces()` lists every widget of every open interface with its text and screen position, so a
dialogue, a quest journal or a side tab is read the way it is shown. A widget is clicked as `widget:<id>`, an
inventory slot as `item:<slot>` while the inventory tab is open, and a side tab is opened by clicking its button
with `openTab(tab)`. `click` without an option takes the entity's first, as a left click does, which is how a
"Click here to continue" line and a dialogue option are chosen. Two slots look alike on screen: a
conversation is in `chatbox`, while a level's box and "What would you like to make?" are in `dialogue`.

Observations are the client's decoded inbound messages, recorded by a listener on the message handler registry
under their codec names (`message.ReceiveChatboxMessage`, `message.UpdateSkill`, ...), plus derived observations
from state diffs: `inventory.gained`, `inventory.lost`, `self.moved`, and the local player's own `self.animation`
and `self.graphic` (each `{ id, ... }`, id `-1` when it stops). Animations and graphics let a test check that the
right thing was shown and, with `player.animation(id)`, that the client's cache holds it and how long it runs.

The camera reaches only a few tiles south of the player at its default pitch, and the menu can be read only for
what the view shows. `player.camera('left'|'right'|'up'|'down', loops)` turns it by holding an arrow key, as a
person would, for tall or distant objects. `player.animation(id)` reports whether a sequence exists in the cache
and its length in cycles and ticks.

Some objects can be used from one side only: a spinning wheel from the south, a pottery oven from the east, before they
are turned. A scene that puts one down itself should stand the player on that side. From another side the player walks
round first, and never gets there when the way is blocked. The sides are the cache's (`rendering.face`, read by
`src/engine/world/map/reach.ts`).

## Protocol

One JSON object per line each way over a loopback socket, answered in order on the client's game thread:
`status`, `loop`, `draw`, `login`, `tick`, `look`, `menu`, `click`, `click_tile`, `click_minimap`, `say`,
`camera`, `animation`, `interface`, `tab`, `map`, `walk_to`, `screenshot`, `quit`. The process prints `HARNESS_PORT=<n>` once it listens.

## MCP

`npm run harness:mcp` serves the same three surfaces to an MCP host over stdio, one tool per method: `scene_*`,
`player_*` (including `player_camera` and `player_animation`), `time_*`, and in live mode `admin_*`. It is
deliberately thin; anything that needed logic of its own would belong in `Scene`, `PlayerChannel` or `Lockstep`.
Register it with, for example:

```
claude mcp add runejs-harness -- npm --prefix /path/to/server run -s harness:mcp
```

The game server logs to file descriptor 1, so the script hands the MCP transport descriptor 3 and sends
everything else to stderr.

## Live mode: a server that ticks on its own

Lockstep is for tests. For working alongside a person, the same client attaches to a normally running server
and the same tools apply, with time counted in the server's real ticks:

```
live_connect { gamePort: 43594, adminPort: 43590, username?, password? }
player_look / player_map / player_walk_to / player_menu_for / player_click / player_click_minimap / player_interface / player_tab / player_screenshot
time_advance { ticks }         # waits for that many real server ticks, returns tick-tagged observations
admin_truth / admin_give_item / admin_set_skill / admin_teleport / admin_spawn_npc / admin_spawn_object
admin_message { username, text }   # say something in another player's chatbox
live_disconnect
```

### Several agents on one server

Each Claude Code instance runs its own MCP process, and each process holds one session, so several agents can
attach to the same live server at once, each with its own client. The server refuses a second login to an account
that is already online, so they need distinct accounts: when `username` is omitted the session logs in as
`claude` + four characters derived from `CLAUDE_CODE_SESSION_ID` (`identity.ts`), the same name for the whole
session and a different one for every other session. Ten characters is the most the login server decodes
correctly, although the protocol allows twelve. With an admin channel the account is created on first use
through `ensure_account`, placed at the default spawn as a returning player; without one, `username` is required
and must already exist. `password` defaults to the username.

Screenshots taken without a path land in `.harness/screenshots/<account>-<time>.png`, so each agent's evidence is
told apart by the account it plays as.

The world itself is shared: NPCs and objects spawned by one agent are seen by all, while `give_item`, `set_skill`
and `teleport` act on one named account. Agents staging scenarios at the same time should keep to different areas.

The client free-runs at 20 ms (`HarnessMain --realtime`); commands execute between loop iterations on the game
thread, and `time_advance` completes when the client has handled the NPC sync that ends each server tick.

The admin channel is the Director's powers against live players. The server opens it only when `adminPort` is set
in `config/server-config.json`, on the loopback interface, and logs a warning when it does. Anything that can reach
that port owns the world. `LiveSession` in `live.ts` and `AdminClient` are the in-process equivalents;
`live.scene.test.ts` boots a real-time world with the channel and exercises both.

An account named explicitly on a server without an admin channel must already exist, or the character-design
screen will sit over the game view on first login.

### Running the server in Docker with the admin channel

```
docker compose -f docker-compose.yml -f docker-compose.harness.yml up -d --build
```

The override mounts `.harness/docker-config` as the server's config directory (a copy of the example config with
`adminPort` 43590 and `adminHost` 0.0.0.0, generated once) and publishes 43594 for clients and 43590 on the
host's loopback only. Saves and the cache are the same `data/` and `cache/` as a local run. A windowed client with
the default config connects to it as usual; `live_connect { gamePort: 43594, adminPort: 43590, ... }` attaches the
harness.
