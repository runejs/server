import type { ActionPipe, RunnableHooks } from '@engine/action/action-pipeline';
import type { ActionHook } from '@engine/action/hook/action-hook';
import { getActionHooks } from '@engine/action/hook/action-hook';
import { settled } from '@engine/world/actor/interaction';
import type { Player } from '@engine/world/actor/player/player';
import type { WorldItem } from '@engine/world/items/world-item';

/**
 * A spell cast on an item lying on the ground (Telekinetic Grab): the spell's button and the item.
 */
export interface MagicOnWorldItemActionHook extends ActionHook<MagicOnWorldItemAction, magicOnWorldItemActionHandler> {
    widgetIds?: number[];
    buttonIds: number[];
    // From how many tiles away it is cast, with the item in sight: the player walks up to it first. At once when absent.
    approachRange?: number;
}

export type magicOnWorldItemActionHandler = (action: MagicOnWorldItemAction) => void | Promise<void>;

export interface MagicOnWorldItemAction {
    player: Player;
    worldItem: WorldItem;
    widgetId: number;
    buttonId: number;
}

const magicOnWorldItemActionPipe = (
    player: Player,
    worldItem: WorldItem,
    widgetId: number,
    buttonId: number,
): RunnableHooks<MagicOnWorldItemAction> | null => {
    const hooks = getActionHooks<MagicOnWorldItemActionHook>('magic_on_world_item').filter(
        hook => hook.buttonIds.includes(buttonId) && (!hook.widgetIds || hook.widgetIds.includes(widgetId)),
    );
    const action = { player, worldItem, widgetId, buttonId };
    const approachRange = hooks.find(hook => hook.approachRange !== undefined)?.approachRange;
    if (approachRange === undefined) {
        return { hooks, action };
    }
    player.interact({
        target: { kind: 'item', item: worldItem },
        approachRange,
        arriveDelay: false,
        run: () => settled(hooks.map(hook => hook.handler?.(action))),
    });
    return null;
};

export default ['magic_on_world_item', magicOnWorldItemActionPipe] as ActionPipe;
