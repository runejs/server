import type { ActionHook, QuestRequirement } from '@engine/action/hook/action-hook';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

export const stringHookFilter = (expected: string | string[], input: string): boolean => {
    if (Array.isArray(expected)) {
        if (expected.indexOf(input) === -1) {
            return false;
        }
    } else {
        if (expected !== input) {
            return false;
        }
    }

    return true;
};

export const numberHookFilter = (expected: number | number[], input: number): boolean => {
    if (Array.isArray(expected)) {
        if (expected.indexOf(input) === -1) {
            return false;
        }
    } else {
        if (expected !== input) {
            return false;
        }
    }

    return true;
};

export const advancedNumberHookFilter = (
    // undefined: any (a hook that names none)
    expected: number | number[] | undefined,
    input: number,
    options?: string | string[],
    searchOption?: string,
): boolean => {
    if (expected !== undefined) {
        if (Array.isArray(expected)) {
            if (expected.indexOf(input) === -1) {
                return false;
            }
        } else {
            if (expected !== input) {
                return false;
            }
        }
    }

    if (options !== undefined && searchOption !== undefined) {
        if (Array.isArray(options)) {
            return options.indexOf(searchOption) !== -1;
        } else {
            return options === searchOption;
        }
    } else {
        return true;
    }
};

/**
 * A quest requirement filter for hooks that uses the hook's `questRequirement` object: the hook applies when the
 * player's progress in the quest is the named `stage`, or one of the named `stages`. A quest the player has never
 * touched is at stage 0, and a completed one at `'complete'`. A requirement that names neither applies to nobody.
 * @param player The player involved with the hook.
 * @param actionHook The action hook definition to filter.
 */
export function questHookFilter(player: Player, actionHook: ActionHook): boolean {
    const requirement = actionHook.questRequirement;
    if (!requirement) {
        return true;
    }

    return questStageMatches(questProgressOf(player, requirement.questId), requirement);
}

/** The player's progress in a quest as hooks see it: 0 if never started, `'complete'` once complete. */
export function questProgressOf(player: Pick<Player, 'quests'>, questId: string): QuestKey {
    const playerQuest = player.quests.find(quest => quest.questId === questId);
    if (!playerQuest) {
        return 0;
    }
    return playerQuest.complete ? 'complete' : playerQuest.progress;
}

export function questStageMatches(progress: QuestKey, requirement: Pick<QuestRequirement, 'stage' | 'stages'>): boolean {
    if (requirement.stages !== undefined) {
        return requirement.stages.includes(progress);
    }
    if (requirement.stage !== undefined) {
        return progress === requirement.stage;
    }
    return false;
}

/** Whether progress is at or past a stage: a completed quest is past every stage, one under way is past none of `'complete'`. */
export function questStageReached(progress: QuestKey, minimumStage: QuestKey): boolean {
    if (progress === 'complete') {
        return true;
    }
    return minimumStage !== 'complete' && progress >= minimumStage;
}
