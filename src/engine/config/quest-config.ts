import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { logger } from '@runejs/common';

export type QuestKey = number | 'complete';

export type QuestStageHandler = {
    [key in QuestKey]?: (player: Player) => void | Promise<void>;
};

export type QuestDialogueHandler = {
    [key in QuestKey]?: (player: Player, npc: Npc) => void | Promise<void>;
};

export type QuestJournalHandler = {
    [key in QuestKey]?: ((player: Player) => Promise<string>) | ((player: Player) => string) | string;
};

/** One value a quest sets in the client: a whole varp, or one varbit within a varp (the rest of it kept). */
export type QuestVarpValue = { varp: number; value: number } | { varbit: number; value: number };

/** What a quest sets in the client, derived from the player's saved progress and the quest's metadata. */
export type QuestVarps = (quest: PlayerQuest, player: Player) => QuestVarpValue[];

export interface QuestCompletion {
    /** The scroll shown on completion, with its jingle. A quest without one (a miniquest) completes quietly. */
    questCompleteWidget?: {
        /** The line under "Congratulations!", for a quest whose scroll does not say the usual one (questScrollTitle); by the player where it has two ends. */
        title?: string | ((player: Player) => string);
        /** The points' line, for a scroll that does not say the usual one (questScrollPoints). */
        pointsText?: string;
        /** By the player where they had a choice of what they were given. */
        rewardText?: string[] | ((player: Player) => string[]);
        modelId?: number;
        itemId?: number;
        modelRotationX?: number;
        modelRotationY?: number;
        modelZoom?: number;
        /** How many pixels lower than usual the thing stands on the scroll, as the game's own script moves it for some quests (if_setposition). */
        modelDown?: number;
        /** The jingle it opens with, each quest's own; without one, any of those of jingles.json. */
        jingle?: string;
    };
    giveRewards?: ((player?: Player) => void) | ((player?: Player) => Promise<void>);
}

export class PlayerQuest {
    public readonly questId: string;
    public progress: QuestKey = 0;
    public complete: boolean = false;
    public readonly metadata: { [key: string]: any } = {};

    public constructor(questId: string) {
        this.questId = questId;
    }
}

export function questDialogueActionFactory(
    questId: string,
    npcDialogueHandler: QuestDialogueHandler,
    stageHandler: (player: Player) => Promise<void>,
): npcInteractionActionHandler {
    return async ({ player, npc }) => {
        const quest = player.getQuest(questId);
        if (!quest) {
            return;
        }

        const progress = quest.progress;
        const dialogueHandler = npcDialogueHandler[progress];
        if (dialogueHandler) {
            try {
                await dialogueHandler(player, npc);
            } catch (e) {
                logger.error(e);
            }

            await stageHandler(player);
        }
    };
}
