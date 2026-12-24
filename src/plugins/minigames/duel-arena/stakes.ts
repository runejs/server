import { findItem, itemIdentity, widgets } from '@engine/config/config-handler';
import { getEquipmentSlot } from '@engine/config/item-config';
import type { Player } from '@engine/world/actor/player/player';
import { savePlayerData } from '@engine/world/actor/player/player-data';
import { UNMAPPED, type UnmappedItem, fromSavedItems, toSavedItem } from '@engine/world/actor/player/saved-items';
import type { Item } from '@engine/world/items/item';
import { stacks } from '@plugins/player/trade/trade';
import { type Offer, inventoryLessOffer, offerItems, receive } from '@plugins/player/trade/trade-offer';
import { holdItems, itemsHeldBy, releaseItems } from '@plugins/world/held-items';
import { logger } from '@runejs/common';
import { mayWear } from './rules';
import { decide, settledFor, settlementOf } from './settlements';

/**
 * What two duellists have staked, from the moment they are taken into the ring. Until then it is in their inventories (a view
 * of them, as a trade's offer is). From then on it lies in its owner's own save, away from their inventory, under the duel's
 * number, and so do the arrows they shoot. Every change of hands is made in one tick, with nothing waited for in between.
 */
const STAKE = 'duel:stake';
const ARROWS = 'duel:arrows';
const SPOILS = 'duel:spoils';
/** The number of the duel a held stake is for, in the player's saved metadata. */
const DUEL = 'duel';

/** How long what does not fit lies at its owner's feet, in ticks: as long as anything dropped. */
const FLOOR_TICKS = 300;

const add = (inventory: (Item | null)[], items: Item[]): (Item | null)[] | null => receive(inventory, items, stacks);

/** What a player has on that the rules take off, by its place. */
export const forbiddenWorn = (player: Player, rules: number): number[] =>
    player.equipment.items.flatMap((item, slot) => {
        const details = item && findItem(item.itemId);
        return details && !mayWear(rules, details) ? [slot] : [];
    });

/**
 * Whether the player has room for what the duel brings into their inventory: what the rules take off them, their own stake back
 * and the other's, should they win.
 */
export const lacksRoom = (player: Player, rules: number, own: Offer, theirs: Item[]): 'items' | 'stake' | null => {
    const worn = forbiddenWorn(player, rules).map(slot => player.equipment.items[slot]!);
    const undressed = add(inventoryLessOffer(player.inventory.items, own), worn);
    if (!undressed) {
        return 'items';
    }
    return add(undressed, [...offerItems(player.inventory.items, own), ...theirs]) ? null : 'stake';
};

/** Takes a player's stake out of their inventory for the duel. */
export const layDown = (player: Player, duel: string, offer: Offer): void => {
    const items = offerItems(player.inventory.items, offer);
    player.inventory.setAll(inventoryLessOffer(player.inventory.items, offer));
    holdItems(player, STAKE, items);
    player.savedMetadata[DUEL] = duel;
};

/** Takes off what the rules forbid; the room for it is `lacksRoom`'s to know. */
export const undress = (player: Player, rules: number): void => {
    for (const slot of forbiddenWorn(player, rules)) {
        const item = player.equipment.items[slot]!;
        const fuller = add(player.inventory.items, [item]);
        if (!fuller) {
            continue;
        }
        player.equipmentEvent(item.itemId, 'unequip', getEquipmentSlot(slot));
        player.equipment.remove(slot);
        player.inventory.setAll(fuller);
    }
    player.equipmentChanged();
};

/** An arrow shot in a duel, kept for its archer. */
export const keepArrow = (player: Player, arrow: Item): void => {
    const kept = releaseItems(player, ARROWS);
    const same = kept.find(({ itemId }) => itemId === arrow.itemId);
    if (same) {
        same.amount += arrow.amount;
    }
    holdItems(player, ARROWS, same ? kept : [...kept, arrow]);
};

/** Gives a player what is held for them; what their inventory has no room for falls at their feet. */
const handOver = (player: Player, keeper: string): void => {
    for (const item of releaseItems(player, keeper)) {
        const fuller = add(player.inventory.items, [item]);
        if (fuller) {
            player.inventory.setAll(fuller);
        } else {
            player.instance.spawnWorldItem(item, player.position, { owner: player, expires: FLOOR_TICKS });
        }
    }
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
};

/** Gives a player their own back, stake and arrows. */
export const takeBackOwn = (player: Player): void => {
    delete player.savedMetadata[DUEL];
    handOver(player, STAKE);
    handOver(player, ARROWS);
};

export const spoilsOf = (player: Player): Item[] => itemsHeldBy(player, SPOILS);

export const claimSpoils = (player: Player): void => handOver(player, SPOILS);

/**
 * The winner has their own back and the loser's stake is theirs to claim; the loser's arrows are still held for them. Written down before anything moves and struck out
 * when both saves have it, so that a server that stops at any point in between leaves every item with one of them.
 */
export const settle = (duel: string, winner: Player, loser: Player): void => {
    const lost = itemsHeldBy(loser, STAKE);
    const written = decide(duel, {
        winner: winner.username,
        spoils: lost.map(item => toSavedItem(item, itemIdentity)),
        unsaved: [winner.username, loser.username],
    });
    releaseItems(loser, STAKE);
    delete loser.savedMetadata[DUEL];
    holdItems(winner, SPOILS, lost);
    takeBackOwn(winner);
    const saved = [winner, loser].filter(savePlayerData);
    if (written) {
        saved.forEach(({ username }) => settledFor(duel, username));
    }
    logger.info(`Duel ${duel}: ${winner.username} beat ${loser.username} and won ${JSON.stringify(lost)}.`);
};

/**
 * Someone comes into the world who was in a duel when their save was written. A duel that was decided is settled as it was; one
 * that was not is nobody's, and they have their own back. Spoils not claimed are given. Throws, and changes nothing, when what
 * was decided cannot be read. Returns whether there was anything.
 */
export const recover = (player: Player): boolean => {
    const duel: string | undefined = player.savedMetadata[DUEL];
    const settlement = duel === undefined ? undefined : settlementOf(duel);
    if (settlement) {
        if (settlement.winner === player.username) {
            const unmapped: UnmappedItem[] = [];
            const spoils = fromSavedItems(settlement.spoils, SPOILS, itemIdentity, unmapped).filter((item): item is Item => item !== null);
            holdItems(player, SPOILS, spoils);
            if (unmapped.length) {
                player.savedMetadata[UNMAPPED] = [...(player.savedMetadata[UNMAPPED] ?? []), ...unmapped];
            }
        } else {
            releaseItems(player, STAKE);
        }
    }
    if (duel === undefined && ![STAKE, ARROWS, SPOILS].some(keeper => itemsHeldBy(player, keeper).length)) {
        return false;
    }
    takeBackOwn(player);
    claimSpoils(player);
    if (savePlayerData(player) && settlement) {
        settledFor(duel!, player.username);
    }
    return true;
};
