import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import type { Area } from '@engine/world/map/area';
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
