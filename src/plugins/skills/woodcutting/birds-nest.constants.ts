import { randomBetween } from '@engine/util/rng';

/**
 * What a bird's nest holds, kept apart from the plugin so tests and the harness can read the tables without
 * loading the game's item definitions.
 *
 * Which nest fell out of the tree already decided what it holds (see `rollBirdsNestType`): an egg of one colour,
 * seeds, or a ring. Seed and ring nests roll their contents here, through the seeded source so a scene replays.
 * Weights are calibrated to the late-2006 tables' shape (mostly acorns and gold rings, the good ones rare), not
 * sourced exactly. Every item is a data/config tag.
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
    { item: 'rs:acorn', weight: 40 },
    { item: 'rs:apple_tree_seed', weight: 14 },
    { item: 'rs:banana_tree_seed', weight: 12 },
    { item: 'rs:orange_tree_seed', weight: 10 },
    { item: 'rs:willow_seed', weight: 8 },
    { item: 'rs:curry_tree_seed', weight: 5 },
    { item: 'rs:pineapple_seed', weight: 4 },
    { item: 'rs:maple_seed', weight: 3 },
    { item: 'rs:papaya_tree_seed', weight: 2 },
    { item: 'rs:yew_seed', weight: 1 },
    { item: 'rs:palm_tree_seed', weight: 1 },
    { item: 'rs:magic_seed', weight: 1 },
];

export const RING_NEST_CONTENTS: readonly Weighted[] = [
    { item: 'rs:gold_ring', weight: 40 },
    { item: 'rs:sapphire_ring', weight: 30 },
    { item: 'rs:emerald_ring', weight: 17 },
    { item: 'rs:ruby_ring', weight: 10 },
    { item: 'rs:diamond_ring', weight: 3 },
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
