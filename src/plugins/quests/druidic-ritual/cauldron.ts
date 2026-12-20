import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import { gameId } from '@engine/config/item-keys';
import { MEATS } from './stages';

/**
 * The Cauldron of Thunder in Taverley Dungeon (2142, which has no options in the 435 cache: meat is used on it),
 * quest_druid.rs2's [oplocu,cauldron_of_thunder]: each raw meat dipped in it comes out enchanted, at any stage of the
 * quest or none. Anything else used on it is left to the game's "Nothing interesting happens."
 */

/** The meat a raw meat's item number names, or undefined for anything else. */
export const meatDipped = (itemId: number): (typeof MEATS)[number] | undefined => MEATS.find(meat => gameId(meat.raw) === itemId);

export const dipInCauldron: itemOnObjectActionHandler = ({ player, item }) => {
    const meat = meatDipped(item.itemId);
    if (!meat || player.removeFirstItem(meat.raw) === -1) {
        return;
    }
    player.sendMessage(`You dip the ${meat.name} in the cauldron.`);
    player.giveItem(meat.enchanted);
};
