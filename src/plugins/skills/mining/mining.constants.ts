import type { Rock } from './rocks';

export const MINING_SOUNDS = {
    /** Every tick of `mining_continue` (Lost City, after youtu.be/ix4_VVi9Xm4). Cadence NEEDS-SOURCE: NS-MN-2. */
    SWING: 'rs:sound/mine_quick',
    /**
     * The ore, as the rock empties: Lost City's `mine`, at the quarry's rocks too. OSRS plays another there (its
     * recordings 3162 and 3165: 3600, `mine_ore`), as it does at every rock today.
     */
    ORE: 'rs:sound/mine',
    /** A gem from the gem rock. A gem found while mining an ordinary rock is silent in Lost City. */
    GEM: 'rs:sound/found_gem',
    /** Mining an empty rock, and prospecting. */
    PROSPECT: 'rs:sound/prospect',
} as const;

export const MINING_MESSAGES = {
    /** OSRS's wording (35 times in the Grid Master recordings); Lost City has "There is no ore currently available". */
    EMPTY: 'There is currently no ore available in this rock.',
    SWING: 'You swing your pick at the rock.',
    /** A mesbox, Lost City and OSRS alike (cap822). */
    NO_PICKAXE: 'You need a pickaxe to mine this rock. You do not have a pickaxe which you have the Mining level to use.',
    /**
     * A mesbox. NEEDS-SOURCE (NS-MN-5): Lost City names the ore ("copper"); OSRS says "ore". Lost City's form stands.
     */
    inventoryFull: (rock: Rock): string => `Your inventory is too full to hold any more ${rock.oreName}.`,
    /** A mesbox. NEEDS-SOURCE (NS-MN-5): OSRS's capital "Mining" over Lost City's "mining". */
    level: (rock: Rock): string => `You need a Mining level of ${rock.level} to mine this rock.`,
    ore: (rock: Rock): string => `You manage to ${rock.quarried ? 'quarry' : 'mine'} some ${rock.oreName}.`,
} as const;

/** Prospecting's lines (Lost City's `prospect.rs2`). */
export const PROSPECT_MESSAGES = {
    START: 'You examine the rock for ores...',
    EMPTY: 'There is no ore left in this rock.',
    /** Lost City cites a 2018 OSRS screenshot for it. */
    ESSENCE: 'This rock contains unbound Rune Stone essence.',
} as const;
