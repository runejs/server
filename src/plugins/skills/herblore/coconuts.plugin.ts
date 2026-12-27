import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';

/**
 * "Coconut milk is made from using a hammer on a coconut, then using the half coconut to fill an empty vial with the coconut milk" (Jagex's manual, article 1936). A
 * coconut at a time, and the shell is left (the RuneScape wiki, 9 March 2007).
 *
 * UNVERIFIED (MF-181): that it goes without a movement, a sound or a word. Nobody has recorded or filmed either step, and the cache names no movement or sound for
 * it. A film or a recording of a coconut opened and milked would settle it.
 */
const COCONUT = { whole: 'rs:coconut', half: 'rs:coconut:5976', shell: 'rs:coconut_shell' };
const MILK = 'rs:coconut_milk';

/** Makes one thing of the pack into another where it lies, if it is there still. */
const turnInto = (player: Player, from: string, to: string, slot: number): void => {
    if (player.inventory.items[slot]?.itemId === gameId(from)) {
        player.inventory.set(slot, { itemId: gameId(to), amount: 1 });
    }
};

/** The slot of whichever of the two that were put together is this. */
const slotOf = (key: string, { usedItem, usedSlot, usedWithSlot }: Parameters<itemOnItemActionHandler>[0]): number =>
    usedItem.itemId === gameId(key) ? usedSlot : usedWithSlot;

const crack: itemOnItemActionHandler = action => turnInto(action.player, COCONUT.whole, COCONUT.half, slotOf(COCONUT.whole, action));

const milk: itemOnItemActionHandler = action => {
    turnInto(action.player, 'rs:vial', MILK, slotOf('rs:vial', action));
    turnInto(action.player, COCONUT.half, COCONUT.shell, slotOf(COCONUT.half, action));
};

export default {
    pluginId: 'rs:coconuts',
    hooks: [
        { type: 'item_on_item', items: [{ item1: 'rs:hammer', item2: COCONUT.whole }], handler: crack },
        { type: 'item_on_item', items: [{ item1: 'rs:vial', item2: COCONUT.half }], handler: milk },
    ],
} satisfies ContentPlugin;
