import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import type { EssenceMineEntrance } from '@plugins/skills/runecrafting/essence-mine.plugin';
import { EMPTY_ORB, FULL_ORB, Stage, stageOf, stateOf } from './stages';

const PLACES_NEEDED = 3;

/**
 * The scrying orb as a player lands in the Rune Essence mine: from the third different place on, it is full. The message and the
 * orb lighting up are on all three films; Lost City 377 fills it on landing too.
 */
// UNVERIFIED (CQ-66): that a teleport counts only with the orb carried, and that the places stay counted for a new orb. Both wikis and
// the mage himself say the orb must be carried; Lost City 377 counts without it. A film of a player who left it behind would settle it.
export const scryTheMine = (player: Player, from: EssenceMineEntrance): void => {
    if (stageOf(player) !== Stage.scrying || !player.inventory.has(EMPTY_ORB)) {
        return;
    }
    const state = stateOf(player);
    const places = new Set([...(state.scryedFrom ?? []), from]);
    state.scryedFrom = [...places];
    if (places.size < PLACES_NEEDED) {
        return;
    }
    player.inventory.set(player.inventory.findIndex(EMPTY_ORB), { itemId: gameId(FULL_ORB), amount: 1 });
    player.sendMessage('Your scrying orb has absorbed enough teleport information.');
};
