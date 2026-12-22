/**
 * The game's single source of randomness.
 *
 * Everything that rolls dice must go through `random()` or `randomBetween()` so that a scenario can be replayed
 * exactly by seeding the source. Unseeded, it defers to `Math.random()` and behaves as before.
 */
export interface RandomSource {
    /**
     * Returns a number in the half-open range [0, 1).
     */
    next(): number;
}

const wallClockSource: RandomSource = { next: () => Math.random() };

/**
 * Mulberry32: a tiny, fast, well-distributed 32-bit generator. More than enough for gameplay rolls, and its
 * whole state is one integer, which is what makes "seed 1337" a complete description of a run.
 */
export class SeededRandomSource implements RandomSource {
    private state: number;

    public constructor(seed: number) {
        this.state = seed >>> 0;
    }

    public next(): number {
        this.state = (this.state + 0x6d2b79f5) >>> 0;
        let t = this.state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
}

let source: RandomSource = wallClockSource;
let seed: number | null = null;

/**
 * Routes all subsequent rolls through a generator seeded with `seed`.
 */
export const seedRandom = (newSeed: number): void => {
    source = new SeededRandomSource(newSeed);
    seed = newSeed;
};

/**
 * Every roll the same from here on, for a test of one outcome: a seed only repeats an outcome for as long as nothing else
 * in the world rolls, and one more NPC about is one more. Undone by `seedRandom` or `unseedRandom`.
 */
export const rollAlways = (roll: number): void => {
    source = { next: () => roll };
    seed = null;
};

/**
 * Restores the default, unseeded behaviour.
 */
export const unseedRandom = (): void => {
    source = wallClockSource;
    seed = null;
};

/**
 * The seed the source was last given, or `null` when unseeded. Content that wants a stream of its own, so its
 * rolls do not shift everyone else's, derives one from this.
 */
export const currentSeed = (): number | null => seed;

/**
 * A number in the half-open range [0, 1) — the drop-in replacement for `Math.random()`.
 */
export const random = (): number => source.next();

/**
 * An integer between `min` and `max`, both inclusive.
 */
export const randomBetween = (min: number, max: number): number => {
    return Math.floor(random() * (max - min + 1) + min);
};

/**
 * A stream of rolls of its own, for content that rolls on a clock of its own whoever is about (a minigame's timer):
 * in a seeded world, a generator seeded from the world's seed and `name`, so a seeded run replays it exactly and its
 * rolls never shift anything else's; unseeded, the game's own. Follows the world's seed if it is seeded again.
 */
export const streamOf = (name: string): (() => number) => {
    let seededFor: number | null = null;
    let own: RandomSource | null = null;
    return () => {
        const worldSeed = currentSeed();
        if (worldSeed === null) {
            return random();
        }
        if (own === null || seededFor !== worldSeed) {
            let hash = 0x811c9dc5;
            for (const character of `${worldSeed}:${name}`) {
                hash = Math.imul(hash ^ character.charCodeAt(0), 0x01000193);
            }
            own = new SeededRandomSource(hash >>> 0);
            seededFor = worldSeed;
        }
        return own.next();
    };
};

/**
 * An integer between `min` and `max`, both inclusive, from a stream of `streamOf`'s.
 */
export const rollBetween = (roll: () => number, min: number, max: number): number => Math.floor(roll() * (max - min + 1) + min);
