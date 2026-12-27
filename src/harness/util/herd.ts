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
const keyOf = ([x, y]: Tile): string => `${x},${y}`;

/** The way for a sheep that is driven from behind, a tile at a time: each with a tile opposite where its driver can stand. */
const wayFor = (sheep: Npc, isThere: (tile: Tile) => boolean): Tile[] | null => {
    const { x, y, level } = sheep.position;
    const from: Tile = [x, y];
    const can = (a: Tile, b: Tile): boolean => sheep.pathfinding.canStep(new Position(...a, level), new Position(...b, level));
    const cameFrom = new Map<string, Tile | null>([[keyOf(from), null]]);
    const line = [from];
    for (let at = line.shift(); at; at = line.shift()) {
        if (isThere(at)) {
            const way: Tile[] = [];
            for (let step: Tile | null | undefined = at; step; step = cameFrom.get(keyOf(step))) {
                way.unshift(step);
            }
            return way.slice(1);
        }
        for (const [dx, dy] of WAYS) {
            const next: Tile = [at[0] + dx, at[1] + dy];
            const behind: Tile = [at[0] - dx, at[1] - dy];
            const isFar = Math.max(Math.abs(next[0] - x), Math.abs(next[1] - y)) > REACH;
            if (!isFar && !cameFrom.has(keyOf(next)) && can(at, next) && can(at, behind)) {
                cameFrom.set(keyOf(next), at);
                line.push(next);
            }
        }
    }
    return null;
};

/**
 * Drives a sheep until it stands where it is wanted, by prods from behind, a tile each, asking the way anew after every one: it goes back to its
 * own ways in between. Gives back how many prods it took.
 */
export const drives = async (
    walker: Walker,
    player: PlayerChannel,
    time: Lockstep,
    sheep: Npc,
    isThere: (tile: Tile) => boolean,
): Promise<number> => {
    for (let prods = 0, tries = 0; tries < 400; tries++) {
        const { x, y } = sheep.position;
        if (isThere([x, y])) {
            return prods;
        }
        const [next] = wayFor(sheep, isThere) ?? [];
        if (!next) {
            await walker.step();
            continue;
        }
        await walker.go(2 * x - next[0], 2 * y - next[1]);
        if (sheep.position.x !== x || sheep.position.y !== y) {
            continue;
        }
        const ref = `npc:${sheep.worldIndex}`;
        await player.click(ref, 'Prod').catch(() => clickInView(player, time, ref, 'Prod'));
        await walker.step(2);
        prods++;
    }
    throw new Error(`The sheep never got there: at ${sheep.position.x},${sheep.position.y}`);
};
