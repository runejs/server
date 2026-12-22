import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { takeItems } from '@plugins/travel/fare';
import * as cooking from '../../../../data/config/cooking.json';

/** Arrows wrapped in oily cloth, lit one at a time with a tinderbox or at a fire (Lost City 377's light_firearrow). */
const TINDERBOX = 'rs:tinderbox';
const UNLIT = ['bronze', 'iron', 'steel', 'mithril', 'addy', 'rune'].map(metal => `rs:${metal}_fire_arrows`);

const light = (player: Player, unlit: string): void => {
    const arrows = gameId(unlit);
    const lit = gameId(`${unlit}_lit`);
    const roomFor = player.inventory.has(lit) || player.inventory.hasSpace() || player.inventory.amount(arrows) === 1;
    if (!roomFor) {
        return;
    }
    takeItems(player, arrows, 1);
    player.giveItem(lit);
    player.sendMessage('You light the cloth wrapped arrow head.');
};

const keyOf = (...items: number[]): string => UNLIT.find(key => items.includes(gameId(key)))!;

const plugin: ContentPlugin = {
    pluginId: 'rs:fire_arrows',
    hooks: [
        {
            type: 'item_on_item',
            items: UNLIT.map(key => ({ item1: gameId(TINDERBOX), item2: gameId(key) })),
            handler: ({ player, usedItem, usedWithItem }) => light(player, keyOf(usedItem.itemId, usedWithItem.itemId)),
        },
        {
            type: 'item_on_object',
            objectIds: cooking.sources.fire.map(id => `rs:object/${id}`),
            itemIds: UNLIT,
            walkTo: true,
            handler: ({ player, item }) => light(player, keyOf(item.itemId)),
        },
    ],
};

export default plugin;
