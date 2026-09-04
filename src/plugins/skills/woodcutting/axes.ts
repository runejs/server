import type { Player } from '@engine/world/actor/player/player';
import { AXES, type Axe } from './woodcutting.constants';

/**
 * The best axe the player is carrying or wielding and has the level to swing, or null. Shared by everything that
 * fells: trees, and canoe stations.
 */
export const bestAxe = (player: Player): Axe | null => {
    const level = player.skills.getLevel('woodcutting');
    return AXES.find(candidate => level >= candidate.level && player.hasItemOnPerson(candidate.itemId)) ?? null;
};
