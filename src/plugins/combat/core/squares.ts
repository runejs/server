import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import type { Area } from '@engine/world/map/area';
import { hasLineOfSight, hasLineOfWalk } from '@engine/world/map/line-of-sight';
import { Position } from '@engine/world/position';

/** A tile anything may stand on: no wall, object or floor in the way (the client's blocked-tile flags). */
const BLOCKED_TILE = 0x1280100;
const TRIES = 50;

const between = (low: number, high: number): number => low + Math.floor(random() * (high - low + 1));

/** Whether anything may stand on the tile, for all that is built there. */
export const isFree = (actor: Actor, position: Position): boolean =>
    !activeWorld.chunkManager.getTile(position)?.blocked &&
    (actor.pathfinding.tileFlags(position.x, position.y, position.level) & BLOCKED_TILE) === 0;

/** How a tile must lie to the one it is looked for around: one could walk straight between the two, or see from one to the other; or as it may. */
type Reach = 'walk' | 'sight' | 'any';
const reaches = (actor: Actor, from: Position, to: Position, how: Reach): boolean =>
    how === 'any' || (how === 'walk' ? hasLineOfWalk(from, to, actor.instance) : hasLineOfSight(from, to, 1, 1, actor.instance));

/**
 * A random one of all the free tiles at least `min` and at most `max` tiles from `around` (Chebyshev distance), on its level, in the actor's instance, from
 * which one could walk straight there, unless `how` says otherwise: so nobody lands behind a wall, a fence or a counter. Null when there is none. The game's
 * `map_findsquare`, with `lineofwalk` as Lost City 377's scripts have it nearly everywhere, done as its engine does it (ServerOps.ts).
 */
export const freeTileAround = (actor: Actor, around: Position, min: number, max: number, how: Reach = 'walk'): Position | null => {
    const { x, y, level } = around;
    const across = 2 * max + 1;
    const tiles = Array.from(
        { length: across ** 2 },
        (_, i) => new Position(x - max + Math.floor(i / across), y - max + (i % across), level),
    )
        .filter(tile => Math.max(Math.abs(tile.x - x), Math.abs(tile.y - y)) >= min)
        .filter(tile => isFree(actor, tile) && reaches(actor, tile, around, how));
    return tiles.length ? tiles[between(0, tiles.length - 1)] : null;
};

/** A random free tile of an area, on its level, in the actor's instance; null when none turns up in fifty tries. */
export const freeTileIn = (actor: Actor, area: Area): Position | null => {
    for (let i = 0; i < TRIES; i++) {
        const position = new Position(between(area.x, area.x + area.w - 1), between(area.y, area.y + area.h - 1), area.level ?? 0);
        if (isFree(actor, position)) {
            return position;
        }
    }
    return null;
};
