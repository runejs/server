import { statRandom } from '@engine/world/skill-util/stat-random';
import type { HouseGame } from './prizes';

/** The games room's shooting games: "10 shots to score the highest against your opponents to win" (Jagex's manual, article 2565, 28 August 2006). */
export const SHOTS = 10;
/** The board has as many columns. */
export const MOST_PLAYERS = 4;

export type RangingGame = Extract<HouseGame, 'hoop_and_stick' | 'dartboard' | 'archery_target'>;

/**
 * What a shot may score, each from the last by another roll on the Ranged level: "with the hoop there is only hitting and missing, with the dartboard the
 * maximum is 3 and with the archery target it is 10" (the game book).
 *
 * UNVERIFIED (MF-157): the odds are OSRS's (its wiki, Module:Skilling success chart/dartboard). Recorded are hoops of 1, darts of 2 and 3, and arrows of 1,
 * 2, 3 and 10 (rsprox 2752 to 2760). A film of 2006-07 of enough shots at a known level would settle them.
 */
const ODDS: Record<RangingGame, [score: number, low: number, high: number][]> = {
    hoop_and_stick: [[1, 75, 240]],
    dartboard: [
        [1, 75, 240],
        [2, 50, 240],
        [3, 15, 160],
    ],
    archery_target: [
        [1, 150, 240],
        [2, 75, 240],
        [3, 50, 240],
        [5, 15, 160],
        [10, 8, 120],
    ],
};

/** What a shot scores; nothing for a miss. */
export const scoreOf = (game: RangingGame, level: number): number => {
    let scored = 0;
    for (const [score, low, high] of ODDS[game]) {
        if (!statRandom(level, low, high)) {
            break;
        }
        scored = score;
    }
    return scored;
};

export interface Tally {
    shots: number;
    score: number;
}

/** Who has won, once everybody in the game has had their shots: more than one with the same score. */
export const winnersOf = <T>(tallies: Map<T, Tally>): T[] => {
    const all = [...tallies];
    if (all.length === 0 || all.some(([, { shots }]) => shots < SHOTS)) {
        return [];
    }
    const best = Math.max(...all.map(([, { score }]) => score));
    return all.filter(([, { score }]) => score === best).map(([player]) => player);
};
