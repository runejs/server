import { randomBetween } from '@engine/util/rng';

/**
 * What a bird's nest holds, kept apart from the plugin so tests and the harness can read the tables without
 * loading the game's item definitions.
 *
 * Which nest fell out of the tree already decided what it holds (see `rollBirdsNestType`): an egg of one colour,
 * seeds, or a ring. Seed and ring nests roll their contents here, through the seeded source so a scene replays.
 * The rings are the OSRS wiki's Bird nest (ring), out of 100. The seeds are the wiki's Bird nest (seeds, 2005-2019),
 * out of 1000, less the teak and mahogany seeds of 2017, whose 8 go to the acorn as in Lost City 377. Every item is a
 * data/config tag.
 */

export interface Weighted {
    item: string;
    weight: number;
}

export const EMPTY_NEST = 'rs:birds_nest_empty';

export const SEARCHABLE_NESTS = [
    'rs:birds_nest_red_egg',
    'rs:birds_nest_green_egg',
    'rs:birds_nest_blue_egg',
    'rs:birds_nest_seeds',
    'rs:birds_nest_ring',
] as const;

const EGG_IN_NEST: Record<string, string> = {
    'rs:birds_nest_red_egg': 'rs:birds_egg_red',
    'rs:birds_nest_green_egg': 'rs:birds_egg_green',
    'rs:birds_nest_blue_egg': 'rs:birds_egg_blue',
};

export const SEED_NEST_CONTENTS: readonly Weighted[] = [
    { item: 'rs:acorn', weight: 222 },
    { item: 'rs:apple_tree_seed', weight: 170 },
    { item: 'rs:willow_seed', weight: 135 },
    { item: 'rs:banana_tree_seed', weight: 108 },
    { item: 'rs:orange_tree_seed', weight: 85 },
    { item: 'rs:curry_tree_seed', weight: 68 },
    { item: 'rs:maple_seed', weight: 54 },
    { item: 'rs:pineapple_seed', weight: 42 },
    { item: 'rs:papaya_tree_seed', weight: 34 },
    { item: 'rs:yew_seed', weight: 27 },
    { item: 'rs:palm_tree_seed', weight: 22 },
    { item: 'rs:calquat_tree_seed', weight: 17 },
    { item: 'rs:spirit_seed', weight: 11 },
    { item: 'rs:magic_seed', weight: 5 },
];

/**
 * What the player is told they took, for a seed: OSRS's words, recorded for the acorn and the willow, apple, maple, curry,
 * banana, pineapple, orange, yew, papaya and spirit seeds. An egg or a ring is taken in silence (Lost City 377).
 */
export const SEED_TAKEN: Record<string, string> = {
    'rs:acorn': 'an acorn',
    'rs:apple_tree_seed': 'an apple tree seed',
    'rs:willow_seed': 'a willow tree seed',
    'rs:banana_tree_seed': 'a banana tree seed',
    'rs:orange_tree_seed': 'an orange tree seed',
    'rs:curry_tree_seed': 'a curry tree seed',
    'rs:maple_seed': 'a maple tree seed',
    'rs:pineapple_seed': 'a pineapple plant seed',
    'rs:papaya_tree_seed': 'a papaya tree seed',
    'rs:yew_seed': 'a yew tree seed',
    'rs:spirit_seed': 'a Spirit Tree seed',
    // UNVERIFIED (MF-25): these three are not recorded. Lost City 377 has the palm and magic ones; the calquat's is the pattern
    'rs:palm_tree_seed': 'a palm tree seed',
    'rs:magic_seed': 'a Magic Tree seed',
    'rs:calquat_tree_seed': 'a calquat tree seed',
};

export const RING_NEST_CONTENTS: readonly Weighted[] = [
    { item: 'rs:sapphire_ring', weight: 40 },
    { item: 'rs:gold_ring', weight: 35 },
    { item: 'rs:emerald_ring', weight: 15 },
    { item: 'rs:ruby_ring', weight: 9 },
    { item: 'rs:diamond_ring', weight: 1 },
];

export const pickWeighted = (table: readonly Weighted[]): string => {
    const total = table.reduce((sum, entry) => sum + entry.weight, 0);
    let roll = randomBetween(1, total);
    for (const entry of table) {
        roll -= entry.weight;
        if (roll <= 0) {
            return entry.item;
        }
    }
    return table[table.length - 1].item;
};

/**
 * What a searched nest yields, by the nest's own config id; null for a nest that holds nothing.
 */
export const nestContents = (nestConfigId: string): string | null => {
    if (nestConfigId in EGG_IN_NEST) {
        return EGG_IN_NEST[nestConfigId];
    }
    if (nestConfigId === 'rs:birds_nest_seeds') {
        return pickWeighted(SEED_NEST_CONTENTS);
    }
    if (nestConfigId === 'rs:birds_nest_ring') {
        return pickWeighted(RING_NEST_CONTENTS);
    }
    return null;
};
