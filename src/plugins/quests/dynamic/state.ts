import type { PlayerQuest } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * A player's place in one dynamic quest. It lives in `PlayerQuest.metadata`, which the player save already keeps.
 * `PlayerQuest.progress` mirrors the act (0 before the quest starts, then 1, 2, ..., then 'complete'), so the quest
 * tab colours, quest points and requirements work the way they do for hand-written quests.
 */
export interface DynamicQuestState {
    act: number;
    flags: string[];
    /** The beats whose journal sentence the player has earned, in the order they were played. */
    journal: string[];
    ending?: string;
}

const emptyState = (): DynamicQuestState => ({ act: 0, flags: [], journal: [] });

/** The player's state in a quest, created on first use. The returned object is the saved one: mutate it in place. */
export const questState = (player: Player, questId: string): DynamicQuestState => {
    const quest: PlayerQuest = player.getQuest(questId);
    const state = quest.metadata.dynamic as DynamicQuestState | undefined;
    if (state) {
        return state;
    }

    const created = emptyState();
    quest.metadata.dynamic = created;
    return created;
};

export const hasFlag = (state: DynamicQuestState, flag: string): boolean => state.flags.includes(flag);

export const setFlag = (state: DynamicQuestState, flag: string): void => {
    if (!state.flags.includes(flag)) {
        state.flags.push(flag);
    }
};

export const clearFlag = (state: DynamicQuestState, flag: string): void => {
    state.flags = state.flags.filter(existing => existing !== flag);
};
