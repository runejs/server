import { random, randomBetween } from '@engine/util/rng';

/**
 * What the tomb holds, from the least to the most. All of it was counted in the recordings 1857, 552, 549 and 1843, 247 chests, 119 sarcophagi and 639 urns with
 * the pack they went into: nobody had written it down but for the chest's and the sarcophagus' quarters and halves, which the OSRS wiki has without a source.
 */
export const TREASURES = [
    'rs:ivory_comb',
    'rs:pottery_scarab',
    'rs:pottery_statuette',
    'rs:stone_seal',
    'rs:stone_scarab',
    'rs:stone_statuette',
    'rs:gold_seal',
    'rs:golden_scarab',
    'rs:golden_statuette',
] as const;
export type Treasure = (typeof TREASURES)[number];
export const SCEPTRE = 'rs:pharoah_s_sceptre';

/** The least a chest and a sarcophagus of the first chamber hold; every second chamber adds a step. */
const CHEST_FROM = TREASURES.indexOf('rs:stone_seal');
const SARCOPHAGUS_FROM = TREASURES.indexOf('rs:pottery_scarab');
const DRAWS = 4;

/**
 * One draw of four for all chests of the tomb and one for all its sarcophagi: whoever finds a stone seal in the first chamber's chest finds a stone scarab in the
 * next two and a stone statuette in the two after those. Each of the 366 recorded falls in with it, and in some games it changed on the way.
 *
 * UNVERIFIED (PP-16): that they are drawn anew with the true doors, when anybody begins, and that it was so in 2006. Two players recorded in one tomb would settle
 * the first, a film of whole games of 2006-07 the second.
 */
export class TombsTreasures {
    private chests = randomBetween(0, DRAWS - 1);
    private sarcophagi = randomBetween(0, DRAWS - 1);

    public drawnAnew(): void {
        this.chests = randomBetween(0, DRAWS - 1);
        this.sarcophagi = randomBetween(0, DRAWS - 1);
    }

    public inChest(chamber: number): Treasure {
        return TREASURES[CHEST_FROM + Math.floor((chamber + 1 + this.chests) / 2)];
    }

    public inSarcophagus(chamber: number): Treasure {
        return TREASURES[SARCOPHAGUS_FROM + Math.floor((chamber + 1 + this.sarcophagi) / 2)];
    }
}

/**
 * Each urn is a draw of its own. The fifth and seventh chambers had the same shares, two steps apart in what they are shares of, and so had the sixth and the
 * eighth: 341 urns and 298.
 *
 * UNVERIFIED (PP-16): the shares themselves, which rest on the worlds of a League and on no page, though the League left the odds of urns, doors and traps as they
 * are; and the first four chambers, where nobody recorded an urn, which go on downwards by the same step. Counts of 2006-07 would settle both.
 */
const URN_SHARES = { odd: [57, 153, 92, 19, 17, 3], even: [93, 144, 42, 8, 11] };

export const inUrn = (chamber: number, roll = random()): Treasure => {
    const isOdd = chamber % 2 === 0;
    const shares = isOdd ? URN_SHARES.odd : URN_SHARES.even;
    const from = Math.floor(chamber / 2) + (isOdd ? 0 : 1);
    let left = roll * shares.reduce((sum, share) => sum + share, 0);
    const step = shares.findIndex(share => (left -= share) < 0);
    return TREASURES[from + (step === -1 ? shares.length - 1 : step)];
};

/**
 * UNVERIFIED (PP-15): once in a thousand chests or sarcophagi without a guard, whatever the chamber, as Old School had it until 24 March 2021 and RuneScape has it
 * still. Counts of 2006-07 would settle it.
 */
const SCEPTRE_ONE_IN = 1_000;
export const holdsSceptre = (): boolean => randomBetween(1, SCEPTRE_ONE_IN) === 1;
