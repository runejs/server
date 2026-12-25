import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { ItemOnItemActionHook, itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import { gameId } from '@engine/config/item-keys';
import { BLUE_GOBLIN_MAIL, GOBLIN_MAIL, ORANGE_GOBLIN_MAIL } from './stages';

/**
 * Dyeing goblin mail, 2004scape's goblin_mail.rs2: orange or blue dye on goblin mail. Mixing the dyes themselves is
 * crafting's (plugins/skills/crafting/dyes.plugin.ts).
 */

export const RED_DYE = 'rs:red_dye';
export const YELLOW_DYE = 'rs:yellow_dye';
export const BLUE_DYE = 'rs:blue_dye';
export const ORANGE_DYE = 'rs:orange_dye';

/** The dyed mail lies where the plain one lay, whichever of the two was used on the other: wsmyzUKOY14 (2013), 2:48 and 2:51. */
const dyeMail =
    (product: string, colour: string): itemOnItemActionHandler =>
    ({ player, usedItem, usedSlot, usedWithSlot }) => {
        const [mail, dye] = usedItem.itemId === gameId(GOBLIN_MAIL) ? [usedSlot, usedWithSlot] : [usedWithSlot, usedSlot];
        player.removeItem(dye);
        player.inventory.set(mail, { itemId: gameId(product), amount: 1 });
        // A video of 25 May 2007 (FVdWI8uTVH8, 2:33), 2004scape and Lost City 377; OSRS says "goblin mail"
        player.sendMessage(`You dye the goblin armour ${colour}.`);
    };

const pair = (item1: string, item2: string, handler: itemOnItemActionHandler): ItemOnItemActionHook => ({
    type: 'item_on_item',
    items: [{ item1, item2 }],
    handler,
});

export const dyeHooks = (): ItemOnItemActionHook[] => [
    pair(ORANGE_DYE, GOBLIN_MAIL, dyeMail(ORANGE_GOBLIN_MAIL, 'orange')),
    pair(BLUE_DYE, GOBLIN_MAIL, dyeMail(BLUE_GOBLIN_MAIL, 'blue')),
];

/**
 * Goblin mail is the inventory's "Wear" in the 435 cache, but made for goblins (2009scape's message, its "to small"
 * the OSRS "too small").
 */
export const wearGoblinMail: itemInteractionActionHandler = ({ player }) => {
    player.sendMessage('That armour is too small for a human.');
};
