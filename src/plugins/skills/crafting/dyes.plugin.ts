import type { ItemOnItemActionHook, itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';

/**
 * Mixing dyes, as 2004scape's dye_cape.rs2 has it: red and yellow make orange, yellow and blue green, red and blue
 * purple, each "You mix the two dyes and make … one." (dye_cape.struct's processmessage).
 */
const mix =
    (product: string, colour: string): itemOnItemActionHandler =>
    ({ player, usedSlot, usedWithSlot }) => {
        player.removeItem(usedSlot);
        player.removeItem(usedWithSlot);
        player.giveItem(product);
        player.sendMessage(`You mix the two dyes and make ${colour} one.`);
    };

const pair = (item1: string, item2: string, handler: itemOnItemActionHandler): ItemOnItemActionHook => ({
    type: 'item_on_item',
    items: [{ item1, item2 }],
    handler,
});

export default {
    pluginId: 'rs:dye_mixing',
    hooks: [
        pair('rs:red_dye', 'rs:yellow_dye', mix('rs:orange_dye', 'an orange')),
        pair('rs:blue_dye', 'rs:yellow_dye', mix('rs:green_dye', 'a green')),
        pair('rs:red_dye', 'rs:blue_dye', mix('rs:purple_dye', 'a purple')),
    ],
};
