import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { Player } from '@engine/world/actor/player/player';

/** The quest that rids Shilo Village of its undead. */
export const SHILO_VILLAGE_QUEST = 'rs:shilo_village';

/**
 * Whether the undead keep those out who have not done the quest. The one switch for it: the quest is played without it too, and the village is shut
 * only once it is said to be (plans/server/review/quest-shilo-village.md, section 5).
 */
const KEEPS_PEOPLE_OUT = false;

/** Whether this player is kept out. Everyone who serves the village asks this: both carts, its people, its gates and the ship. */
export const shiloIsOverrun = (player: Player): boolean =>
    KEEPS_PEOPLE_OUT && !questStageReached(questProgressOf(player, SHILO_VILLAGE_QUEST), 'complete');
