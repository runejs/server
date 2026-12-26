import type { Player } from '@engine/world/actor/player/player';
import { statRandom } from '@engine/world/skill-util/stat-random';
import * as data from '../../../../data/config/cooking.json';

/** What a food is cooked on: a fire, or a range (an oven). */
export type CookingSource = 'fire' | 'range';

/** A stat roll's `[low, high]`, out of 256 (see `statRandomOdds`). */
export type CookingOdds = [number, number];

export interface Food {
    /** What it becomes; none, and it cannot be cooked (its messages say why). */
    cooked?: string;
    burnt?: string;
    /** An item given back with the result, as a cake's tin. */
    also?: string;
    /** Not begun without room in the pack for that: it is said, and nothing cooks. */
    needsRoom?: boolean;
    level?: number;
    experience?: number;
    fire?: CookingOdds;
    range?: CookingOdds;
    lumbridge?: CookingOdds;
    gauntlets?: CookingOdds;
    /** What a range can make of it instead: sinew, of raw meat. */
    orOnRange?: Food;
    messages?: {
        cooked?: string | null;
        burnt?: string | null;
        notOnFire?: string;
        notOnRange?: string;
        /** To a cook below its level, where that is not the usual line. */
        tooLow?: string;
    };
}

// The JSON types pairs as number[]; the file holds [low, high] pairs
const foods = data.items as unknown as Record<string, Food>;
const fires = new Set<number>(data.sources.fire);
const ranges = new Set<number>(data.sources.range);

/** The Lumbridge Castle range, which burns less once Cook's Assistant is done, and not at all is lent before. */
export const LUMBRIDGE_RANGE = data.sources.lumbridge;

/** The raw items, by key, that cooking knows. */
export const cookableKeys = (): string[] => Object.keys(foods);

/** Every object food is cooked on. */
export const cookingSourceIds = (): number[] => [...fires, ...ranges];

export const foodFor = (key: string): Food | undefined => foods[key];

/** Asks a cook who knows of another way with this food which it is to be: the other, the usual one, or null for neither. */
export type CooksChoice = (player: Player, usual: Food) => Promise<Food | null>;

const choices = new Map<string, CooksChoice>();

/** Has whoever cooks this food asked first, in the place of anybody asked before. */
export const setCooksChoice = (key: string, choice: CooksChoice): void => {
    choices.set(key, choice);
};

export const chosenFood = async (player: Player, key: string, usual: Food): Promise<Food | null> =>
    (await choices.get(key)?.(player, usual)) ?? (choices.has(key) ? null : usual);

export const sourceOf = (objectId: number): CookingSource | null => (ranges.has(objectId) ? 'range' : fires.has(objectId) ? 'fire' : null);

/**
 * The roll a food is cooked with: cooking gauntlets worn first, then the Lumbridge range (its own roll, once the
 * quest lends it), then a range where it differs from a fire, then the fire's.
 */
export const cookingOdds = (
    food: Food,
    source: CookingSource,
    { lumbridge = false, gauntlets = false }: { lumbridge?: boolean; gauntlets?: boolean } = {},
): CookingOdds => {
    if (gauntlets && food.gauntlets) {
        return food.gauntlets;
    }
    if (lumbridge && food.lumbridge) {
        return food.lumbridge;
    }
    if (source === 'range' && food.range) {
        return food.range;
    }
    return food.fire ?? [0, 0];
};

/**
 * Whether one food cooks at a level with these odds: `[1, 1]` always (a food that only changes, as cooked meat to burnt
 * meat for Witch's Potion), `[0, 0]` never, anything else the game's stat roll, as 2004scape's cooking.rs2 has it.
 */
export const cooks = (level: number, [low, high]: CookingOdds): boolean => {
    if (low === 1 && high === 1) {
        return true;
    }
    if (low === 0 && high === 0) {
        return false;
    }
    return statRandom(level, low, high);
};

/**
 * Why a food cannot be cooked here, now, as the game says it: a food that is never cooked, one that needs the other
 * source, or a Cooking level too low; null when it can be.
 */
export const cookingRefusal = (food: Food, source: CookingSource, level: number, cookedName: string): string | null => {
    const notHere = source === 'fire' ? food.messages?.notOnFire : food.messages?.notOnRange;
    if (notHere) {
        return notHere;
    }
    if (!food.cooked) {
        return "You can't cook that.";
    }
    const needed = food.level ?? 1;
    if (level < needed) {
        // Recorded: 'You need a Cooking level of 80 to cook a shark.' (r224_234/cap3270)
        return food.messages?.tooLow ?? `You need a Cooking level of ${needed} to cook ${withArticle(cookedName.toLowerCase())}.`;
    }
    return null;
};

/** 'a shark', 'an anchovy', 'some shrimps': the article the cooking lines put before a food. */
const withArticle = (name: string): string => (name.endsWith('s') ? `some ${name}` : /^[aeiou]/.test(name) ? `an ${name}` : `a ${name}`);

/**
 * The lines a food is cooked with: none as it goes on (the recordings show only the result), and after it the
 * food's own line or 'You successfully cook a shark.' / 'You accidentally burn the shark.' (cap559, cap1102).
 */
export const cookingLines = (
    food: Food,
    source: CookingSource,
    cookedName: string,
): { cooking: string | null; cooked: string | null; burnt: string | null } => {
    const name = cookedName.toLowerCase();
    const pick = (line: string | null | undefined, fallback: string): string | null => (line === undefined ? fallback : line);
    return {
        cooking: null,
        cooked: pick(food.messages?.cooked, `You successfully cook ${withArticle(name)}.`),
        burnt: pick(food.messages?.burnt, `You accidentally burn the ${name}.`),
    };
};
