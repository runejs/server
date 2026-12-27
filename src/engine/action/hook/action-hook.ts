import type { ActionType } from '@engine/action/action-pipeline';
import type { QuestKey } from '@engine/config/quest-config';
import { actionHookMap } from '@engine/plugins/loader';
import { logger } from '@runejs/common';

/**
 * Defines a quest requirement for an action hook.
 */
export interface QuestRequirement {
    questId: string;
    /** The one stage the hook applies at. */
    stage?: QuestKey;
    /** The stages the hook applies at, `'complete'` among them if wanted; takes the place of `stage`. */
    stages?: QuestKey[];
}

/**
 * Defines a generic extensible game content action hook.
 */
export interface ActionHook<A = any, H = any> {
    // The type of action to perform
    type: ActionType;
    // Whether or not this hook will allow other hooks from the same action to queue after it
    multi?: boolean;
    // The action's priority over other actions
    priority?: number;
    // [optional] Quest requirements that must be completed in order to run this hook
    questRequirement?: QuestRequirement;
    // [optional] The action function to be performed
    handler?: H;
    /** The plugin the hook is from, as the loader writes it down: whom an error is blamed on. */
    plugin?: string;
    /**
     * The hook may hand the action on: if its handler returns (or resolves to) {@link PASS}, the next matching hook
     * answers instead, in the pipeline's order (quest-gated first, then by descending `priority`). A spade's dig at
     * one quest's spot, say, passes every other dig to whoever digs elsewhere. For NPC clicks, see that pipe's own
     * note: there hooks that may pass answer in turn while the rest run alongside. For objects, and items used on them,
     * see {@link runHooks}.
     */
    mayPass?: boolean;
    /**
     * [optional] For clicks on NPCs and scenery, and items used on scenery: the hook is asked before every other, those gated on a quest among them, and
     * the rest get the click, as if it were not there, only if it answers {@link PASS}. For something that can befall any
     * NPC or crate whatever else it does: it passes at once (not by a promise) when the click is none of its business.
     */
    first?: boolean;
}

/** What a handler of a hook declared `mayPass` returns to let the next matching hook answer the action instead. */
export const PASS = 'pass' as const;

/** Asks the hooks marked `first`, in their order: what the one that took the action answered, or {@link PASS} if none did. */
export const askFirst = <A>(hooks: ActionHook<A, (action: A) => unknown>[], action: A): unknown => {
    for (const hook of hooks) {
        const answer = hook.handler?.(action);
        if (answer !== PASS) {
            return answer;
        }
    }
    return PASS;
};

/**
 * Runs the hooks that answer a click on scenery once the player has got there. They run side by side, as they always
 * have, but for one that may pass: those after it, in the pipeline's order, run only if it answers {@link PASS}.
 */
export const runHooks = <A>(hooks: ActionHook<A, (action: A) => unknown>[], action: A): unknown[] => {
    const first = hooks.findIndex(hook => hook.mayPass);
    if (first === -1) {
        return hooks.map(hook => hook.handler?.(action));
    }
    const rest = async (): Promise<void> => {
        if ((await hooks[first].handler?.(action)) === PASS) {
            await Promise.all(runHooks(hooks.slice(first + 1), action));
        }
    };
    return [...hooks.slice(0, first).map(hook => hook.handler?.(action)), rest()];
};

/** A delay or a queue ends with a word, or with nothing, for one who has left or moved on: that is no fault. */
const blame = ({ type, plugin }: ActionHook, error: unknown): void => {
    if (error && typeof error !== 'string') {
        logger.error(`Error handling action ${type} in ${plugin ?? 'a plugin nobody named'}`);
        logger.error(error);
    }
};

/**
 * Tells every hook of something that all of them hear of (a login, an NPC that comes into the world), in this very turn and without waiting for any. Each is by
 * itself: a fault in one is logged with its plugin's name, and costs nobody the others.
 */
export const tellEach = <A>(hooks: ActionHook<A, (action: A) => unknown>[], action: A): void => {
    for (const hook of hooks) {
        try {
            const answer = hook.handler?.(action);
            if (answer instanceof Promise) {
                answer.catch(error => blame(hook, error));
            }
        } catch (error) {
            blame(hook, error);
        }
    }
};

/** The same, but each only once the one before it is done (a blow, a death). */
export const tellInTurn = async <A>(hooks: ActionHook<A, (action: A) => unknown>[], action: A): Promise<void> => {
    for (const hook of hooks) {
        try {
            await hook.handler?.(action);
        } catch (error) {
            blame(hook, error);
        }
    }
};

/**
 * Fetches the list of all discovered action hooks of the specified type.
 * @param actionType The Action Type to find the hook for.
 * @param filter [optional] Filter criteria to apply to the returned list.
 */
export const getActionHooks = <T extends ActionHook>(actionType: ActionType, filter?: (actionHook: T) => boolean): T[] => {
    const hooks = actionHookMap[actionType] as T[];
    if (!hooks || hooks.length === 0) {
        return [];
    }

    return filter ? hooks.filter(filter) : hooks;
};

/**
 * Orders action hooks for the pipeline: quest-gated hooks before the rest, then by descending priority, keeping
 * the registration order among equals. A pipe that stops at the first matching hook therefore runs a quest's
 * version of an action ahead of the general one, and a higher priority ahead of a lower.
 * @param actionHooks The list of hooks to sort.
 */
export function sortActionHooks<T = any>(actionHooks: ActionHook<T>[]): ActionHook<T>[] {
    return [...actionHooks].sort((a, b) => {
        const questGated = Number(b.questRequirement !== undefined) - Number(a.questRequirement !== undefined);
        if (questGated !== 0) {
            return questGated;
        }
        return (b.priority ?? 0) - (a.priority ?? 0);
    });
}
