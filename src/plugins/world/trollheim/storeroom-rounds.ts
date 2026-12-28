/**
 * The rounds of the eight guards of the trolls' storeroom, a tile a tick and without a stop: OSRS recording 739, ticks 3753 to 4927, seen by
 * one who stood inside the door, and every one of the 6,504 steps in sight fits. The corners are Lost City 289's (quest_eadgar.npc). Whoever
 * would get to the goutweed goes by how the rounds stand to one another, so that is the recording's as well.
 *
 * UNVERIFIED (CB-114): that they always stand so to one another. The recording is of one world on one day; a second one would show it.
 */
const SQUARE = { x: 2816, y: 10048 };

type Corner = readonly [x: number, y: number];

interface Round {
    corners: readonly Corner[];
    /** How many tiles into it he is as the clock stands at nought. */
    ahead: number;
}

const ROUNDS: Record<string, Round> = {
    'rs:guard:1142': {
        ahead: 3,
        corners: [
            [34, 44],
            [43, 44],
            [43, 41],
            [34, 41],
        ],
    },
    'rs:guard:1143': {
        ahead: 14,
        corners: [
            [34, 41],
            [34, 38],
            [39, 38],
            [39, 41],
        ],
    },
    'rs:guard:1144': {
        ahead: 4,
        corners: [
            [39, 41],
            [39, 38],
            [43, 38],
            [43, 41],
        ],
    },
    'rs:guard:1145': {
        ahead: 11,
        corners: [
            [34, 38],
            [38, 38],
            [38, 34],
            [36, 34],
            [36, 30],
            [34, 30],
        ],
    },
    'rs:guard:1146': {
        ahead: 14,
        corners: [
            [45, 32],
            [47, 32],
            [44, 29],
            [45, 29],
            [48, 32],
            [48, 37],
            [45, 37],
        ],
    },
    'rs:guard:1147': {
        ahead: 11,
        corners: [
            [39, 34],
            [36, 34],
            [36, 30],
            [34, 30],
            [34, 27],
            [37, 27],
            [37, 29],
            [39, 29],
        ],
    },
    'rs:guard:1148': {
        ahead: 3,
        corners: [
            [42, 28],
            [42, 34],
            [39, 34],
            [39, 28],
        ],
    },
    'rs:guard:1149': {
        ahead: 13,
        corners: [
            [48, 37],
            [48, 32],
            [45, 29],
            [44, 29],
            [47, 32],
            [45, 32],
            [45, 37],
        ],
    },
};

/** Every tile of a round, from its first corner until the next would be that corner again. */
const tilesOf = (corners: readonly Corner[]): { x: number; y: number }[] =>
    corners.flatMap(([x, y], index) => {
        const [toX, toY] = corners[(index + 1) % corners.length];
        const steps = Math.max(Math.abs(toX - x), Math.abs(toY - y));
        return Array.from({ length: steps }, (_, step) => ({
            x: SQUARE.x + x + Math.sign(toX - x) * Math.min(step, Math.abs(toX - x)),
            y: SQUARE.y + y + Math.sign(toY - y) * Math.min(step, Math.abs(toY - y)),
        }));
    });

const TILES = new Map(Object.entries(ROUNDS).map(([guard, { corners }]) => [guard, tilesOf(corners)]));

export const ROUND_GUARDS = Object.keys(ROUNDS);

/**
 * The tiles a guard sees from where he is: his own and the two before him, or at a corner, which he has yet to turn, the one before him
 * (Lost City 289's `_troll_sguard`, from two films of the quest).
 */
export const seenFrom = (guard: string, clock: number): { x: number; y: number }[] => {
    const size = roundOf(guard);
    const [before, at, next] = [-1, 0, 1].map(on => onRound(guard, clock + on + size));
    const atCorner = ROUNDS[guard].corners.some(([x, y]) => SQUARE.x + x === at.x && SQUARE.y + y === at.y);
    const [dx, dy] = atCorner ? [at.x - before.x, at.y - before.y] : [next.x - at.x, next.y - at.y];
    return (atCorner ? [0, 1] : [0, 1, 2]).map(far => ({ x: at.x + dx * far, y: at.y + dy * far }));
};

/** How many ticks a guard's round takes. */
export const roundOf = (guard: string): number => TILES.get(guard)!.length;

/** Where a guard is on his round, by a clock they all share. */
export const onRound = (guard: string, clock: number): { x: number; y: number } => {
    const tiles = TILES.get(guard)!;
    return tiles[(ROUNDS[guard].ahead + clock) % tiles.length];
};
