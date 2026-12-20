import type { ActionPipe, RunnableHooks } from '@engine/action/action-pipeline';
import type { ActionHook } from '@engine/action/hook/action-hook';
import { getActionHooks } from '@engine/action/hook/action-hook';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * A spell cast on a piece of scenery (charging an orb at an obelisk): the spell's button and the object.
 */
export interface MagicOnObjectActionHook extends ActionHook<MagicOnObjectAction, magicOnObjectActionHandler> {
    widgetIds?: number[];
    buttonIds: number[];
}

export type magicOnObjectActionHandler = (action: MagicOnObjectAction) => void | Promise<void>;

export interface MagicOnObjectAction {
    player: Player;
    object: LandscapeObject;
    position: Position;
    widgetId: number;
    buttonId: number;
}

const magicOnObjectActionPipe = (
    player: Player,
    object: LandscapeObject,
    position: Position,
    widgetId: number,
    buttonId: number,
): RunnableHooks<MagicOnObjectAction> => ({
    hooks: getActionHooks<MagicOnObjectActionHook>('magic_on_object').filter(
        hook => hook.buttonIds.includes(buttonId) && (!hook.widgetIds || hook.widgetIds.includes(widgetId)),
    ),
    action: { player, object, position, widgetId, buttonId },
});

export default ['magic_on_object', magicOnObjectActionPipe] as ActionPipe;
