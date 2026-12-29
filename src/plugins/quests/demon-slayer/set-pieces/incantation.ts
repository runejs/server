import { random } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';

/**
 * The incantation that banishes Delrith: the five words of the Demon Slayer spell in an order of the player's own.
 * Random per player since the 29 Aug 2006 rework (Sal's forum guides of 2-3 Sep 2006: "the incantation isnt always
 * the same"; before it, one fixed order). Aris tells it, Wally says it in her vision, the player says it at the circle.
 */
export const INCANTATION_WORDS = ['Carlem', 'Aber', 'Camerinthum', 'Purchai', 'Gabindo'] as const;

export const DEMON_SLAYER = 'rs:demon_slayer';

const isIncantation = (value: unknown): value is string[] =>
    Array.isArray(value) && value.length === INCANTATION_WORDS.length && INCANTATION_WORDS.every(word => value.includes(word));

/** The player's incantation, made once (a shuffle of the five words) and kept with the quest. */
export const ensureIncantation = (player: Player, roll: () => number = random): string[] => {
    const metadata = player.getQuest(DEMON_SLAYER).metadata;
    if (isIncantation(metadata.incantation)) {
        return metadata.incantation;
    }
    const words: string[] = [...INCANTATION_WORDS];
    for (let index = words.length - 1; index > 0; index--) {
        const other = Math.floor(roll() * (index + 1));
        [words[index], words[other]] = [words[other], words[index]];
    }
    metadata.incantation = words;
    return words;
};

/** The player's incantation, in its order. */
export const incantationOf = (player: Player): string[] => ensureIncantation(player);

/** The incantation as Wally and Aris say it: "Purchai... Aber... Gabindo... Carlem... Camerinthum". */
export const spoken = (words: string[]): string => words.join('... ');
