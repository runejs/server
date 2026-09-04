import { findItem } from '@engine/config/config-handler';
import { randomBetween } from '@engine/util/num';
import { randomBetween as seededRandomBetween } from '@engine/util/rng';
import type { Item } from '@engine/world/items/item';

/**
 * Which nest falls out of a tree, once one does: seeds two times in three, a ring about a third of the time, and
 * an egg of one of three colours one time in a hundred. Rolled through the seeded source so a scene replays.
 *
 * A strung rabbit foot would shift these odds, but Hunter is not in this revision.
 */
export function rollBirdsNestType(): Item {
    const roll = seededRandomBetween(0, 99);
    let itemConfigId: string;

    if (roll === 0) {
        itemConfigId = 'rs:birds_nest_red_egg';
    } else if (roll === 1) {
        itemConfigId = 'rs:birds_nest_green_egg';
    } else if (roll === 2) {
        itemConfigId = 'rs:birds_nest_blue_egg';
    } else if (roll < 35) {
        itemConfigId = 'rs:birds_nest_ring';
    } else {
        itemConfigId = 'rs:birds_nest_seeds';
    }

    const item = findItem(itemConfigId);
    if (!item) {
        throw new Error(`Could not find item config for ${itemConfigId}`);
    }

    return { itemId: item.gameId, amount: 1 };
}

export function rollGemType(): Item {
    const roll = randomBetween(0, 3);
    let itemConfigId;

    if (roll === 0) {
        itemConfigId = 'rs:uncut_diamond';
    } else if (roll === 1) {
        itemConfigId = 'rs:uncut_ruby';
    } else if (roll === 2) {
        itemConfigId = 'rs:uncut_emerald';
    } else {
        itemConfigId = 'rs:uncut_sapphire';
    }

    const item = findItem(itemConfigId);
    if (!item) {
        throw new Error(`Could not find item config for ${itemConfigId}`);
    }

    return { itemId: item.gameId, amount: 1 };
}
