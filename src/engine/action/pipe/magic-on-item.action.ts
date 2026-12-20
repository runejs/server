import type { ActionPipe, RunnableHooks } from '@engine/action/action-pipeline';
import type { ActionHook } from '@engine/action/hook/action-hook';
import { getActionHooks } from '@engine/action/hook/action-hook';
import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';

/**
 * A spell cast on an item the player holds (alchemy, enchanting, superheating): the spell's button and the item.
 */
export interface MagicOnItemActionHook extends ActionHook<MagicOnItemAction, magicOnItemActionHandler> {
    /** The spellbook widgets whose buttons it answers; any when unset. */
    widgetIds?: number[];
    /** The spell buttons (children of the spellbook) it answers. */
    buttonIds: number[];
}

export type magicOnItemActionHandler = (action: MagicOnItemAction) => void | Promise<void>;

export interface MagicOnItemAction {
    player: Player;
    /** The item the spell was cast on. */
    item: Item;
    /** Its inventory slot. */
    itemSlot: number;
    /** The spellbook widget and the spell's button on it. */
    widgetId: number;
    buttonId: number;
}

const magicOnItemActionPipe = (
    player: Player,
    item: Item,
    itemSlot: number,
    widgetId: number,
    buttonId: number,
): RunnableHooks<MagicOnItemAction> => ({
    hooks: getActionHooks<MagicOnItemActionHook>('magic_on_item').filter(
        hook => hook.buttonIds.includes(buttonId) && (!hook.widgetIds || hook.widgetIds.includes(widgetId)),
    ),
    action: { player, item, itemSlot, widgetId, buttonId },
});

export default ['magic_on_item', magicOnItemActionPipe] as ActionPipe;
