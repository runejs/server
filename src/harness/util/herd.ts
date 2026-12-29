import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from '../player';
import type { Lockstep } from '../time';
import type { Walker } from './walker/walker';

type Tile = [x: number, y: number];
const WAYS: Tile[] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
];
const REACH = 70;
/** What a corner costs in tiles: the driver has to walk around the sheep for it, and it goes its own way meanwhile. */
const CORNER = 5;
/** From how far behind it a click still leads straight on to it, and not around. */
const BEHIND = 3;
/** Twenty minutes at one of them. */
const GIVES_UP_AFTER = 2000;
/** Longer than it takes one to go its own way again: whoever has not come out of a corner by then is held in it. */
const WAITS_FOR = 45;
const keyOf = ([x, y]: Tile): string => `${x},${y}`;

/** Whether a sheep can go from a tile to the next, asked of the ground once each: whoever stands there just now is gone when it comes to it. */
const stepsOf = (sheep: Npc): ((from: Tile, to: Tile) => boolean) => {
    const { level } = sheep.position;
    const known = new Map<string, boolean>();
    return (from, to) => {
        const key = `${keyOf(from)}>${keyOf(to)}`;
        const can = known.get(key) ?? sheep.pathfinding.groundLets(new Position(...from, level), new Position(...to, level));
        known.set(key, can);
        return can;
    };
};

/**
 * Which way to drive a sheep next, from behind and a tile at a time, for the way with the fewest tiles and corners: each tile of it with one
 * opposite where the driver can stand. `heading` is the way it is driven now, if any.
 */
const nextWay = ([x, y]: Tile, can: ReturnType<typeof stepsOf>, isThere: (tile: Tile) => boolean, heading: number): Tile | null => {
    const byCost: { at: Tile; way: number; first: number }[][] = [[{ at: [x, y], way: heading, first: -1 }]];
    const done = new Set<string>();
    for (let cost = 0; cost < byCost.length; cost++) {
        for (const { at, way, first } of byCost[cost] ?? []) {
            if (isThere(at)) {
                return WAYS[first] ?? null;
            }
            const state = `${keyOf(at)}/${way}`;
            if (done.has(state)) {
                continue;
            }
            done.add(state);
            WAYS.forEach(([dx, dy], turned) => {
                const next: Tile = [at[0] + dx, at[1] + dy];
                const isFar = Math.max(Math.abs(next[0] - x), Math.abs(next[1] - y)) > REACH;
                if (isFar || done.has(`${keyOf(next)}/${turned}`) || !can(at, next) || !can(at, [at[0] - dx, at[1] - dy])) {
                    return;
                }
                const then = cost + 1 + (turned === way ? 0 : CORNER);
                byCost[then] ??= [];
                byCost[then].push({ at: next, way: turned, first: first === -1 ? turned : first });
            });
        }
    }
    return null;
};

const standsBehind = ([x, y]: Tile, [dx, dy]: Tile, driver: { x: number; y: number }): boolean =>
    Array.from({ length: BEHIND }, (_, i) => i + 1).some(off => driver.x === x - off * dx && driver.y === y - off * dy);

/**
 * Drives a sheep until it stands where it is wanted, as a player does: a prod from behind, and on it with the next click before it has taken its
 * step, which walks the driver on by the tile it goes; around it only for a corner, or when it has gone its own way. Gives back how many tiles it
 * was driven. `isOver`: whether what it was driven for has come about on the way.
 */
const drives = async (
    walker: Walker,
    player: PlayerChannel,
    time: Lockstep,
    sheep: Npc,
    isThere: (tile: Tile) => boolean,
    isOver: () => boolean,
): Promise<number> => {
    const can = stepsOf(sheep);
    const ref = `npc:${sheep.worldIndex}`;
    const from = time.tick;
    let heading = -1;
    let driven = 0;
    let waited = 0;
    // From above, where nothing stands before it
    await player.camera('up', 100);
    while (time.tick - from < GIVES_UP_AFTER) {
        const { x, y } = sheep.position;
        if (isOver() || isThere([x, y])) {
            return driven;
        }
        // Prodded, and off in the coming tick: the next click is for where it goes
        const { walkingQueue } = sheep;
        const isOff = heading !== -1 && walkingQueue.moving() && !walkingQueue.heldUp && standsBehind([x, y], WAYS[heading], walker.at);
        const at: Tile = isOff ? [x + WAYS[heading][0], y + WAYS[heading][1]] : [x, y];
        if (isOff && isThere(at)) {
            await walker.step();
            driven++;
            continue;
        }
        const way = nextWay(at, can, isThere, heading);
        if (!way) {
            if (++waited > WAITS_FOR) {
                throw new Error(`The sheep is in a corner: at ${x},${y}`);
            }
            await walker.step();
            continue;
        }
        waited = 0;
        heading = WAYS.indexOf(way);
        if (!standsBehind(at, way, walker.at)) {
            // It may have gone on when they get there: then they look again
            await walker.go(at[0] - way[0], at[1] - way[1]).catch(() => walker.step());
            continue;
        }
        // Something may stand before it for once: the camera a little on, and again
        await player.click(ref, 'Prod').catch(() => player.camera('left', 20));
        await walker.step();
        driven += sheep.position.x === x && sheep.position.y === y ? 0 : 1;
    }
    throw new Error(
        `The sheep never got there in ${GIVES_UP_AFTER} ticks, ${driven} tiles driven: at ${sheep.position.x},${sheep.position.y}`,
    );
};

/**
 * The same with whichever of a flock can be got there, the nearest first: one that slips into a corner is left there, as a player would leave
 * it, until the world puts it back on its own tile. Gives back which it was, and how many tiles that one was driven.
 */
export const drivesOneOf = async (
    walker: Walker,
    player: PlayerChannel,
    time: Lockstep,
    flock: Npc[],
    isThere: (tile: Tile) => boolean,
    isOver: () => boolean = () => false,
): Promise<{ sheep: Npc; from: Position; driven: number }> => {
    const failures: string[] = [];
    const away = ({ position }: Npc): number => position.distanceBetween(walker.me.position);
    for (const sheep of [...flock].sort((one, other) => away(one) - away(other))) {
        await walker.go(sheep.position.x, sheep.position.y, 4);
        const from = sheep.position.copy();
        try {
            return { sheep, from, driven: await drives(walker, player, time, sheep, isThere, isOver) };
        } catch (error) {
            failures.push(String(error));
        }
    }
    throw new Error(`None of the flock got there: ${failures.join('; ')}`);
};
