import type { ActionPipe, RunnableHooks } from '@engine/action/action-pipeline';
import { type ActionHook, getActionHooks } from '@engine/action/hook/action-hook';
import { advancedNumberHookFilter, questHookFilter } from '@engine/action/hook/hook-filters';
import { reportUnhandled } from '@engine/action/unhandled';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Defines a button action hook.
 */
export interface ButtonActionHook extends ActionHook<ButtonAction, buttonActionHandler> {
    // The ID of the UI widget that the button is on.
    widgetId?: number;
    // The IDs of the UI widgets that the buttons are on.
    widgetIds?: number[];
    // The child ID or list of child IDs of the button(s) within the UI widget.
    buttonIds?: number | number[];
    // Whether or not this item action should cancel other running or queued actions.
    cancelActions?: boolean;
}

/**
 * The button action hook handler function to be called when the hook's conditions are met.
 */
export type buttonActionHandler = (buttonAction: ButtonAction) => void | Promise<void>;

/**
 * Details about a button action being performed.
 */
export interface ButtonAction {
    // The player performing the action.
    player: Player;
    // The ID of the UI widget that the button is on.
    widgetId: number;
    // The child ID of the button within the UI widget.
    buttonId: number;
}

/**
 * The pipe that the game engine hands button actions off to.
 * @param player
 * @param widgetId
 * @param buttonId
 */
const buttonActionPipe = (player: Player, widgetId: number, buttonId: number): RunnableHooks<ButtonAction> | null => {
    let matchingHooks = getActionHooks<ButtonActionHook>('button').filter(
        plugin =>
            questHookFilter(player, plugin) &&
            ((plugin.widgetId && plugin.widgetId === widgetId) ||
                (plugin.widgetIds && advancedNumberHookFilter(plugin.widgetIds, widgetId))) &&
            (plugin.buttonIds === undefined || advancedNumberHookFilter(plugin.buttonIds, buttonId)),
    );

    const questActions = matchingHooks.filter(plugin => plugin.questRequirement !== undefined);

    if (questActions.length !== 0) {
        matchingHooks = questActions;
    }

    if (matchingHooks.length === 0) {
        reportUnhandled(player, { kind: 'button', target: `${widgetId}:${buttonId}`, name: `interface ${widgetId}` });
        return null;
    }

    return {
        hooks: matchingHooks,
        action: {
            player,
            widgetId,
            buttonId,
        },
    };
};

/**
 * Button action pipe definition.
 */
export default ['button', buttonActionPipe] as ActionPipe;
