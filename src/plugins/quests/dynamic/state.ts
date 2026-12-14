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
    /** The last beats the player saw, oldest first: the path a game master reads before writing the next one. */
    played?: string[];
    ending?: string;
}

/** How many played beats are remembered. */
export const PLAYED_KEPT = 30;

const emptyState = (): DynamicQuestState => ({ act: 0, flags: [], journal: [], played: [] });

export const recordPlayed = (state: DynamicQuestState, beatId: string): void => {
    const played = state.played ?? [];
    played.push(beatId);
    state.played = played.slice(-PLAYED_KEPT);
};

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

/** The act the player is in, without creating a quest record for a player who never started it: 0 then. */
export const currentAct = (player: Player, questId: string): number =>
    (player.quests.find(quest => quest.questId === questId)?.metadata?.dynamic as DynamicQuestState | undefined)?.act ?? 0;
