import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { npcSpawns } from '@engine/config/config-handler';
import { activateGameWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { Player } from '@engine/world/actor/player/player';
import { openArena } from '@engine/world/arena';
import { Position } from '@engine/world/position';
import { ManualTickDriver } from '@engine/world/tick-driver';
import type { World } from '@engine/world/world';
import { logger } from '@runejs/common';
import { loadServerConfiguration, serverConfig } from '@server/game/game-server';
import { writeHeapSnapshot } from 'v8';

/**
 * `npm run world:soak -- [--ticks 100000] [--players 8] [--snapshot <file.heapsnapshot>]`: lets a world live, with
 * players logging in, fighting what is near, walking, dropping things, going into private arenas and logging out, and
 * monsters dying and coming back. Then it counts what only ever grows: the lists of the world, and every player and NPC
 * that has left it and is still held by something, which a server that runs for weeks would pay for. It also tells how
 * long the slowest tick took, in which the world stood still for everyone.
 *
 * Players have no client, and their saves go to a folder of their own that is removed afterwards. A leaver held at the
 * end is a leak: --snapshot writes the heap, in which Chrome's developer tools show what holds it.
 */
const value = (name: string): string | undefined => {
    const at = process.argv.indexOf(name);
    return at === -1 ? undefined : process.argv[at + 1];
};
const TICKS = Number(value('--ticks') ?? 100_000);
const PLAYERS = Number(value('--players') ?? 8);
/** Long enough at the end for what waits its time: ground items, respawns, link-dead players. */
const QUIET_TICKS = 1_500;
/** As many names as saves are written for. */
const NAMES = 200;

const collectGarbage = (globalThis as { gc?: () => void }).gc;
const roll = (sides: number): number => Math.floor(Math.random() * sides);
const say = (line: string): void => void process.stdout.write(`${line}\n`);

/** Everyone who has left the world, by what they were, held weakly: those still there after a collection are leaked. */
class Leavers {
    private refs: { ref: WeakRef<object>; what: string }[] = [];
    public left = 0;

    public add(who: object, what: string): void {
        this.left++;
        this.refs.push({ ref: new WeakRef(who), what });
    }

    public held(): Map<string, number> {
        this.refs = this.refs.filter(({ ref }) => ref.deref() !== undefined);
        const counts = new Map<string, number>();
        for (const { what } of this.refs) {
            counts.set(what, (counts.get(what) ?? 0) + 1);
        }
        return new Map([...counts].sort(([, a], [, b]) => b - a));
    }
}

/** The sizes of the world's own lists. Tree entries are counted by looking everywhere at once. */
const sizes = (world: World): Record<string, number> => {
    const everywhere = { x: 0, y: 0, width: 20_000, height: 20_000 };
    const internals = world as unknown as { scheduler: { runningTasks: unknown[] }; pendingRespawns: Set<unknown> };
    const chunks = [
        ...(world.chunkManager as unknown as { chunkMap: Map<string, { npcs: unknown[]; players: unknown[] }> }).chunkMap.values(),
    ];
    const modified = [...world.globalInstance.chunkModifications.values()];
    const stranded = chunks.flatMap(chunk => chunk.npcs as Npc[]).filter(npc => !world.npcList.includes(npc));
    if (stranded.length) {
        say(
            `  on a chunk but not in the world: ${stranded
                .map(npc => npc.key)
                .slice(0, 12)
                .join(', ')}`,
        );
    }
    return {
        npcs: world.npcList.filter(Boolean).length,
        npcTree: world.npcTree.colliding(everywhere).length,
        npcsOnChunks: chunks.reduce((sum, chunk) => sum + chunk.npcs.length, 0),
        players: world.playerList.filter(Boolean).length,
        playerTree: world.playerTree.colliding(everywhere).length,
        playersOnChunks: chunks.reduce((sum, chunk) => sum + chunk.players.length, 0),
        chunks: chunks.length,
        changedTiles: modified.reduce((sum, chunk) => sum + chunk.mods.size, 0),
        groundItems: modified.reduce(
            (sum, chunk) => sum + [...chunk.mods.values()].reduce((on, tile) => on + tile.worldItems.length, 0),
            0,
        ),
        clockListeners: world.tickComplete.observers.length,
        worldTasks: internals.scheduler.runningTasks.length,
        respawnsDue: internals.pendingRespawns.size,
        heapMb: Math.round(process.memoryUsage().heapUsed / 1e6),
    };
};

const main = async (): Promise<void> => {
    if (!collectGarbage) {
        throw new Error('Run node with --expose-gc, as npm run world:soak does.');
    }
    if ((await loadServerConfiguration(value('--config'))) === null) {
        throw new Error('No usable server config.');
    }
    const saves = mkdtempSync(join(tmpdir(), 'runejs-soak-'));
    serverConfig.playerSavePath = saves;
    serverConfig.minimumClientVersion = undefined;
    const driver = new ManualTickDriver();
    const world = await activateGameWorld(driver);
    logger.pinoLogger.level = 'silent';

    const leavers = new Leavers();
    const { deregisterNpc, deregisterPlayer } = world;
    world.deregisterNpc = (npc: Npc) => {
        leavers.add(npc, `npc ${npc.key}`);
        deregisterNpc.call(world, npc);
    };
    world.deregisterPlayer = (player: Player) => {
        leavers.add(player, 'player');
        deregisterPlayer.call(world, player);
    };

    const errors = new Map<string, number>();
    const failed = (error: unknown): void => {
        const what = error instanceof Error ? (error.stack ?? error.message).split('\n').slice(0, 3).join(' | ') : String(error);
        errors.set(what, (errors.get(what) ?? 0) + 1);
    };
    process.on('unhandledRejection', failed);

    const haunts = npcSpawns.map(spawn => spawn.spawnPosition);
    let joined = 0;
    const visitors: { player: Player; leavesAt: number }[] = [];
    const join1 = async (): Promise<void> => {
        const player = new Player(null!, null!, null!, joined, `soak${joined++ % NAMES}`, '', true);
        // As a client of today reports itself, or it is turned away
        player.metadata.clientFeatures = ~0;
        if (!world.registerPlayer(player)) {
            throw new Error('The world is full.');
        }
        await player.init();
        for (const skill of ['attack', 'strength', 'defence', 'hitpoints'] as const) {
            player.skills.setExp(skill, player.skills.getExpForLevel(99));
            player.skills.setLevel(skill, 99);
        }
        const haunt = haunts[roll(haunts.length)];
        player.teleport(new Position(haunt.x, haunt.y, haunt.level));
        visitors.push({ player, leavesAt: world.currentTick + 30 + roll(200) });
    };
    const act = async (player: Player): Promise<void> => {
        const { position } = player;
        const what = roll(20);
        if (what < 10) {
            const near = world.findNearbyNpcs(position, 12, player.instance?.instanceId);
            const npc = near[roll(near.length)];
            const options = ['attack', ...((npc?.options ?? []).filter(option => option && option !== 'hidden') as string[])];
            if (npc) {
                const option = options[roll(2) ? 0 : roll(options.length)].toLowerCase();
                void player.actionPipeline.call('npc_interaction', player, npc, npc.position, option)?.catch?.(failed);
            }
        } else if (what < 15) {
            void player.walkTo(new Position(position.x - 4 + roll(9), position.y - 4 + roll(9), position.level));
        } else if (what < 17) {
            player.instance?.spawnWorldItem({ itemId: 995, amount: 1 + roll(50) }, position.copy(), { owner: player, expires: 300 });
        } else if (what === 17 && !player.arena) {
            const arena = openArena(player, { around: position });
            await world.spawnNpc('rs:goblin', new Position(position.x + 1, position.y, position.level), 'SOUTH', 3, arena.instance, {
                respawn: false,
            });
        } else if (what === 18) {
            (player.arena as { close?: () => void } | null)?.close?.();
        } else {
            const haunt = haunts[roll(haunts.length)];
            player.teleport(new Position(haunt.x, haunt.y, haunt.level));
        }
    };

    // Since the last report, in milliseconds. A tick is 600: far more is the world standing still
    let slowestTick = 0;
    const report = async (title: string): Promise<void> => {
        // Twice, with a turn of the event loop between: what a promise let go of goes the second time
        for (let i = 0; i < 2; i++) {
            await new Promise<void>(resolve => setTimeout(resolve, 20));
            collectGarbage();
        }
        const held = leavers.held();
        const heldSum = [...held.values()].reduce((sum, count) => sum + count, 0);
        say(`${title}: ${JSON.stringify(sizes(world))}`);
        say(`  left the world: ${leavers.left}, still held: ${heldSum} ${JSON.stringify([...held].slice(0, 8))}`);
        say(`  slowest tick: ${slowestTick} ms`);
        slowestTick = 0;
    };

    await report('at the start');
    const startedAt = Date.now();
    for (let tick = 0; tick < TICKS; tick++) {
        while (visitors.length < PLAYERS) {
            await join1();
        }
        for (const visitor of [...visitors]) {
            if (visitor.leavesAt <= world.currentTick || !visitor.player.inWorld) {
                visitor.player.logout();
                visitors.splice(visitors.indexOf(visitor), 1);
            } else if (roll(6) === 0) {
                await act(visitor.player).catch(failed);
            }
        }
        const tickStarted = performance.now();
        await driver.advance(1).catch(failed);
        slowestTick = Math.max(slowestTick, Math.round(performance.now() - tickStarted));
        if ((tick + 1) % Math.max(1, Math.floor(TICKS / 5)) === 0) {
            await report(`after ${tick + 1} ticks (${Math.round((Date.now() - startedAt) / 1000)} s, ${joined} logins)`);
        }
    }
    visitors.splice(0).forEach(({ player }) => player.logout());
    for (let tick = 0; tick < QUIET_TICKS; tick++) {
        await driver.advance(1).catch(failed);
    }
    await report('at the end, with everyone gone');
    [...errors]
        .sort(([, a], [, b]) => b - a)
        .slice(0, 12)
        .forEach(([what, times]) => say(`error x${times}: ${what}`));
    const snapshot = value('--snapshot');
    if (snapshot) {
        say(`heap written to ${writeHeapSnapshot(snapshot)}`);
    }
    rmSync(saves, { recursive: true, force: true });
    process.exit(0);
};

main().catch(error => {
    say(String(error?.stack ?? error));
    process.exit(1);
});
