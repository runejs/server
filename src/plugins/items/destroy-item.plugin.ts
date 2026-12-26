import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { widgetInteractionActionHandler } from '@engine/action/pipe/widget-interaction.action';
import { findItem, widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { wrapText } from '@engine/util/strings';
import type { Player } from '@engine/world/actor/player/player';
import { getItemFromContainer } from '@engine/world/items/item-container';
import * as data from '../../../data/config/destroy-lines.json';
import { itemDestroyed } from './item-rules';

/**
 * Destroy, which quest items and the like have in place of Drop: the 435 cache's box asks, says how to get the item back, and
 * on Yes the item is gone. As recorded in OSRS (cap1034, cap3252), the box closes and destroy_object plays in the same tick.
 */
export const DESTROY_BOX = 94;
const Child = { ITEM: 0, YES: 4, NO: 5, LINES: [11, 12], NAME: 13 };
/** The width of the box's lines, less a little so that none touches its edge. */
const LINE_WIDTH = 470;
const DESTROY_SOUND = 'rs:sound/destroy_object';

const lines = data.lines as Record<string, string>;

/** What the box says about getting the item back: its own config's line, else the OSRS wiki's; nothing when neither has one. */
export const replacementLines = (itemId: number): string[] => {
    const item = findItem(itemId);
    const line = typeof item?.destroy === 'string' ? item.destroy : lines[item?.key ?? ''];
    return line ? wrapText(line, LINE_WIDTH) : [];
};

/** The item each player's open box is about. */
const asked = new WeakMap<Player, { itemId: number; slot: number }>();

const askToDestroy: itemInteractionActionHandler = ({ player, itemId, itemSlot }) => {
    const item = getItemFromContainer(itemId, itemSlot, player.inventory);
    if (!item) {
        return;
    }
    player.interfaceState.openWidget(DESTROY_BOX, { slot: 'chatbox' });
    const { outgoingPackets } = player;
    outgoingPackets.sendUpdateSingleWidgetItem({ widgetId: DESTROY_BOX, containerId: Child.ITEM }, 0, item);
    outgoingPackets.updateWidgetString(DESTROY_BOX, Child.NAME, findItem(itemId)?.name ?? '');
    const said = replacementLines(itemId);
    Child.LINES.forEach((child, line) => outgoingPackets.updateWidgetString(DESTROY_BOX, child, said[line] ?? ''));
    asked.set(player, { itemId, slot: itemSlot });
};

const answer: widgetInteractionActionHandler = ({ player, childId }) => {
    const about = asked.get(player);
    asked.delete(player);
    if (!player.interfaceState.widgetOpen('chatbox', DESTROY_BOX)) {
        return;
    }
    // Off the client's screen too, which closeWidget alone does not see to
    player.interfaceState.closeAllSlots();
    // Only the item asked about, still where it was
    if (childId !== Child.YES || !about || !getItemFromContainer(about.itemId, about.slot, player.inventory)) {
        return;
    }
    player.inventory.remove(about.slot);
    player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, about.slot, null);
    player.playSound(DESTROY_SOUND);
    itemDestroyed(player, about.itemId);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:destroy_item',
    hooks: [
        { type: 'item_interaction', widgets: widgets.inventory, options: 'destroy', handler: askToDestroy },
        { type: 'widget_interaction', widgetIds: DESTROY_BOX, childIds: [Child.YES, Child.NO], handler: answer },
    ],
};

export default plugin;
