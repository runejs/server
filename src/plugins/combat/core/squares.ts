import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import type { Area } from '@engine/world/map/area';
import { hasLineOfWalk } from '@engine/world/map/line-of-sight';
import { Position } from '@engine/world/position';

/** A tile anything may stand on: no wall, object or floor in the way (the client's blocked-tile flags). */
const BLOCKED_TILE = 0x1280100;
const TRIES = 50;

const between = (low: number, high: number): number => low + Math.floor(random() * (high - low + 1));

/** Whether anything may stand on the tile, for all that is built there. */
export const isFree = (actor: Actor, position: Position): boolean =>
    !activeWorld.chunkManager.getTile(position)?.blocked &&
    (actor.pathfinding.tileFlags(position.x, position.y, position.level) & BLOCKED_TILE) === 0;

/**
 * A random free tile at least `min` and at most `max` tiles from `around` (Chebyshev distance), on its level, in the
 * actor's instance; null when none turns up in fifty tries. The game's `map_findsquare`, which a teleporting monster
 * or a summoned one lands with (Lost City's abyssal demon and nechryael scripts).
 */
export const freeTileAround = (actor: Actor, around: Position, min: number, max: number): Position | null => {
    for (let i = 0; i < TRIES; i++) {
        const x = around.x + between(-max, max);
        const y = around.y + between(-max, max);
        if (Math.max(Math.abs(x - around.x), Math.abs(y - around.y)) < min) {
            continue;
        }
        const position = new Position(x, y, around.level);
        if (isFree(actor, position)) {
            return position;
        }
    }
    return null;
};

/**
 * Where somebody lands who then walks up to `to`: a random one of all the free tiles at least `min` and at most `max` from it from which one could walk
 * straight there, so never behind a wall, a fence or a counter. Null when there is none. The game's `map_findsquare` with `lineofwalk`, as Lost City 377's
 * scripts have it nearly everywhere and its engine does it (ServerOps.ts).
 */
export const landingBy = (actor: Actor, to: Position, min: number, max: number): Position | null => {
    const across = 2 * max + 1;
    const landings = Array.from(
        { length: across ** 2 },
        (_, i) => new Position(to.x - max + Math.floor(i / across), to.y - max + (i % across), to.level),
    )
        .filter(({ x, y }) => Math.max(Math.abs(x - to.x), Math.abs(y - to.y)) >= min)
        .filter(tile => isFree(actor, tile) && hasLineOfWalk(tile, to, actor.instance));
    return landings.length ? landings[between(0, landings.length - 1)] : null;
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
