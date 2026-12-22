import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import { findQuest } from '@engine/config/config-handler';
import type { Player } from '@engine/world/actor/player/player';

/** The quest that rids Shilo Village of its undead. Whoever builds it under another id must change it here too. */
export const SHILO_VILLAGE_QUEST = 'rs:shilo_village';

/**
 * Whether the undead still keep this player from Shilo Village and what it offers. A quest's lock counts once the quest is
 * registered on the server: until Shilo Village is built, its village is open to everyone, and from then on only to those
 * who have completed it. Everyone who serves the village asks this: both carts, its people, its gates and the ship.
 */
export const shiloIsOverrun = (player: Player): boolean =>
    findQuest(SHILO_VILLAGE_QUEST) !== null && !questStageReached(questProgressOf(player, SHILO_VILLAGE_QUEST), 'complete');
