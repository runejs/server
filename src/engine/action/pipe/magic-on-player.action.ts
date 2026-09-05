import type { ActionPipe, RunnableHooks } from '@engine/action/action-pipeline';
import type { ActionHook } from '@engine/action/hook/action-hook';
import { getActionHooks } from '@engine/action/hook/action-hook';
import type { Player } from '@engine/world/actor/player/player';

/**
 * A spell from an open interface cast on another player.
 */
export interface MagicOnPlayerActionHook extends ActionHook<MagicOnPlayerAction, magicOnPlayerActionHandler> {
    // The IDs of the UI widgets that the spell buttons are on.
    widgetIds?: number[];
    // The child ID or list of child IDs of the button(s) within the UI widget.
    buttonIds?: number | number[];
}

export type magicOnPlayerActionHandler = (action: MagicOnPlayerAction) => void | Promise<void>;

export interface MagicOnPlayerAction {
    // The player casting the spell.
    player: Player;
    // The player the spell is cast on.
    otherPlayer: Player;
    // The ID of the UI widget that the spell button is on.
    widgetId: number;
    // The child ID of the spell button within the UI widget.
    buttonId: number;
}

const magicOnPlayerActionPipe = (
    player: Player,
    otherPlayer: Player,
    widgetId: number,
    buttonId: number,
): RunnableHooks<MagicOnPlayerAction> => {
    const matchingHooks = getActionHooks<MagicOnPlayerActionHook>('magic_on_player').filter(
        hook =>
            (!hook.widgetIds || hook.widgetIds.includes(widgetId)) &&
            (hook.buttonIds === undefined ||
                (Array.isArray(hook.buttonIds) ? hook.buttonIds.includes(buttonId) : hook.buttonIds === buttonId)),
    );

    return {
        hooks: matchingHooks,
        action: { player, otherPlayer, widgetId, buttonId },
    };
};

export default ['magic_on_player', magicOnPlayerActionPipe] as ActionPipe;
