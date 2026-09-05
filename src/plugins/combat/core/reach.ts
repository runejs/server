import type { Actor } from '@engine/world/actor/actor';
import { isNpc } from '@engine/world/actor/util';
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
 * orthogonally adjacent to the target's footprint: never a diagonal. A longer reach counts any tile within that
 * many of the footprint.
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
        return dx + dy === 1;
    }
    return Math.max(dx, dy) <= range;
};
