import { activeWorld } from '@engine/world';
import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { tileFlagsIn } from './standing';

/**
 * Where an NPC walks, named and tested as Lost City 377's moverestrict (its engine's CollisionStrategy): `normal`, as everybody, never onto blocked
 * floor (water, say); `blocked` on such floor and nothing else, as a duck; `blocked+normal` over all of it, stopped only by what stops an arrow, as
 * a ghast or a gull; `indoors` under a roof, `outdoors` never under one; `nomove` nowhere.
 *
 * UNVERIFIED (CW-130): the 27 kinds that stand by or on blocked floor and that neither Lost City nor a recording tells of (gulls by numbers of
 * their own, butterflies, a few bats, hobgoblins and others) are `normal`, as all were before. A recording of one of them walking would settle it.
 */
export const MOVE_RESTRICTS = ['normal', 'blocked', 'blocked+normal', 'indoors', 'outdoors', 'nomove'] as const;
export type MoveRestrict = (typeof MOVE_RESTRICTS)[number];

/** Those whom nobody who stands in their way stops, as they swim or fly past: the game's engine asks no occupancy of them. */
export const passesOthers = (restrict: MoveRestrict): boolean => restrict === 'blocked' || restrict === 'blocked+normal';

const FLOOR = 0x200000;
const ROOF_SETTING = 0x4;
/** The walls and the object of a tile; what of them stops a projectile lies nine bits up. */
const WALLS_AND_OBJECT = 0x1ff;
const PROJECTILE_SHIFT = 9;

/** What of a tile stops a step onto it, by the way the step goes: the client's masks. */
const ONTO: Record<string, number> = {
    '-1,0': 0x1280108,
    '1,0': 0x1280180,
    '0,-1': 0x1280102,
    '0,1': 0x1280120,
    '-1,-1': 0x128010e,
    '1,-1': 0x1280183,
    '-1,1': 0x1280138,
    '1,1': 0x12801e0,
};

const letsIn = (restrict: MoveRestrict, instance: WorldInstance, x: number, y: number, level: number, mask: number): boolean => {
    const flags = tileFlagsIn(instance, x, y, level);
    if (restrict === 'blocked+normal') {
        return (flags & ((mask & WALLS_AND_OBJECT) << PROJECTILE_SHIFT)) === 0;
    }
    const tile = activeWorld.chunkManager.getTile(new Position(x, y, level));
    const isFloorBlocked = tile?.blocked === true || (flags & FLOOR) !== 0;
    if ((flags & mask & ~FLOOR) !== 0 || isFloorBlocked !== (restrict === 'blocked')) {
        return false;
    }
    const isUnderRoof = ((tile?.settings ?? 0) & ROOF_SETTING) !== 0;
    return restrict === 'blocked' || isUnderRoof === (restrict === 'indoors');
};

/** Whether the ground lets one so restricted take a step to a tile beside: that tile, and for a diagonal both corners, are where it walks. */
export const letsStep = (restrict: Exclude<MoveRestrict, 'normal'>, instance: WorldInstance, from: Position, to: Position): boolean => {
    const dx = Math.sign(to.x - from.x);
    const dy = Math.sign(to.y - from.y);
    if (restrict === 'nomove' || (dx === 0 && dy === 0)) {
        return false;
    }
    const { level } = from;
    return (
        letsIn(restrict, instance, from.x + dx, from.y + dy, level, ONTO[`${dx},${dy}`]) &&
        (dx === 0 ||
            dy === 0 ||
            (letsIn(restrict, instance, from.x + dx, from.y, level, ONTO[`${dx},0`]) &&
                letsIn(restrict, instance, from.x, from.y + dy, level, ONTO[`0,${dy}`])))
    );
};
