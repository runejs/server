import { getEquipmentSlot } from '@engine/config/item-config';
import type { Player } from '@engine/world/actor/player/player';
import { type Item, fromNote } from '@engine/world/items/item';
import type { ItemContainer } from '@engine/world/items/item-container';
import { staysWithPlayer } from '@plugins/items/item-rules';

/** Into the bank with an item as it is, a note as what it stands for: false where it may not go, or finds no room. */
const goesToBank = (player: Player, item: Item): boolean => {
    if (staysWithPlayer(player, item.itemId)) {
        return false;
    }
    const unnoted = fromNote(item.itemId);
    const kept = unnoted > -1 ? { ...item, itemId: unnoted } : item;
    return player.bank.canFit(kept, true) && player.bank.addStacking(kept) !== null;
};

const emptied = (
    player: Player,
    container: ItemContainer,
    onTaken: (item: Item, slot: number) => void,
): { banked: number; left: number } => {
    let banked = 0;
    let left = 0;
    [...container.items].forEach((item, slot) => {
        if (!item) {
            return;
        }
        if (goesToBank(player, item)) {
            container.set(slot, null);
            onTaken(item, slot);
            banked++;
        } else {
            left++;
        }
    });
    return { banked, left };
};

/** All that a player carries and wears, to their bank at once: Peer the Seer's spell. How many stacks went, and how many could not. */
export const banksAllTheyCarry = (player: Player): { banked: number; left: number } => {
    const pack = emptied(player, player.inventory, () => undefined);
    const worn = emptied(
        player,
        player.equipment,
        ({ itemId }, slot) => void player.equipmentEvent(itemId, 'unequip', getEquipmentSlot(slot)),
    );
    player.equipmentChanged();
    return { banked: pack.banked + worn.banked, left: pack.left + worn.left };
};
