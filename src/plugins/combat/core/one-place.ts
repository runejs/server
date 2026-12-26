import type { Actor } from '@engine/world/actor/actor';
import { isNpc, isPlayer } from '@engine/world/actor/util';

/**
 * Whether two actors are in one place, so that they can fight: the same instance, or an NPC put into a player's personal one, for that player
 * alone, wherever they stand. Two copies of a place have the same tiles, and the world has them once more, so their positions say nothing of it.
 */
export const inOnePlace = (one: Actor, other: Actor): boolean => {
    if (one.instance === other.instance) {
        return true;
    }
    if (isNpc(one) && isPlayer(other)) {
        return one.visibleTo(other);
    }
    return isPlayer(one) && isNpc(other) && other.visibleTo(one);
};
