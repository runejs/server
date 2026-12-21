/**
 * @Author NickNick
 */

import type { Item } from '@engine/world/items/item';
import type { Position } from '@engine/world/position';

export interface RunecraftingRecipe {
    ingredients: Item[] | number[];
}

export interface RunecraftingTiara {
    id: number;
    config: number;
    recipe: RunecraftingRecipe;
    level: number;
    xp: number;
}

export interface RunecraftingTalisman {
    id: number;
}

export interface RunecraftingAltar {
    /** The mysterious ruins outside, a talisman used on them; none for an altar without ruins (the Astral altar) */
    entranceId?: number;
    /** The ruins' tile, which a talisman's Locate points to (Lost City 377's altar_coord); none for the Death altar's */
    ruins?: Position;
    craftingId: number;
    portalId?: number;
    /** Where the ruins put a player: one of these, at random */
    entrances: Position[];
    /** Where the exit portal puts a player: one of these, at random */
    exits: Position[];
}

export interface RunecraftingRune {
    id: number;
    xp: number;
    level: number;
    essence: number[];
    altar: RunecraftingAltar;
    tiara?: RunecraftingTiara;
    talisman?: RunecraftingTalisman;
}
export interface RunecraftingCombinationRune {
    id: number;
    xp: [number, number];
    level: number;
    altar: [RunecraftingAltar, RunecraftingAltar];
    tiara: [RunecraftingTiara, RunecraftingTiara];
    talisman: [RunecraftingTalisman, RunecraftingTalisman];
    runes: [RunecraftingRune, RunecraftingRune];
}
