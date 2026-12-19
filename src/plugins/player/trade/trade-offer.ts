import type { Item } from '@engine/world/items/item';
import { sameData } from '@engine/world/items/item';

/**
 * What a player offers in a trade, as a view of their inventory: the items never leave it until the trade completes.
 * One entry per inventory slot offered, in the order offered, with the item it held and how many of it. A logout, a
 * death or a crash mid-trade therefore leaves the inventory as it was: there is nothing to give back.
 */
export interface OfferedSlot {
    slot: number;
    itemId: number;
    amount: number;
}

export type Offer = OfferedSlot[];

/** Whether an item stacks in an inventory (a stackable item, or a note). */
export type Stacks = (itemId: number) => boolean;

/** The most of one item a stack can hold, as the client's int. */
export const MAX_STACK = 2 ** 31 - 1;

const offeredFrom = (offer: Offer, slot: number): number => offer.find(entry => entry.slot === slot)?.amount ?? 0;

/**
 * Offers `amount` more of the item in an inventory slot. A stack is offered from that slot; an item that does not
 * stack is offered one slot at a time, the clicked slot first, then the others holding it (as 2004scape moves "this
 * many of the item"). Asking for more than there is offers what there is.
 */
export const offerMore = (inventory: (Item | null)[], offer: Offer, slot: number, amount: number, stacks: Stacks): Offer => {
    const clicked = inventory[slot];
    if (!clicked || amount <= 0) {
        return offer;
    }
    const next = offer.map(entry => ({ ...entry }));
    if (stacks(clicked.itemId)) {
        const already = offeredFrom(next, slot);
        const adding = Math.min(amount, clicked.amount - already);
        if (adding <= 0) {
            return offer;
        }
        const entry = next.find(candidate => candidate.slot === slot);
        if (entry) {
            entry.amount += adding;
        } else {
            next.push({ slot, itemId: clicked.itemId, amount: adding });
        }
        return next;
    }
    const slots = [slot, ...inventory.map((_, index) => index).filter(index => index !== slot)];
    let left = amount;
    for (const candidate of slots) {
        if (left === 0) {
            break;
        }
        const item = inventory[candidate];
        if (item?.itemId === clicked.itemId && offeredFrom(next, candidate) === 0) {
            next.push({ slot: candidate, itemId: item.itemId, amount: 1 });
            left--;
        }
    }
    return next;
};

/**
 * Takes `amount` of an offered item back, by its place in the offer as the offer screen shows it. A stack gives back
 * from its entry; an item that does not stack gives back that many of its entries, the one clicked first.
 */
export const offerLess = (offer: Offer, place: number, amount: number, stacks: Stacks): Offer => {
    const clicked = offer[place];
    if (!clicked || amount <= 0) {
        return offer;
    }
    if (stacks(clicked.itemId)) {
        return offer
            .map(entry => (entry === clicked ? { ...entry, amount: entry.amount - Math.min(amount, entry.amount) } : entry))
            .filter(entry => entry.amount > 0);
    }
    const taken = new Set<OfferedSlot>([clicked]);
    for (const entry of offer) {
        if (taken.size >= amount) {
            break;
        }
        if (entry.itemId === clicked.itemId) {
            taken.add(entry);
        }
    }
    return offer.filter(entry => !taken.has(entry));
};

/** The inventory as the trade's side panel shows it: less what is offered. */
export const inventoryLessOffer = (inventory: (Item | null)[], offer: Offer): (Item | null)[] =>
    inventory.map((item, slot) => {
        const offered = offeredFrom(offer, slot);
        if (!item || offered === 0) {
            return item;
        }
        return item.amount > offered ? { ...item, amount: item.amount - offered } : null;
    });

/** The offer as the trade screens show it, one item per entry. */
export const offerItems = (inventory: (Item | null)[], offer: Offer): Item[] =>
    offer.map(entry => {
        const data = inventory[entry.slot]?.data;
        return data ? { itemId: entry.itemId, amount: entry.amount, data } : { itemId: entry.itemId, amount: entry.amount };
    });

/** Whether every offered slot still holds its item, and enough of it: an inventory changed under a trade fails. */
export const offerStillHeld = (inventory: (Item | null)[], offer: Offer): boolean =>
    offer.every(entry => {
        const item = inventory[entry.slot];
        return item?.itemId === entry.itemId && item.amount >= entry.amount;
    });

/** Adds items to a copy of an inventory as the game would, or null when they do not fit. */
const receive = (inventory: (Item | null)[], items: Item[], stacks: Stacks): (Item | null)[] | null => {
    const result = inventory.map(item => (item ? { ...item } : null));
    for (const item of items) {
        if (stacks(item.itemId)) {
            const stack = result.find(held => held?.itemId === item.itemId && sameData(held.data, item.data));
            if (stack) {
                if (MAX_STACK - stack.amount < item.amount) {
                    return null;
                }
                stack.amount += item.amount;
                continue;
            }
        }
        const free = result.indexOf(null);
        if (free === -1) {
            return null;
        }
        result[free] = { ...item };
    }
    return result;
};

export type Settlement =
    | { settled: true; first: (Item | null)[]; second: (Item | null)[] }
    | { settled: false; lacksSpace: 'first' | 'second' };

/**
 * Both inventories once a trade between two players is made: each gives what it offers and receives the other's
 * offer. Computed whole before anything changes, so a trade either happens entirely or not at all. When one side's
 * offer does not fit the other's inventory (the slots its own offer frees counted), says who lacks the space.
 */
export const settle = (
    first: (Item | null)[],
    firstOffer: Offer,
    second: (Item | null)[],
    secondOffer: Offer,
    stacks: Stacks,
): Settlement => {
    const firstGets = receive(inventoryLessOffer(first, firstOffer), offerItems(second, secondOffer), stacks);
    if (!firstGets) {
        return { settled: false, lacksSpace: 'first' };
    }
    const secondGets = receive(inventoryLessOffer(second, secondOffer), offerItems(first, firstOffer), stacks);
    if (!secondGets) {
        return { settled: false, lacksSpace: 'second' };
    }
    return { settled: true, first: firstGets, second: secondGets };
};
