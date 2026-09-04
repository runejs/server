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

Set `RUNEJS_CLIENT_DIR` if the client checkout is not a sibling of this one. Nothing touches the checked-in
config, `data/saves`, `~/client-435.conf.yaml` or `~/.filestore_435`: each scene gets a temporary directory, and the
client cache is built once from `cache/` into `.harness/client-cache`.

## Shape

| Piece | Where | Role |
|---|---|---|
| `Scene` | `scene.ts` | Director: boots a world with a seed and a manual tick driver, spawns NPCs and objects, writes the harness account's save, launches and logs in the client, hands back `player` and `time`, answers `truth()` |
| `Lockstep` | `time.ts` | The clock. `advance(n)` and `until({observation, where, maxTicks})` |
| `PlayerChannel` | `player.ts` | `look()`, `menuFor(ref)`, `click(ref, option)`, `clickTile(x, y)`, `screenshot(path)` |
| `bootHarnessWorld` | `server/harness-world.ts` | World in-process on free ports; login and update servers as child processes |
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

Observations are the client's decoded inbound messages, recorded by a listener on the message handler registry
under their codec names (`message.ReceiveChatboxMessage`, `message.UpdateSkill`, ...), plus three derived per tick
from state diffs: `inventory.gained`, `inventory.lost`, `self.moved`.

## Protocol

One JSON object per line each way over a loopback socket, answered in order on the client's game thread:
`status`, `loop`, `draw`, `login`, `tick`, `look`, `menu`, `click`, `click_tile`, `screenshot`, `quit`. The
process prints `HARNESS_PORT=<n>` once it listens.

## MCP

`npm run harness:mcp` serves the same three surfaces to an MCP host over stdio, one tool per method: `scene_*`,
`player_*`, `time_*`. It is deliberately thin; anything that needed logic of its own would belong in `Scene`,
`PlayerChannel` or `Lockstep`. Register it with, for example:

```
claude mcp add runejs-harness -- npm --prefix /path/to/server run -s harness:mcp
```

The game server logs to file descriptor 1, so the script hands the MCP transport descriptor 3 and sends
everything else to stderr.

## Live mode: a server that ticks on its own

Lockstep is for tests. For working alongside a person, the same client attaches to a normally running server
and the same tools apply, with time counted in the server's real ticks:

```
live_connect { gamePort: 43594, adminPort: 43590, username, password }
player_look / player_menu_for / player_click / player_click_minimap / player_screenshot
time_advance { ticks }         # waits for that many real server ticks, returns tick-tagged observations
admin_truth / admin_give_item / admin_set_skill / admin_teleport / admin_spawn_npc / admin_spawn_object
admin_message { username, text }   # say something in another player's chatbox
live_disconnect
```

The client free-runs at 20 ms (`HarnessMain --realtime`); commands execute between loop iterations on the game
thread, and `time_advance` completes when the client has handled the NPC sync that ends each server tick.

The admin channel is the Director's powers against live players. The server opens it only when `adminPort` is set
in `config/server-config.json`, on the loopback interface, and logs a warning when it does. Anything that can reach
that port owns the world. `LiveSession` in `live.ts` and `AdminClient` are the in-process equivalents;
`live.scene.test.ts` boots a real-time world with the channel and exercises both.

The account used must already exist on the server, or the character-design screen will sit over the game view on
first login.

### Running the server in Docker with the admin channel

```
docker compose -f docker-compose.yml -f docker-compose.harness.yml up -d --build
```

The override mounts `.harness/docker-config` as the server's config directory (a copy of the example config with
`adminPort` 43590 and `adminHost` 0.0.0.0, generated once) and publishes 43594 for clients and 43590 on the
host's loopback only. Saves and the cache are the same `data/` and `cache/` as a local run. A windowed client with
the default config connects to it as usual; `live_connect { gamePort: 43594, adminPort: 43590, ... }` attaches the
harness.
