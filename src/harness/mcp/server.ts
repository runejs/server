import { createWriteStream, fstatSync, mkdirSync } from 'fs';
import { resolve } from 'path';
import type { Writable } from 'stream';

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

import type { SkillName } from '@engine/world/actor/skills';
import type { Direction } from '@engine/world/direction';
import type { Clock } from '../clock';
import { type AdminClient, LiveSession } from '../live';
import type { PlayerChannel } from '../player';
import { Scene } from '../scene';

/**
 * The MCP face of the harness: one tool per method on the Director, the Player channel and the clock, nothing
 * more. If a tool here ever needed logic of its own, that logic would belong in `Scene`, `PlayerChannel` or
 * `Lockstep` instead.
 *
 * The game server logs straight to file descriptor 1, which is the MCP transport's channel, so this process
 * expects its real stdout on descriptor 3 (`node server.js 3>&1 1>&2`) and falls back to stdout when it is not.
 */

const MCP_OUTPUT_FD = 3;
const SCREENSHOT_DIR = resolve('.harness', 'screenshots');

const position = z.object({ x: z.number().int(), y: z.number().int(), level: z.number().int().optional() });

const json = (value: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }] });

/**
 * One session at a time: either a lockstep scene owned by this process, or a live client attached to a server
 * that ticks on its own. The Player channel and the clock look the same to the agent either way.
 */
class Session {
    private scene: Scene | null = null;
    private live: LiveSession | null = null;
    private player: PlayerChannel | null = null;
    private time: Clock | null = null;

    public get director(): Scene {
        if (!this.scene) {
            throw new Error('No scene. Call scene_create first.');
        }
        return this.scene;
    }

    public get admin(): AdminClient {
        if (!this.live) {
            throw new Error('Not attached to a live server. Call live_connect first.');
        }
        if (!this.live.admin) {
            throw new Error('The live server has no admin channel; live_connect was called without adminPort.');
        }
        return this.live.admin;
    }

    public get liveUsername(): string {
        if (!this.live) {
            throw new Error('Not attached to a live server. Call live_connect first.');
        }
        return this.live.username;
    }

    /**
     * The account this session plays as, whichever kind of session it is.
     */
    public get username(): string {
        return this.live?.username ?? this.director.username;
    }

    /**
     * Where a screenshot goes when no path is given: one directory for the whole checkout, named by account and
     * time, so several agents' evidence sits side by side without overwriting.
     */
    public defaultScreenshotPath(): string {
        mkdirSync(SCREENSHOT_DIR, { recursive: true });
        const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
        return resolve(SCREENSHOT_DIR, `${this.username}-${stamp}.png`);
    }

    public get channels(): { player: PlayerChannel; time: Clock } {
        if (!this.player || !this.time) {
            throw new Error('No player yet. Call scene_begin or live_connect first.');
        }
        return { player: this.player, time: this.time };
    }

    public async create(seed: number): Promise<void> {
        this.assertIdle();
        this.scene = await Scene.create({ seed, log: line => process.stderr.write(`${line}\n`) });
    }

    public async begin(): Promise<void> {
        const { player, time } = await this.director.begin();
        this.player = player;
        this.time = time;
    }

    public async connect(options: {
        host?: string;
        gamePort: number;
        adminPort?: number;
        username?: string;
        password?: string;
    }): Promise<void> {
        this.assertIdle();
        this.live = await LiveSession.connect({ ...options, log: line => process.stderr.write(`${line}\n`) });
        this.player = this.live.player;
        this.time = this.live.time;
    }

    public async destroy(): Promise<void> {
        const scene = this.scene;
        const live = this.live;
        this.scene = null;
        this.live = null;
        this.player = null;
        this.time = null;
        await scene?.destroy();
        await live?.disconnect();
    }

    private assertIdle(): void {
        if (this.scene || this.live) {
            throw new Error('A session already exists. Call scene_destroy or live_disconnect first.');
        }
    }
}

const mcpOutput = (): Writable => {
    try {
        fstatSync(MCP_OUTPUT_FD);
        return createWriteStream('', { fd: MCP_OUTPUT_FD });
    } catch {
        return process.stdout;
    }
};

export const createHarnessServer = (): McpServer => {
    const session = new Session();
    const server = new McpServer({ name: 'runejs-harness', version: '0.1.0' });

    server.registerTool(
        'scene_create',
        {
            description: 'Director. Boot a seeded world for one scene. Every gameplay roll and every tick is reproducible from the seed.',
            inputSchema: { seed: z.number().int() },
        },
        async ({ seed }) => {
            await session.create(seed);
            return json({ seed });
        },
    );

    server.registerTool(
        'scene_spawn_npc',
        {
            description: 'Director, before scene_begin. Spawn an NPC by key (e.g. "rs:man") or game id at a tile.',
            inputSchema: { npc: z.union([z.string(), z.number().int()]), at: position, face: z.string().optional() },
        },
        async ({ npc, at, face }) => {
            const spawned = await session.director.spawnNpc(npc, at, (face as Direction | undefined) ?? 'SOUTH');
            return json({ index: spawned.worldIndex, id: spawned.id, key: spawned.key });
        },
    );

    server.registerTool(
        'scene_spawn_object',
        {
            description: 'Director, before scene_begin. Spawn a landscape object by game id at a tile.',
            inputSchema: {
                id: z.number().int(),
                at: position,
                type: z.number().int().optional(),
                orientation: z.number().int().optional(),
            },
        },
        async ({ id, at, type, orientation }) => json(session.director.spawnObject({ id, at, type, orientation })),
    );

    server.registerTool(
        'scene_place_player',
        {
            description:
                'Director, before scene_begin. Where the player starts, their skill levels, and their inventory (item ids, or {itemId, amount}).',
            inputSchema: {
                at: position.optional(),
                skills: z.record(z.string(), z.number().int()).optional(),
                inventory: z
                    .array(z.union([z.number().int(), z.object({ itemId: z.number().int(), amount: z.number().int() })]))
                    .optional(),
                rights: z.enum(['user', 'admin']).optional(),
            },
        },
        async ({ at, skills, inventory, rights }) => {
            session.director.placePlayer({ at, skills: skills as Partial<Record<SkillName, number>>, inventory, rights });
            return json({ placed: true });
        },
    );

    server.registerTool(
        'scene_begin',
        {
            description: 'Director. Launch the headless client and log in. Closes the Director; player_* and time_* become available.',
            inputSchema: {},
        },
        async () => {
            await session.begin();
            return json(await session.channels.player.look());
        },
    );

    server.registerTool(
        'scene_truth',
        {
            description: 'Director. Server-side state of the player, for the final assertion: act as a player, verify as an author.',
            inputSchema: {},
        },
        async () => json(session.director.truth()),
    );

    server.registerTool('scene_destroy', { description: 'Director. Stop the client and the servers.', inputSchema: {} }, async () => {
        await session.destroy();
        return json({ destroyed: true });
    });

    server.registerTool(
        'live_connect',
        {
            description:
                "Attach to a server that is already running and ticking on its own, as another player. With adminPort set (the server's adminPort config) the admin_* tools become available and the account is created if it is missing; username then defaults to this Claude Code session's own account, so several agents can share one server. Without adminPort, username must name an existing account.",
            inputSchema: {
                host: z.string().optional(),
                gamePort: z.number().int(),
                adminPort: z.number().int().optional(),
                username: z.string().optional(),
                password: z.string().optional(),
            },
        },
        async options => {
            await session.connect(options);
            return json({ username: session.liveUsername, ...(await session.channels.player.look()) });
        },
    );

    server.registerTool('live_disconnect', { description: 'Log the live client out and detach.', inputSchema: {} }, async () => {
        await session.destroy();
        return json({ disconnected: true });
    });

    server.registerTool(
        'admin_status',
        { description: "Admin. The live server's current tick and who is online.", inputSchema: {} },
        async () => json(await session.admin.status()),
    );

    server.registerTool(
        'admin_truth',
        {
            description: 'Admin. Server-side state of a player on the live server; defaults to the harness player.',
            inputSchema: { username: z.string().optional() },
        },
        async ({ username }) => json(await session.admin.truth(username ?? session.liveUsername)),
    );

    server.registerTool(
        'admin_spawn_npc',
        {
            description:
                "Admin. Spawn an NPC by key or game id at a tile on the live server. Give instance (an admin_instance_create id) to spawn it in that private copy only, as a test should. A tile the NPC can't stand on for its size (a tree, a rock, water) is refused unless force.",
            inputSchema: {
                npc: z.union([z.string(), z.number().int()]),
                at: position,
                face: z.string().optional(),
                instance: z.string().optional(),
                force: z.boolean().optional(),
            },
        },
        async ({ npc, at, face, instance, force }) => json(await session.admin.spawnNpc(npc, at, face, { instance, force })),
    );

    server.registerTool(
        'admin_spawn_object',
        {
            description: 'Admin. Spawn a landscape object by game id at a tile on the live server.',
            inputSchema: {
                id: z.number().int(),
                at: position,
                type: z.number().int().optional(),
                orientation: z.number().int().optional(),
            },
        },
        async object => json(await session.admin.spawnObject(object)),
    );

    server.registerTool(
        'admin_give_item',
        {
            description: "Admin. Put an item in a player's inventory; defaults to the harness player.",
            inputSchema: {
                username: z.string().optional(),
                item: z.union([z.number().int(), z.object({ itemId: z.number().int(), amount: z.number().int() })]),
            },
        },
        async ({ username, item }) => json(await session.admin.giveItem(username ?? session.liveUsername, item)),
    );

    server.registerTool(
        'admin_set_skill',
        {
            description: "Admin. Set a player's skill level; defaults to the harness player.",
            inputSchema: { username: z.string().optional(), skill: z.string(), level: z.number().int().min(1).max(99) },
        },
        async ({ username, skill, level }) =>
            json(await session.admin.setSkill(username ?? session.liveUsername, skill as SkillName, level)),
    );

    server.registerTool(
        'admin_teleport',
        {
            description:
                "Admin. Teleport a player to a tile; defaults to the harness player. With instance, within the player's own private instance (it stays open); without, a player in one leaves it.",
            inputSchema: { username: z.string().optional(), at: position, instance: z.string().optional() },
        },
        async ({ username, at, instance }) => json(await session.admin.teleport(username ?? session.liveUsername, at, instance)),
    );

    server.registerTool(
        'admin_instance_create',
        {
            description:
                'Admin. Open a private copy of the map around a tile for a player (defaults to the harness player) and put them in it there: a separate instance for a live test, so nothing it spawns leaks into the shared world. chunks: how many 8-tile chunks it reaches past the middle one (default 1, a 24-tile square), or width/height in tiles. Returns the instance id for admin_spawn_npc and admin_teleport. It closes when the player walks or teleports out, dies or logs out, or on admin_instance_close.',
            inputSchema: {
                username: z.string().optional(),
                around: position,
                chunks: z.number().int().min(0).optional(),
                width: z.number().int().min(1).optional(),
                height: z.number().int().min(1).optional(),
            },
        },
        async ({ username, around, chunks, width, height }) =>
            json(
                await session.admin.instanceCreate(username ?? session.liveUsername, around, {
                    ...(chunks === undefined ? {} : { chunks }),
                    ...(width === undefined ? {} : { width }),
                    ...(height === undefined ? {} : { height }),
                }),
            ),
    );

    server.registerTool(
        'admin_instance_close',
        {
            description: 'Admin. Close a private instance: its owner goes back where they stood when it opened, and its NPCs go.',
            inputSchema: { id: z.string() },
        },
        async ({ id }) => json(await session.admin.instanceClose(id)),
    );

    server.registerTool(
        'admin_instance_list',
        { description: 'Admin. The private instances open on the live server, with their owners.', inputSchema: {} },
        async () => json(await session.admin.instanceList()),
    );

    server.registerTool(
        'admin_message',
        {
            description: 'Admin. Send a chatbox message to a player, e.g. to tell a person watching in another client what to try.',
            inputSchema: { username: z.string(), text: z.string() },
        },
        async ({ username, text }) => json(await session.admin.message(username, text)),
    );

    server.registerTool(
        'admin_kick',
        {
            description: 'Admin. Log a player out server-side; clears a ghost left by a client that died without disconnecting.',
            inputSchema: { username: z.string() },
        },
        async ({ username }) => json(await session.admin.kick(username)),
    );

    server.registerTool(
        'player_look',
        {
            description:
                'Player. Everything the client currently models: self, inventory, skills, entities within radius tiles, interfaces, chat.',
            inputSchema: { radius: z.number().int().optional() },
        },
        async ({ radius }) => json(await session.channels.player.look(radius)),
    );

    server.registerTool(
        'player_menu_for',
        {
            description:
                'Player. The options the client offers for an entity reference from player_look, e.g. "npc:3" or "object:1276@3222,3220".',
            inputSchema: { entity: z.string() },
        },
        async ({ entity }) => json(await session.channels.player.menuFor(entity)),
    );

    server.registerTool(
        'player_click',
        {
            description:
                "Player. Choose an option from the entity's menu, or its first option when none is given (a left click). Fails, naming the offered options, if it is not there. Entities: npc:, object:, item: (inventory slot, inventory tab must be open), widget: (from player_interface).",
            inputSchema: { entity: z.string(), option: z.string().optional() },
        },
        async ({ entity, option }) => json(await session.channels.player.click(entity, option)),
    );

    server.registerTool(
        'player_interface',
        {
            description:
                'Player. Every widget of every open interface (screen, tab area, dialogue, chatbox) with its text, position and options. Read dialogues, journals and tabs here; click a widget with player_click on its widget:<id> ref.',
            inputSchema: {},
        },
        async () => json(await session.channels.player.interfaces()),
    );

    server.registerTool(
        'player_map',
        {
            description:
                "Player. Text map of the scene around the player from the client's own collision map: walls, closed (D) and open (d) doors and gates, NPCs, items, objects, and which tiles are reachable on foot (.) versus not (~). Orientation and route planning; use screenshots only to validate.",
            inputSchema: { radius: z.number().int().min(1).max(40).optional() },
        },
        async ({ radius }) => json(await session.channels.player.map(radius)),
    );

    server.registerTool(
        'player_walk_to',
        {
            description:
                "Player. Walk to a tile by the client's own pathfinder, at any distance in the loaded scene. If the tile is unreachable the walk ends on the nearest tile it can and blockedBy names the closed door or gate to open next.",
            inputSchema: { x: z.number().int(), y: z.number().int() },
        },
        async ({ x, y }) => json(await session.channels.player.walkTo(x, y)),
    );

    server.registerTool(
        'player_tab',
        {
            description:
                'Player. Open a side tab by clicking its button: 0 combat, 1 skills, 2 quests, 3 inventory, 4 equipment, 5 prayer, 6 magic, 8 friends, 9 ignore, 10 logout, 11 settings, 12 emotes, 13 music.',
            inputSchema: { tab: z.number().int().min(0).max(13) },
        },
        async ({ tab }) => json(await session.channels.player.openTab(tab)),
    );

    server.registerTool(
        'player_click_tile',
        { description: 'Player. Walk to a tile by clicking it.', inputSchema: { x: z.number().int(), y: z.number().int() } },
        async ({ x, y }) => json(await session.channels.player.clickTile(x, y)),
    );

    server.registerTool(
        'player_click_minimap',
        {
            description:
                'Player. Walk to a tile by clicking it on the minimap; reaches about eighteen tiles, beyond what the viewport shows.',
            inputSchema: { x: z.number().int(), y: z.number().int() },
        },
        async ({ x, y }) => json(await session.channels.player.clickMinimap(x, y)),
    );

    server.registerTool(
        'player_say',
        {
            description:
                'Player. Say something in public chat, by typing it. "::command" is sent as a command; the server decides whether this account may run it.',
            inputSchema: { text: z.string().min(1).max(80) },
        },
        async ({ text }) => json(await session.channels.player.say(text)),
    );

    server.registerTool(
        'player_camera',
        {
            description:
                'Player. Turn the camera by holding an arrow key for some client loops (30 is one tick). The view shows only a few tiles south of the player until turned.',
            inputSchema: { turn: z.enum(['left', 'right', 'up', 'down']), loops: z.number().int().min(1).optional() },
        },
        async ({ turn, loops }) => json(await session.channels.player.camera(turn, loops)),
    );

    server.registerTool(
        'player_animation',
        {
            description:
                "Player. What the client's cache holds for an animation sequence id: whether it exists, its frames, and its length in ticks.",
            inputSchema: { id: z.number().int() },
        },
        async ({ id }) => json(await session.channels.player.animation(id)),
    );

    server.registerTool(
        'player_screenshot',
        {
            description:
                'Player. Write the current frame as a PNG. Evidence, not an oracle. Without a path it goes to .harness/screenshots/<account>-<time>.png.',
            inputSchema: { path: z.string().optional() },
        },
        async ({ path }) => json({ path: await session.channels.player.screenshot(path ?? session.defaultScreenshotPath()) }),
    );

    server.registerTool(
        'time_advance',
        {
            description: 'Time. Advance the scene by whole server ticks (30 client loops each) and return what the client observed.',
            inputSchema: { ticks: z.number().int().min(1) },
        },
        async ({ ticks }) => json(await session.channels.time.advance(ticks)),
    );

    server.registerTool(
        'time_until',
        {
            description:
                'Time. Advance one tick at a time until an observation of the given type (and fields) appears or the budget runs out. ticksElapsed is the number to assert on afterwards.',
            inputSchema: {
                observation: z.string(),
                where: z.record(z.string(), z.unknown()).optional(),
                maxTicks: z.number().int().min(1),
            },
        },
        async ({ observation, where, maxTicks }) => json(await session.channels.time.until({ observation, where, maxTicks })),
    );

    return server;
};

if (require.main === module) {
    // An MCP host stops this process with a signal; turning it into a normal exit lets the scene's children go too.
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
        process.on(signal, () => process.exit(0));
    }
    const server = createHarnessServer();
    server.connect(new StdioServerTransport(process.stdin, mcpOutput())).catch(error => {
        process.stderr.write(`${error?.stack || error}\n`);
        process.exit(1);
    });
}
