import type { ActionPipe, RunnableHooks } from '@engine/action/action-pipeline';
import type { ActionHook } from '@engine/action/hook/action-hook';
import { PASS, askFirst, getActionHooks, runHooks } from '@engine/action/hook/action-hook';
import { advancedNumberHookFilter, questHookFilter } from '@engine/action/hook/hook-filters';
import { type ObjectRef, objectNumbers } from '@engine/action/hook/hook-refs';
import { NOTHING_INTERESTING, nothingInteresting } from '@engine/action/nothing-interesting';
import { type UnhandledAction, reportUnhandled } from '@engine/action/unhandled';
import { type InteractionTarget, settled } from '@engine/world/actor/interaction';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';
import type { LandscapeObject, ObjectConfig } from '@runejs/filestore';

/**
 * Defines an object action hook.
 */
export interface ObjectInteractionActionHook extends ActionHook<ObjectInteractionAction, objectInteractionActionHandler> {
    // A single game object ID or a list of object IDs that this action applies to.
    objectIds: ObjectRef | ObjectRef[];
    // A single option name or a list of option names that this action applies to.
    options: string | string[];
    // Whether or not the player needs to walk to this object before performing the action.
    walkTo: boolean;
    // Whether arriving delays the player for a tick, to line the action up with the last step. Defaults to true,
    // as 2004Scape's engine has it: scenery is used no sooner than the tick after the player's last step, walking
    // or running, doors and staircases included.
    arriveDelay?: boolean;
    // Whether the object's own script waits the arrive delay on top of that (2004Scape's p_arrivedelay): a player
    // who walked up is held a second tick. Ladders, Keep Le Faye's staircases and the locked doors do.
    scriptArriveDelay?: boolean;
    // [optional] The tile, or tiles, of the object this hook is for. A hook pinned to the object's tile replaces the
    // hooks for that object id in general, so content can give one bookcase or chest its own behaviour.
    at?: TileCoords | TileCoords[];
    // [optional] 2004Scape's ap-op with p_aprange: the action runs once the player is within this many tiles of the
    // object, rather than where it is used from (lava fished from beside it).
    approachRange?: number;
}

/**
 * A tile, as an object hook's `at` names it.
 */
export interface TileCoords {
    x: number;
    y: number;
    level: number;
}

const isAt = (hook: ObjectInteractionActionHook, position: Position): boolean =>
    (Array.isArray(hook.at) ? hook.at : [hook.at!]).some(
        tile => tile.x === position.x && tile.y === position.y && tile.level === position.level,
    );

/**
 * The object action hook handler function to be called when the hook's conditions are met.
 */
export type objectInteractionActionHandler = (objectInteractionAction: ObjectInteractionAction) => void;

/**
 * Details about an object action being performed.
 */
export interface ObjectInteractionAction {
    // The player performing the action.
    player: Player;
    // The object the action is being performed on.
    object: LandscapeObject;
    // Additional details about the object that the action is being performed on.
    objectConfig: ObjectConfig;
    // The position that the game object was at when the action was initiated.
    position: Position;
    // Whether or not this game object is an original map object or if it has been added/replaced.
    cacheOriginal: boolean;
    // The option that the player used (ie "cut" tree, or "smelt" furnace).
    option: string;
    // [optional] The arrive delay, for a script that waits it partway rather than before it begins (2004Scape's
    // p_arrivedelay where it is not the first line): holds the player a tick when they took a step on the tick
    // before, resolves at once otherwise. Hooks that wait it first say so with `scriptArriveDelay` instead.
    arriveDelay?: () => Promise<void>;
}

/**
 * 2004Scape's p_arrivedelay for a script run now: a tick's hold when the player stepped on the tick before.
 */
export const arriveDelayFor =
    (player: Player): (() => Promise<void>) =>
    async () => {
        if (player.interaction.movedSince(player.tickQueue.currentTick - 1)) {
            await player.delayManager.applyDelay(1);
        }
    };

/**
 * The footprint of an object as its config draws it, for facing its middle on arrival.
 */
export const objectSize = (objectConfig: ObjectConfig): { x: number; y: number } => ({
    x: objectConfig.rendering?.sizeX || 1,
    y: objectConfig.rendering?.sizeY || 1,
});

/**
 * The pipe that the game engine hands object actions off to.
 * @param player
 * @param landscapeObject
 * @param objectConfig
 * @param position
 * @param option
 * @param cacheOriginal
 */
const objectInteractionActionPipe = (
    player: Player,
    landscapeObject: LandscapeObject,
    objectConfig: ObjectConfig,
    position: Position,
    option: string,
    cacheOriginal: boolean,
): RunnableHooks<ObjectInteractionAction> | null => {
    if (player.metadata.blockObjectInteractions) {
        return null;
    }

    // Find all object action plugins that reference this location object
    const allHooks = getActionHooks<ObjectInteractionActionHook>('object_interaction').filter(
        plugin =>
            questHookFilter(player, plugin) &&
            advancedNumberHookFilter(objectNumbers(plugin.objectIds), landscapeObject.objectId, plugin.options, option) &&
            (plugin.at === undefined || isAt(plugin, position)),
    );
    const firstHooks = allHooks.filter(plugin => plugin.first);
    let matchingHooks = allHooks.filter(plugin => !plugin.first);
    const pinnedHere = matchingHooks.filter(plugin => plugin.at !== undefined);

    if (pinnedHere.length !== 0) {
        matchingHooks = pinnedHere;
    }
    const questActions = matchingHooks.filter(plugin => plugin.questRequirement !== undefined);

    if (questActions.length !== 0) {
        matchingHooks = questActions;
    }

    const target: InteractionTarget = { kind: 'object', object: landscapeObject, position, size: objectSize(objectConfig) };
    const tried: UnhandledAction = {
        kind: 'object',
        target: String(landscapeObject.objectId),
        name: objectConfig.name ?? `object ${landscapeObject.objectId}`,
        option,
        at: { x: position.x, y: position.y, level: position.level },
    };

    if (matchingHooks.length === 0 && firstHooks.length === 0) {
        nothingInteresting(player, target, tried);
        return null;
    }

    const walkToPlugins = matchingHooks.filter(plugin => plugin.walkTo);

    if (walkToPlugins.length > 0 || firstHooks.length > 0) {
        player.interact({
            target,
            arriveDelay: walkToPlugins.every(plugin => plugin.arriveDelay !== false),
            arriveDelayTicks: walkToPlugins.some(plugin => plugin.scriptArriveDelay) ? 2 : 1,
            approachRange: walkToPlugins.find(plugin => plugin.approachRange !== undefined)?.approachRange,
            run: () => {
                const action = {
                    player,
                    object: landscapeObject,
                    objectConfig,
                    position,
                    option,
                    cacheOriginal,
                    arriveDelay: arriveDelayFor(player),
                };
                const answer = askFirst(firstHooks, action);
                if (answer !== PASS) {
                    return settled([answer]);
                }
                if (matchingHooks.length === 0) {
                    // The tick after the last step has been waited for on the way
                    reportUnhandled(player, tried);
                    player.sendMessage(NOTHING_INTERESTING);
                    return undefined;
                }
                return settled(runHooks(walkToPlugins.length ? walkToPlugins : matchingHooks, action));
            },
        });

        return null;
    }

    return {
        hooks: matchingHooks,
        action: {
            player,
            object: landscapeObject,
            objectConfig,
            option,
            position,
            cacheOriginal,
        },
    };
};

/**
 * Object action pipe definition.
 */
export default ['object_interaction', objectInteractionActionPipe] as ActionPipe;
