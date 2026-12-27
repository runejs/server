import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';

export const VIAL = 'rs:vial';

/** Puts another item in the place of one in the pack. */
export const swapsAt = (player: Player, slot: number, itemKey: string): void => {
    const item = { itemId: gameId(itemKey), amount: 1 };
    player.inventory.set(slot, item);
    player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, slot, item);
};

/** How many doses this item of a potion holds; none if it is not of it. The potion's items go from four doses down to one. */
export const dosesIn = (potion: string[], itemId: number): number => {
    const place = potion.findIndex(key => gameId(key) === itemId);
    return place === -1 ? 0 : potion.length - place;
};
export const holding = (potion: string[], doses: number): string => (doses === 0 ? VIAL : potion[potion.length - doses]);

/** Uses so many doses up of an item in the pack; false if it is not there, or has not as many. */
export const usesUp = (player: Player, potion: string[], itemId: number, doses = 1): boolean => {
    const left = dosesIn(potion, itemId) - doses;
    const slot = player.inventory.findIndex(itemId);
    if (left < 0 || slot === -1) {
        return false;
    }
    swapsAt(player, slot, holding(potion, left));
    return true;
};
