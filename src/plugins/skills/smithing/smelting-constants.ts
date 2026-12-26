import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Bar, Smeltable } from '@plugins/skills/smithing/smelting-types';

/*
 * Levels, ores and experience from the OSRS wiki's Smithing table (rev. 14 Mar 2023) and Lost City 377's
 * smelting.struct, which agree; the messages are Lost City's, and the OSRS captures (cap75, cap572, cap1104) say the
 * same where they have them.
 *
 * UNVERIFIED (MF-74): `outOfOre`, said when a batch outlasts the ore, is on film for silver (video WJ2gW6dx_vo, 10 April 2007,
 * at 1:24), gold (a6NobmSGBYw, 16 September 2007) and mithril (August 2007), after our time, and Lost City has no such line. The
 * other bars say nothing, as no film shows them. A video of 2006 would settle it.
 */

const BRONZE: Bar = {
    barId: gameId('rs:bronze_bar'),
    requiredLevel: 1,
    experience: 6.2,
    ingredients: [
        { itemId: gameId('rs:copper_ore'), amount: 1 },
        { itemId: gameId('rs:tin_ore'), amount: 1 },
    ],
    levelFailure: 'You need a Smithing level of 1 to smelt a bronze bar.',
    processFailure: 'You need at least 1 Copper ore and 1 Tin ore to smelt a bronze bar.',
    processMessage: 'You smelt the copper and tin together in the furnace.',
    productMessage: 'You retrieve a bar of bronze.',
};

/**
 * Blurite was released on 31 Jul 2006 with The Knight's Sword's rework. Level 8 and 8 experience: Tip.It's guide and
 * calculator and Salmoneus's, all of late 2006 (OSRS's 13 is later). Its lines await a source, so none is said.
 *
 * UNVERIFIED (MU-8): that the bar is of no use yet. Jagex's manual (article 2740) has bolts smithed of it at 8 and crossbow limbs at 13, once
 * the quest is done; where they stand on the anvil's screen no source shows. A film of 2006-07 of somebody smithing blurite would settle it.
 */
const BLURITE: Bar = {
    barId: gameId('rs:blurite_bar'),
    quest: 'rs:the_knights_sword',
    requiredLevel: 8,
    experience: 8,
    ingredients: [{ itemId: gameId('rs:blurite_ore'), amount: 1 }],
};

export const IRON: Bar = {
    barId: gameId('rs:iron_bar'),
    requiredLevel: 15,
    experience: 12.5,
    ingredients: [{ itemId: gameId('rs:iron_ore'), amount: 1 }],
    levelFailure: 'You need a Smithing level of 15 to smelt an iron bar.',
    processMessage: 'You smelt the iron in the furnace.',
    productMessage: 'You retrieve a bar of iron.',
};

const SILVER: Bar = {
    barId: gameId('rs:silver_bar'),
    requiredLevel: 20,
    experience: 13.7,
    ingredients: [{ itemId: gameId('rs:silver_ore'), amount: 1 }],
    levelFailure: 'You need a Smithing level of 20 to smelt a silver bar.',
    processMessage: 'You place a lump of silver in the furnace.',
    productMessage: 'You retrieve a bar of silver from the furnace.',
    outOfOre: 'You have run out of silver ore to smelt.',
};

export const STEEL: Bar = {
    barId: gameId('rs:steel_bar'),
    requiredLevel: 30,
    experience: 17.5,
    ingredients: [
        { itemId: gameId('rs:iron_ore'), amount: 1 },
        { itemId: gameId('rs:coal'), amount: 2 },
    ],
    levelFailure: 'You need a Smithing level of 30 to smelt a steel bar.',
    processFailure: 'You need at least 1 Iron ore and 2 Coal to smelt a steel bar.',
    processMessage: 'You place the iron and two heaps of coal into the furnace.',
    productMessage: 'You retrieve a bar of steel.',
};

export const GOLD: Bar = {
    barId: gameId('rs:gold_bar'),
    requiredLevel: 40,
    experience: 22.5,
    ingredients: [{ itemId: gameId('rs:gold_ore'), amount: 1 }],
    levelFailure: 'You need a Smithing level of 40 to smelt a gold bar.',
    processMessage: 'You place a lump of gold in the furnace.',
    productMessage: 'You retrieve a bar of gold from the furnace.',
    outOfOre: 'You have run out of gold ore to smelt.',
};

/** The Family Crest's gold. No link on screen 311: only its ore used on a furnace smelts it (Lost City 377). */
const PERFECT_GOLD: Bar = {
    ...GOLD,
    barId: gameId('rs:perfect_gold_bar'),
    ingredients: [{ itemId: gameId('rs:perfect_gold_ore'), amount: 1 }],
};

const MITHRIL: Bar = {
    barId: gameId('rs:mithril_bar'),
    requiredLevel: 50,
    experience: 30,
    ingredients: [
        { itemId: gameId('rs:mithril_ore'), amount: 1 },
        { itemId: gameId('rs:coal'), amount: 4 },
    ],
    levelFailure: 'You need a Smithing level of 50 to smelt a mithril bar.',
    processFailure: 'You need at least 1 Mithril ore and 4 Coal to smelt a mithril bar.',
    processMessage: 'You place the mithril and four heaps of coal into the furnace.',
    productMessage: 'You retrieve a bar of mithril.',
    outOfOre: 'You have run out of mithril ore to smelt.',
};

const ADAMANTITE: Bar = {
    barId: gameId('rs:adamantite_bar'),
    requiredLevel: 70,
    experience: 37.5,
    ingredients: [
        { itemId: gameId('rs:adamantite_ore'), amount: 1 },
        { itemId: gameId('rs:coal'), amount: 6 },
    ],
    levelFailure: 'You need a Smithing level of 70 to smelt an adamantite bar.',
    processFailure: 'You need at least 1 Adamantite ore and 6 Coal to smelt an adamantite bar.',
    processMessage: 'You place the adamantite and six heaps of coal into the furnace.',
    productMessage: 'You retrieve a bar of adamantite.',
};

const RUNITE: Bar = {
    barId: gameId('rs:runite_bar'),
    requiredLevel: 85,
    experience: 50,
    ingredients: [
        { itemId: gameId('rs:runite_ore'), amount: 1 },
        { itemId: gameId('rs:coal'), amount: 8 },
    ],
    levelFailure: 'You need a Smithing level of 85 to smelt a runite bar.',
    processFailure: 'You need at least 1 Runite ore and 8 Coal to smelt a runite bar.',
    processMessage: 'You place the runite and eight heaps of coal into the furnace.',
    productMessage: 'You retrieve a bar of runite.',
};

/** The bar an ore used on a furnace makes, but for iron that has coal to go with it (Lost City 377's `smeltsto`). */
export const oreBars: Map<number, Bar> = new Map(
    [BRONZE, BLURITE, IRON, SILVER, GOLD, PERFECT_GOLD, MITHRIL, ADAMANTITE, RUNITE]
        .flatMap((bar): [number, Bar][] => bar.ingredients.map(({ itemId }) => [itemId, bar]))
        .filter(([itemId]) => itemId !== gameId('rs:coal'))
        .concat([[gameId('rs:coal'), STEEL]]),
);

/**
 * Screen 311's nine bars in its own order, each with its model child and its title, the last of its four links.
 */
export const smeltingBars: Bar[] = [BRONZE, BLURITE, IRON, SILVER, STEEL, GOLD, MITHRIL, ADAMANTITE, RUNITE];

export const widgetItems = smeltingBars.map((bar, index) => ({
    slot: widgets.furnace.slots[`slot${index}` as keyof typeof widgets.furnace.slots],
    bar,
}));

/**
 * Screen 311's links, four to a bar from child 13: "Smelt X", "Smelt 10", "Smelt 5", "Smelt 1" (the cache's
 * own option texts).
 */
export const widgetButtonIds: Map<number, Smeltable> = new Map<number, Smeltable>(
    smeltingBars.flatMap((bar, index): [number, Smeltable][] => {
        const first = 13 + index * 4;
        return [
            [first, { takesInput: true, count: 0, bar }],
            [first + 1, { takesInput: false, count: 10, bar }],
            [first + 2, { takesInput: false, count: 5, bar }],
            [first + 3, { takesInput: false, count: 1, bar }],
        ];
    }),
);
