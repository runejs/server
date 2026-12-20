import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { ItemOnItemActionHook, itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import type { Player } from '@engine/world/actor/player/player';
import { BLUE_GOBLIN_MAIL, GOBLIN_MAIL, ORANGE_GOBLIN_MAIL } from './stages';

/**
 * Dyeing goblin mail, 2004scape's goblin_mail.rs2: orange or blue dye on goblin mail. Mixing the dyes themselves is
 * crafting's (plugins/skills/crafting/dyes.plugin.ts).
 */

export const RED_DYE = 'rs:red_dye';
export const YELLOW_DYE = 'rs:yellow_dye';
export const BLUE_DYE = 'rs:blue_dye';
export const ORANGE_DYE = 'rs:orange_dye';

/** Takes the two items used on each other and gives the product in their place. */
const combine = (player: Player, usedSlot: number, usedWithSlot: number, product: string): void => {
    player.removeItem(usedSlot);
    player.removeItem(usedWithSlot);
    player.giveItem(product);
};

const dyeMail =
    (product: string, colour: string): itemOnItemActionHandler =>
    ({ player, usedSlot, usedWithSlot }) => {
        combine(player, usedSlot, usedWithSlot, product);
        // The OSRS transcript's word; 2004scape and Lost City 377 say "goblin armour"
        player.sendMessage(`You dye the goblin mail ${colour}.`);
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
