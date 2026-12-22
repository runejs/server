import type { ActionPipe, RunnableHooks } from '@engine/action/action-pipeline';
import type { ActionHook } from '@engine/action/hook/action-hook';
import { getActionHooks } from '@engine/action/hook/action-hook';
import { findObject } from '@engine/config/config-handler';
import { settled } from '@engine/world/actor/interaction';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import { objectSize } from './object-interaction.action';

/**
 * A spell cast on a piece of scenery (charging an orb at an obelisk): the spell's button and the object.
 */
export interface MagicOnObjectActionHook extends ActionHook<MagicOnObjectAction, magicOnObjectActionHandler> {
    widgetIds?: number[];
    buttonIds: number[];
    // Whether the player walks to where the object is used from before the spell is cast.
    walkTo?: boolean;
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
): RunnableHooks<MagicOnObjectAction> | null => {
    const hooks = getActionHooks<MagicOnObjectActionHook>('magic_on_object').filter(
        hook => hook.buttonIds.includes(buttonId) && (!hook.widgetIds || hook.widgetIds.includes(widgetId)),
    );
    const action = { player, object, position, widgetId, buttonId };
    if (!hooks.some(hook => hook.walkTo)) {
        return { hooks, action };
    }
    player.interact({
        target: { kind: 'object', object, position, size: objectSize(findObject(object.objectId)!) },
        run: () => settled(hooks.map(hook => hook.handler?.(action))),
    });
    return null;
};

export default ['magic_on_object', magicOnObjectActionPipe] as ActionPipe;
