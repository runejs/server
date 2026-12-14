import type { Condition, Effect } from './schema';
import type { DynamicQuest } from './store';
import { type DynamicQuestState, clearFlag, hasFlag, setFlag } from './state';

/**
 * The part of a player that conditions read and effects change. `playerActor` adapts a real player; tests use a
 * plain object.
 */
export interface QuestActor {
    /** What the player carries: inventory and equipment. Conditions read this. */
    itemAmount(itemKey: string): number;
    /** What can be taken from the player: the inventory only. */
    inventoryAmount(itemKey: string): number;
    skillLevel(skill: string): number;
    openSlots(): number;
    stackable(itemKey: string): boolean;
    give(itemKey: string, count: number): void;
    take(itemKey: string, count: number): void;
    /** Mirrors the act (or completion) into the player's quest progress. */
    setProgress(progress: number | 'complete'): void;
    /**
     * The cast member the player is dealing with attacks them, as `as` if given, in a private arena unless told not
     * to; or, with `boss`, the player fights that boss in an arena on the cast member's behalf.
     */
    fight(options: { as?: string; arena: boolean; boss?: string }): void;
    message(text: string): void;
}

export const conditionHolds = (quest: DynamicQuest, state: DynamicQuestState, actor: QuestActor, condition: Condition): boolean => {
    if ('flag' in condition) {
        return hasFlag(state, condition.flag);
    }
    if ('notFlag' in condition) {
        return !hasFlag(state, condition.notFlag);
    }
    if ('hasItem' in condition) {
        return actor.itemAmount(quest.itemKey(condition.hasItem)) >= (condition.count ?? 1);
    }
    if ('lacksItem' in condition) {
        return actor.itemAmount(quest.itemKey(condition.lacksItem)) === 0;
    }
    if ('ending' in condition) {
        return state.ending === condition.ending;
    }
    return actor.skillLevel(condition.skill) >= condition.atLeast;
};

export const conditionsHold = (
    quest: DynamicQuest,
    state: DynamicQuestState,
    actor: QuestActor,
    conditions: Condition[] | undefined,
): boolean => (conditions ?? []).every(condition => conditionHolds(quest, state, actor, condition));

/**
 * Why a beat's effects cannot be applied right now, or null when they can. Effects are all or nothing: a beat that
 * would give an item to a full inventory, or take one the player no longer holds, changes nothing, so talking again
 * replays it.
 */
export const effectsBlocked = (quest: DynamicQuest, actor: QuestActor, effects: Effect[] | undefined): string | null => {
    let slotsNeeded = 0;
    const taking = new Map<string, number>();
    for (const effect of effects ?? []) {
        if ('give' in effect) {
            const key = quest.itemKey(effect.give);
            const count = effect.count ?? 1;
            if (actor.stackable(key)) {
                slotsNeeded += actor.inventoryAmount(key) > 0 ? 0 : 1;
            } else {
                slotsNeeded += count;
            }
        } else if ('take' in effect) {
            const key = quest.itemKey(effect.take);
            taking.set(key, (taking.get(key) ?? 0) + (effect.count ?? 1));
        }
    }

    for (const [key, count] of taking) {
        if (actor.inventoryAmount(key) < count) {
            return 'You need to be carrying that in your inventory.';
        }
    }

    // Taken items free their slots before anything is given.
    const freed = [...taking].reduce((slots, [key, count]) => slots + (actor.stackable(key) ? 0 : count), 0);
    if (slotsNeeded > actor.openSlots() + freed) {
        return "You don't have enough inventory space.";
    }

    return null;
};

/** Applies a beat's effects in order. Call `effectsBlocked` first. */
export const applyEffects = (quest: DynamicQuest, state: DynamicQuestState, actor: QuestActor, effects: Effect[] | undefined): void => {
    const ordered = [...(effects ?? [])].sort((a, b) => Number('give' in a) - Number('give' in b));
    for (const effect of ordered) {
        if ('setFlag' in effect) {
            setFlag(state, effect.setFlag);
        } else if ('clearFlag' in effect) {
            clearFlag(state, effect.clearFlag);
        } else if ('give' in effect) {
            actor.give(quest.itemKey(effect.give), effect.count ?? 1);
        } else if ('take' in effect) {
            actor.take(quest.itemKey(effect.take), effect.count ?? 1);
        } else if ('act' in effect) {
            state.act = effect.act;
            actor.setProgress(effect.act);
        } else if ('fight' in effect) {
            actor.fight({ as: effect.as, arena: effect.arena ?? true, boss: effect.boss });
        } else if ('complete' in effect) {
            // The quest's own completion gives the rewards (the scroll, the xp), as for hand-written quests.
            state.ending = effect.complete;
            actor.setProgress('complete');
        }
    }
};
