import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';

/**
 * Items a keeper NPC holds for a player: what they lost dying in an arena, kept until they talk to the keeper.
 * Saved with the player, keyed by the keeper's NPC config key; a second death adds to what is held.
 */
const HELD = 'heldItems';

type Held = Record<string, Item[]>;

const heldOf = (player: Player): Held => {
    player.savedMetadata[HELD] ??= {};
    return player.savedMetadata[HELD] as Held;
};

export const holdItems = (player: Player, keeper: string, items: Item[]): void => {
    const held = heldOf(player);
    held[keeper] = [...(held[keeper] ?? []), ...items.map(item => ({ ...item }))];
};

export const itemsHeldBy = (player: Player, keeper: string): Item[] => [...(heldOf(player)[keeper] ?? [])];

/** Takes all a keeper holds away from it, for whoever asks to do with as they must. */
export const releaseItems = (player: Player, keeper: string): Item[] => {
    const items = itemsHeldBy(player, keeper);
    delete heldOf(player)[keeper];
    return items;
};

/** Every keeper that holds something of this player's. */
export const keepersOf = (player: Player): string[] => Object.keys(heldOf(player)).filter(keeper => heldOf(player)[keeper].length);

/**
 * Hands back what a keeper holds, as much as the pack takes; the rest stays held. Returns what was handed back.
 */
export const reclaimItems = (player: Player, keeper: string): Item[] => {
    const held = heldOf(player);
    const returned: Item[] = [];
    const left: Item[] = [];
    for (const item of held[keeper] ?? []) {
        if (player.giveItem({ ...item })) {
            returned.push(item);
        } else {
            left.push(item);
        }
    }
    if (left.length) {
        held[keeper] = left;
    } else {
        delete held[keeper];
    }
    return returned;
};
