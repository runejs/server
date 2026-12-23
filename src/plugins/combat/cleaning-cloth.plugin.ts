import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import * as poisonedWeapons from '../../../data/config/poisoned-weapons.json';

/**
 * Taking the poison off a weapon again: "use some Karamjan Rum on a piece of Silk to make a Cleaning Cloth. You then need to use the
 * cloth on your weapon to clean the poison off" (Jagex's manual, article 1946, 2 November 2006). A stack is cleaned whole (the OSRS
 * wiki). On film (xDL1yNg8by8, January 2010, at 0:48 and 1:45) the rum lasts for a pack of silk, a cloth at a time and with this
 * line, the cloth is still there after a dagger was cleaned, and nothing is asked first.
 */
const RUM = 'rs:karamjan_rum';
const SILK = 'rs:silk';
const CLOTH = 'rs:cleaning_cloth';

/** The clean weapon behind each poisoned one, by id. */
const CLEAN = new Map(Object.entries(poisonedWeapons.forms).flatMap(([clean, forms]) => forms.map(form => [gameId(form), gameId(clean)])));

const soakSilk: itemOnItemActionHandler = ({ player, usedItem, usedSlot, usedWithSlot }) => {
    const slot = usedItem.itemId === gameId(SILK) ? usedSlot : usedWithSlot;
    if (player.inventory.items[slot]?.itemId !== gameId(SILK)) {
        return;
    }
    player.inventory.set(slot, { itemId: gameId(CLOTH), amount: 1 });
    player.sendMessage('You pour some of the Karamjan rum over the silk.');
};

/**
 * UNVERIFIED (MF-90): the game says a line here, which ours leaves out: the film shows only its end, "...gger.", for a dagger, and
 * its length, some 252 in the chatbox's font. And ours never wears a cloth out, where the RuneScape wiki of August 2007 has it gone
 * "after around 1000 uses". A film with the whole chatbox would settle the line.
 */
const clean: itemOnItemActionHandler = ({ player, usedItem, usedWithItem, usedSlot, usedWithSlot }) => {
    const [weapon, slot] = usedItem.itemId === gameId(CLOTH) ? [usedWithItem, usedWithSlot] : [usedItem, usedSlot];
    const cleaned = CLEAN.get(weapon.itemId);
    if (cleaned === undefined) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    const held = player.inventory.items[slot];
    if (held?.itemId !== weapon.itemId) {
        return;
    }
    const { amount } = held;
    if (findItem(cleaned)?.stackable && player.inventory.has(cleaned)) {
        // They join those already clean
        player.inventory.set(slot, null);
        player.inventory.add({ itemId: cleaned, amount });
    } else {
        player.inventory.set(slot, { itemId: cleaned, amount });
    }
};

export default {
    pluginId: 'rs:cleaning_cloth',
    hooks: [
        { type: 'item_on_item', items: [{ item1: RUM, item2: SILK }], handler: soakSilk },
        { type: 'item_on_item', items: [{ item1: CLOTH }], handler: clean },
    ],
} satisfies ContentPlugin;
