import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import { findQuest } from '@engine/config/config-handler';
import type { Player } from '@engine/world/actor/player/player';

const TROLL_STRONGHOLD = 'rs:troll_stronghold';

/** Whether Troll Stronghold keeps a player out who has not come this far in it. Never until the server has the quest. */
export const wantsStage = (player: Player, stage: number | 'complete'): boolean =>
    !!findQuest(TROLL_STRONGHOLD) && !questStageReached(questProgressOf(player, TROLL_STRONGHOLD), stage);

/** Lost City 377's line for one who has not begun it, at the rocks beyond Death Plateau. */
export const NEEDS_A_REASON = "That looks dangerous. I'll need a good reason before I venture that way.";
