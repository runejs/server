import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';

/**
 * What the tutors give, "provided they do not already have them" (Jagex's page of 21 October 2006). Having it is taken
 * as owning it: carried, worn or banked.
 */
export type Place = 'inventory' | 'equipment' | 'bank';

const PLACES: readonly Place[] = ['equipment', 'inventory', 'bank'];

/** Where the player has an item that fits, or null when they have none. */
const whereIs = (player: Player, fits: (item: Item) => boolean): Place | null =>
    PLACES.find(place => player[place].items.some(item => item && fits(item))) ?? null;

export const placeOf = (player: Player, key: string): Place | null => {
    const id = gameId(key);
    return whereIs(player, item => item.itemId === id);
};

/** Whether the player owns a tool of a kind, of any metal: 'pickaxe' or 'axe', the items' groups. */
export const ownsTool = (player: Player, group: string): boolean =>
    whereIs(player, item => findItem(item.itemId)?.groups.includes(group) ?? false) !== null;

/** Room for this many items that do not stack, or start a stack. */
export const hasRoom = (player: Player, slots = 1): boolean => player.inventory.getOpenSlotCount() >= slots;

export const give = (player: Player, key: string, amount = 1): void => {
    player.giveItem({ itemId: gameId(key), amount });
};

const HALF_AN_HOUR = 30 * 60 * 1000;

/**
 * The half hour the magic and the ranged combat tutor share: "While you cannot collect runes from Mikasi and the Ranged
 * equipment from Nemarti at the same time, you can wait half an hour before going to Nemarti." It is kept with the player.
 */
export const mustWaitToClaim = (player: Player, now = Date.now()): boolean =>
    now - (player.savedMetadata.combatTutorClaim ?? Number.NEGATIVE_INFINITY) < HALF_AN_HOUR;

export const claimed = (player: Player, now = Date.now()): void => {
    player.savedMetadata.combatTutorClaim = now;
};
