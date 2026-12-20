import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import { Position } from '@engine/world/position';

/** A tile anything may stand on: no wall, object or floor in the way (the client's blocked-tile flags). */
const BLOCKED_TILE = 0x1280100;
const TRIES = 50;

const between = (low: number, high: number): number => low + Math.floor(random() * (high - low + 1));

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
        const tile = activeWorld.chunkManager.getTile(position);
        if (!tile?.blocked && (actor.pathfinding.tileFlags(x, y, around.level) & BLOCKED_TILE) === 0) {
            return position;
        }
    }
    return null;
};
