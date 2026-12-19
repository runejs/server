import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { logger } from '@runejs/common';

/**
 * The mini tutorial's progress. It is a tutorial, not a quest: it has no quest-tab line, no journal and no quest
 * points, and its stage lives in the player's saved metadata (`tutorialProgress`, `tutorialComplete`). Saves from
 * before it moved here kept it in the quest list as `tyn:goblin_diplomacy`; loading moves that entry here.
 */
export const tutorialProgress = (player: Player): number => player.savedMetadata.tutorialProgress ?? 0;

export const setTutorialProgress = (player: Player, stage: number): void => {
    player.savedMetadata.tutorialProgress = stage;
};

/** Ends the tutorial for good: the player is not put back into it on login. */
export const completeTutorial = (player: Player): void => {
    player.savedMetadata.tutorialComplete = true;
};

export type TutorialStageHandler = { [stage: number]: (player: Player) => void | Promise<void> };

export type TutorialDialogueHandler = { [stage: number]: (player: Player, npc: Npc) => void | Promise<void> };

/**
 * Talking to a tutor: the dialogue for the player's stage, then whatever the stage they reach asks of them. Does
 * nothing once the tutorial is over, or at a stage the tutor has nothing for.
 */
export function tutorialDialogueAction(
    dialogues: TutorialDialogueHandler,
    afterwards: (player: Player) => Promise<void>,
): npcInteractionActionHandler {
    return async ({ player, npc }) => {
        if (player.savedMetadata.tutorialComplete) {
            return;
        }
        const dialogue = dialogues[tutorialProgress(player)];
        if (!dialogue) {
            return;
        }
        try {
            await dialogue(player, npc);
        } catch (error) {
            logger.error(error);
        }
        await afterwards(player);
    };
}
