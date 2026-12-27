import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from '../player';
import type { Lockstep } from '../time';
import { clickInView } from './click-in-view';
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
const MOST_PRODS = 500;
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
const nextWay = (
    { position: { x, y } }: Npc,
    can: ReturnType<typeof stepsOf>,
    isThere: (tile: Tile) => boolean,
    heading: number,
): Tile | null => {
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
 * Drives a sheep until it stands where it is wanted, as a player does: a prod from behind and the next one at once, which walks the driver on by
 * the tile it has gone, and around it only for a corner or when it has gone its own way. Gives back how many prods it took.
 */
export const drives = async (
    walker: Walker,
    player: PlayerChannel,
    time: Lockstep,
    sheep: Npc,
    isThere: (tile: Tile) => boolean,
): Promise<number> => {
    const can = stepsOf(sheep);
    let heading = -1;
    let prods = 0;
    let waited = 0;
    for (let tries = 0; tries < 2 * MOST_PRODS && prods < MOST_PRODS; tries++) {
        const { x, y } = sheep.position;
        if (isThere([x, y])) {
            return prods;
        }
        const way = nextWay(sheep, can, isThere, heading);
        if (!way) {
            if (++waited > WAITS_FOR) {
                throw new Error(`The sheep is in a corner: at ${x},${y}`);
            }
            await walker.step();
            continue;
        }
        waited = 0;
        heading = WAYS.indexOf(way);
        if (!standsBehind([x, y], way, walker.at)) {
            // It may have gone on when they get there: then they look again
            await walker.go(x - way[0], y - way[1]).catch(() => walker.step());
            if (sheep.position.x !== x || sheep.position.y !== y) {
                continue;
            }
        }
        const ref = `npc:${sheep.worldIndex}`;
        await player.click(ref, 'Prod').catch(() => clickInView(player, time, ref, 'Prod'));
        prods++;
        for (let wait = 0; wait < 4 && sheep.position.x === x && sheep.position.y === y; wait++) {
            await walker.step();
        }
    }
    throw new Error(`The sheep never got there in ${prods} prods: at ${sheep.position.x},${sheep.position.y}`);
};

/**
 * The same with whichever of a flock can be got there, the nearest first: one that slips into a corner is left there, as a player would leave
 * it, until the world puts it back on its own tile. Gives back which it was, and how many prods that one took.
 */
export const drivesOneOf = async (
    walker: Walker,
    player: PlayerChannel,
    time: Lockstep,
    flock: Npc[],
    isThere: (tile: Tile) => boolean,
): Promise<{ sheep: Npc; from: Position; prods: number }> => {
    const failures: string[] = [];
    const away = ({ position }: Npc): number => position.distanceBetween(walker.me.position);
    for (const sheep of [...flock].sort((one, other) => away(one) - away(other))) {
        await walker.go(sheep.position.x, sheep.position.y, 4);
        const from = sheep.position.copy();
        try {
            return { sheep, from, prods: await drives(walker, player, time, sheep, isThere) };
        } catch (error) {
            failures.push(String(error));
        }
    }
    throw new Error(`None of the flock got there: ${failures.join('; ')}`);
};
