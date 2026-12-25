import type { Actor } from '@engine/world/actor/actor';
import { isNpc } from '@engine/world/actor/util';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { canStandAt } from '@engine/world/map/standing';
import { Position } from '@engine/world/position';

/**
 * How many tiles square an actor stands on: players one, NPCs whatever the cache says.
 */
export const footprintOf = (actor: Actor): number => actor.size;

/**
 * The tiles between two footprints on each axis: zero where they overlap on it, one where they touch. The attacker's
 * may be taken as fewer tiles than it covers, `as` of them from its south-west one.
 */
export const gapsBetween = (attacker: Actor, target: Actor, as = footprintOf(attacker)): { dx: number; dy: number } => {
    const a = attacker.position;
    const t = target.position;
    const ts = footprintOf(target);
    return {
        dx: Math.max(t.x - (a.x + as - 1), 0, a.x - (t.x + ts - 1)),
        dy: Math.max(t.y - (a.y + as - 1), 0, a.y - (t.y + ts - 1)),
    };
};

/** The collision flag of a wall on that side of a tile which a step this way crosses. */
const wallCrossed = (dx: number, dy: number): number => (dx < 0 ? 0x8 : dx > 0 ? 0x80 : dy < 0 ? 0x2 : 0x20);

/**
 * Whether nothing stands between two tiles side by side. What fills either tile does not: a door's support stands in the doorway it blocks, and is
 * struck from beside it (rsmod's reach looks at the attacker's tile alone), and two on a house's balance beam, which fills every tile it lies on, strike each
 * other (OSRS, rsprox 2530 and 2773). A wall on the side of either does.
 */
const nothingBetween = (attacker: Actor, from: Position, to: Position): boolean => {
    const { pathfinding, instance } = attacker;
    if (pathfinding.canMoveTo(from, to)) {
        return true;
    }
    if (canStandAt(instance, to)) {
        return false;
    }
    return (
        pathfinding.canMoveTo(to, from) ||
        (!canStandAt(instance, from) &&
            (pathfinding.tileFlags(to.x, to.y, to.level) & wallCrossed(to.x - from.x, to.y - from.y)) === 0 &&
            (pathfinding.tileFlags(from.x, from.y, from.level) & wallCrossed(from.x - to.x, from.y - to.y)) === 0)
    );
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
    const attackerSize = footprintOf(attacker);
    // Distance between the two footprints, the attacker's as well as the target's, on each axis
    const { dx, dy } = gapsBetween(attacker, target);

    if (dx === 0 && dy === 0) {
        // Standing on the target
        return false;
    }
    if (range === 1) {
        if (dx + dy !== 1) {
            return false;
        }
        // Beside the target is not enough: nothing may stand between the two footprints where they touch, or a
        // fence is a safe spot. Any facing pair of tiles along the touching edge will do
        const { x, y, level } = attacker.position;
        const t = target.position;
        const overlapStart = (a: number, as: number, b: number, bs: number) => [Math.max(a, b), Math.min(a + as - 1, b + bs - 1)];
        if (dx === 1) {
            const [from, to] = overlapStart(y, attackerSize, t.y, size);
            const attackerX = t.x > x ? x + attackerSize - 1 : x;
            const targetX = t.x > x ? t.x : t.x + size - 1;
            for (let row = from; row <= to; row++) {
                if (nothingBetween(attacker, new Position(attackerX, row, level), new Position(targetX, row, level))) {
                    return true;
                }
            }
            return false;
        }
        const [from, to] = overlapStart(x, attackerSize, t.x, size);
        const attackerY = t.y > y ? y + attackerSize - 1 : y;
        const targetY = t.y > y ? t.y : t.y + size - 1;
        for (let column = from; column <= to; column++) {
            if (nothingBetween(attacker, new Position(column, attackerY, level), new Position(column, targetY, level))) {
                return true;
            }
        }
        return false;
    }
    // Past a corner one may see another and not be seen: the ray is not the same both ways. A monster's is taken from its target to itself,
    // as Lost City 377's engine has found the game to do (PathingEntity.inApproachDistance), so that whoever can shoot it, it can shoot;
    // of two monsters each one's from the other
    const [from, fromSize, to, toSize] = isNpc(attacker)
        ? [target.position, size, attacker.position, attackerSize]
        : [attacker.position, attackerSize, target.position, size];
    return Math.max(dx, dy) <= range && hasLineOfSight(from, to, fromSize, toSize, attacker.instance);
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
    const { dx, dy } = gapsBetween(attacker, target);
    return Math.max(dx, dy);
};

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
        .filter(([tile, beside]) => nothingBetween(attacker, tile, beside))
        .map(([tile]) => tile)
        .sort((a, b) => distance(a) - distance(b));
};

/**
 * The tiles to shoot or cast from for an attacker who stands on the target: right beside it, as Lost City 377's engine has it, where
 * whoever is under their target is out of approach range and walks to it. None for anybody else, who walks until it is in range.
 */
export const tilesOffTheTarget = (attacker: Actor, target: Actor): Position[] => {
    const { dx, dy } = gapsBetween(attacker, target);
    return dx === 0 && dy === 0 ? meleeApproachTiles(attacker, target) : [];
};
