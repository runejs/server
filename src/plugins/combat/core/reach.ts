import type { Actor } from '@engine/world/actor/actor';
import { isNpc } from '@engine/world/actor/util';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { Position } from '@engine/world/position';
import { npcDetailsOf } from './npc-details';

/**
 * How many tiles square an actor stands on: players one, NPCs whatever the cache says.
 */
export const footprintOf = (actor: Actor): number => {
    if (!isNpc(actor)) {
        return 1;
    }
    return npcDetailsOf(actor)?.rendering?.boundary || 1;
};

/**
 * Whether the attacker can hit the target with a weapon of the given range. Melee, range one, needs a tile
 * orthogonally adjacent to the target's footprint: never a diagonal. A longer reach, a halberd's two or a
 * bow's seven, counts any tile within that many of the footprint with a clear line of sight to it: a fence
 * is no cover from an arrow, a wall is.
 */
export const withinMeleeReach = (attacker: Actor, target: Actor, range = 1): boolean => {
    if (attacker.position.level !== target.position.level) {
        return false;
    }

    const size = footprintOf(target);
    const { x, y } = attacker.position;
    // Distance from the attacker to the nearest tile of the footprint, on each axis
    const dx = Math.max(target.position.x - x, 0, x - (target.position.x + size - 1));
    const dy = Math.max(target.position.y - y, 0, y - (target.position.y + size - 1));

    if (dx === 0 && dy === 0) {
        // Standing on the target
        return false;
    }
    if (range === 1) {
        if (dx + dy !== 1) {
            return false;
        }
        // Beside the target is not enough: nothing may stand between the two tiles, or a fence is a safe spot
        const beside = new Position(
            clamp(x, target.position.x, target.position.x + size - 1),
            clamp(y, target.position.y, target.position.y + size - 1),
            attacker.position.level,
        );
        return attacker.pathfinding.canMoveTo(attacker.position, beside);
    }
    return Math.max(dx, dy) <= range && hasLineOfSight(attacker.position, target.position, footprintOf(attacker), size, attacker.instance);
};

/**
 * Reach by range alone, as `withinMeleeReach` reads it: the name says which weapons use it.
 */
export const withinReach = withinMeleeReach;

/**
 * How many tiles lie between the attacker and the nearest tile of the target's footprint, the longer axis
 * counting: what a projectile's flight is measured by.
 */
export const distanceToFootprint = (attacker: Actor, target: Actor): number => {
    const size = footprintOf(target);
    const { x, y } = attacker.position;
    const dx = Math.max(target.position.x - x, 0, x - (target.position.x + size - 1));
    const dy = Math.max(target.position.y - y, 0, y - (target.position.y + size - 1));
    return Math.max(dx, dy);
};

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(value, max));

/**
 * The tiles a melee attacker can swing from: those orthogonally beside the target's footprint with nothing
 * between them and it, nearest to the attacker first. A route to the target itself may end on a diagonal or on
 * top of the target, which is no good; a route to one of these ends in reach.
 */
export const meleeApproachTiles = (attacker: Actor, target: Actor): Position[] => {
    const size = footprintOf(target);
    const { x, y, level } = target.position;
    const tiles: [Position, Position][] = [];
    for (let i = 0; i < size; i++) {
        tiles.push([new Position(x - 1, y + i, level), new Position(x, y + i, level)]);
        tiles.push([new Position(x + size, y + i, level), new Position(x + size - 1, y + i, level)]);
        tiles.push([new Position(x + i, y - 1, level), new Position(x + i, y, level)]);
        tiles.push([new Position(x + i, y + size, level), new Position(x + i, y + size - 1, level)]);
    }
    const distance = (tile: Position): number => Math.abs(tile.x - attacker.position.x) + Math.abs(tile.y - attacker.position.y);
    return tiles
        .filter(([tile, beside]) => attacker.pathfinding.canMoveTo(tile, beside))
        .map(([tile]) => tile)
        .sort((a, b) => distance(a) - distance(b));
};
