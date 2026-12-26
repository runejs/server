import { type ActionHook, PASS, tellInTurn } from '@engine/action/hook/action-hook';
import type { Actor } from '@engine/world/actor/actor';
import { logger } from '@runejs/common';

/**
 * Content action type definitions.
 */
export type ActionType =
    | 'button'
    | 'widget_interaction'
    | 'npc_init'
    | 'npc_interaction'
    | 'object_interaction'
    | 'item_interaction'
    | 'item_on_object'
    | 'item_on_npc'
    | 'item_on_player'
    | 'item_on_item'
    | 'item_on_world_item'
    | 'item_swap'
    | 'move_item'
    | 'spawned_item_interaction'
    | 'magic_on_item'
    | 'magic_on_world_item'
    | 'magic_on_object'
    | 'magic_on_player'
    | 'magic_on_npc'
    | 'player_init'
    | 'player_command'
    | 'player_interaction'
    | 'region_change'
    | 'area_enter'
    | 'area_leave'
    | 'equipment_change'
    | 'combat_modifier'
    | 'combat_hit'
    | 'npc_defeat'
    | 'npc_attack'
    | 'player_defeat'
    | 'player_death_rules'
    | 'npc_death'
    | 'npc_dying'
    | 'player_death'
    | 'skill_turn';

/**
 * The definition for the actual action pipe handler function. A pipe either hands back the hooks for the
 * pipeline to run, one at a time until a hook without `multi`, or runs every matching hook itself and returns
 * nothing, as the init, death and combat pipes do.
 */
export type ActionPipeHandler = (...args: any[]) => RunnableHooks | void | Promise<RunnableHooks | void>;

/**
 * Basic definition of a game engine action file (.action.ts exports).
 */
export type ActionPipe = [ActionType, ActionPipeHandler];

/**
 * A list of filtered hooks for an actor to run.
 */
export interface RunnableHooks<T = any> {
    // The action in progress
    action: T;
    // Matching action hooks
    hooks?: ActionHook[];
}

/**
 * Sees an action as it is dispatched, before any hook runs, with the arguments its pipe receives. Observers only
 * look: they cannot claim, change or stop the action, and one that throws is logged and skipped.
 */
export type ActionObserver = (action: string, args: readonly unknown[]) => void;

/**
 * A specific actor's action pipeline handler.
 * Records action pipes and distributes content actions from the game engine down to execute plugin hooks.
 */
export class ActionPipeline {
    private static pipes = new Map<string, ActionPipeHandler>();
    private static observers: ActionObserver[] = [];

    /** Adds an observer of every dispatched action; returns the function that removes it. */
    public static observe(observer: ActionObserver): () => void {
        ActionPipeline.observers.push(observer);
        return () => {
            ActionPipeline.observers = ActionPipeline.observers.filter(candidate => candidate !== observer);
        };
    }

    public constructor(public readonly actor: Actor) {}

    public static getPipe(action: ActionType): ActionPipeHandler | null {
        return ActionPipeline.pipes.get(action) || null;
    }

    public static register(action: ActionType, actionPipeHandlerFn: ActionPipeHandler): void {
        ActionPipeline.pipes.set(action.toString(), actionPipeHandlerFn);
    }

    public async call(action: ActionType, ...args: any[]): Promise<void> {
        for (const observer of ActionPipeline.observers) {
            try {
                observer(action.toString(), args);
            } catch (error) {
                logger.error(`An observer of ${action.toString()} failed`);
                logger.error(error);
            }
        }

        const actionHandler = ActionPipeline.pipes.get(action.toString());
        if (actionHandler) {
            try {
                await this.runActionHandler(actionHandler, args);
            } catch (error) {
                if (error) {
                    logger.error(`Error handling action ${action.toString()}`);
                    logger.error(error);
                }
            }
        }
    }

    private async runActionHandler(actionHandler: ActionPipeHandler, args: any[]): Promise<void> {
        const runnableHooks = (await actionHandler(...args)) as RunnableHooks | null | undefined;

        if (!runnableHooks?.hooks || runnableHooks.hooks.length === 0) {
            return;
        }

        for (const hook of runnableHooks.hooks) {
            if (!hook?.handler) {
                continue;
            }

            // One of several that all hear of it: its fault is its own
            if (hook.multi && !hook.mayPass) {
                await tellInTurn([hook], runnableHooks.action);
                continue;
            }

            const answer: unknown = await hook.handler(runnableHooks.action);
            // A hook that may pass hands the action to the next matching hook by answering PASS
            if (hook.mayPass && answer === PASS) {
                continue;
            }
            if (!hook.multi) {
                // If the highest priority hook does not allow other hooks
                // to run during this same action, then return here to break
                // out of the loop and complete execution.
                return;
            }
        }
    }
}
