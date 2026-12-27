import { randomBetween } from '@engine/util/rng';
import { statRandom } from '@engine/world/skill-util/stat-random';

/**
 * What comes up in the trawler's net, one at a time: the levels and the experience are the table of Jagex's manual (article 1980, 16 October 2006), which has other
 * numbers than Lost City 377 (a manta ray 46 for its 115, a swordfish at level 50 for its 60).
 *
 * UNVERIFIED (MF-174): how often which, and that one of the junk is as likely as another: Lost City's (trawler_win.rs2), whose authors take them from two pictures, for
 * how a catch is drawn was changed on 20 March 2007 too, "and greatly increased the yield of high level fish" (the RuneScape wiki, 16 July 2007). Films of some catches of 2006 would settle them.
 */
export interface Catch {
    item: string;
    experience: number;
}
interface Fish {
    level: number;
    odds: [low: number, high: number];
    /** One as likely as the next. */
    catches: Catch[];
}

const FISH: Fish[] = [
    { level: 81, odds: [3, 40], catches: [{ item: 'rs:raw_manta_ray', experience: 46 }] },
    { level: 79, odds: [3, 40], catches: [{ item: 'rs:raw_sea_turtle', experience: 38 }] },
    { level: 76, odds: [3, 40], catches: [{ item: 'rs:raw_shark', experience: 44 }] },
    { level: 50, odds: [4, 48], catches: [{ item: 'rs:raw_swordfish', experience: 40 }] },
    { level: 40, odds: [6, 95], catches: [{ item: 'rs:raw_lobster', experience: 36 }] },
    { level: 30, odds: [8, 64], catches: [{ item: 'rs:raw_tuna', experience: 32 }] },
    {
        level: 16,
        odds: [10, 80],
        catches: [
            { item: 'rs:oyster', experience: 34 },
            { item: 'rs:seaweed', experience: 5 },
            { item: 'rs:edible_seaweed', experience: 5 },
        ],
    },
    { level: 15, odds: [24, 128], catches: [{ item: 'rs:raw_anchovies', experience: 5 }] },
    { level: 5, odds: [32, 192], catches: [{ item: 'rs:raw_sardine', experience: 5 }] },
    { level: 1, odds: [48, 200], catches: [{ item: 'rs:raw_shrimp', experience: 5 }] },
];

const JUNK: Catch[] = [
    'rs:broken_arrow',
    'rs:rusty_sword',
    'rs:broken_glass',
    'rs:damaged_armour',
    'rs:pot',
    'rs:broken_staff',
    'rs:buttons',
    'rs:old_boot',
].map(item => ({ item, experience: 5 }));
/** Whether it is a fish at all. */
const NO_JUNK: [number, number] = [150, 200];

const oneOf = (catches: Catch[]): Catch => catches[randomBetween(0, catches.length - 1)];

export const everyCatch: Catch[] = [...FISH.flatMap(({ catches }) => catches), ...JUNK];

export const drawCatch = (level: number): Catch => {
    const fish = statRandom(level, ...NO_JUNK) ? FISH.find(each => level >= each.level && statRandom(level, ...each.odds)) : undefined;
    return oneOf(fish?.catches ?? JUNK);
};
