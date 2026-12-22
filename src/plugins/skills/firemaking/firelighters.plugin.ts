import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { takeItems } from '@plugins/travel/fare';
import { COLOURS } from './data';

/** A gnomish firelighter on ordinary logs colours them (OSRS wiki, Gnomish firelighters). */
const LOGS = 'rs:logs';

const coat: itemOnItemActionHandler = ({ player, usedItem, usedWithItem }) => {
    const used = [usedItem.itemId, usedWithItem.itemId];
    const colouring = COLOURS.find(({ firelighter }) => used.includes(gameId(firelighter)));
    if (!colouring) {
        return;
    }
    takeItems(player, gameId(colouring.firelighter), 1);
    // Into the logs' own slot, so there is always room
    const slot = player.inventory.findIndex(gameId(LOGS));
    player.inventory.set(slot, { itemId: gameId(colouring.logs), amount: 1 });
    player.sendMessage(`You coat the logs with the ${colouring.colour} chemicals.`);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:firelighters',
    hooks: [
        {
            type: 'item_on_item',
            items: COLOURS.map(({ firelighter }) => ({ item1: gameId(firelighter), item2: gameId(LOGS) })),
            handler: coat,
        },
    ],
};

export default plugin;
