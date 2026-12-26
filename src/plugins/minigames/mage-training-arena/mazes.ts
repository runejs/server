import { Position } from '@engine/world/position';

/**
 * The Telekinetic Theatre's ten mazes, as the 435's own map has them (square 52_151, walls 10755). Each is twelve tiles by twelve, the
 * outermost of them the way round it, for the player. `goal` is where the map has the exit square (object 10777, on ten tiles and no more).
 * Where one arrives is recorded at the second, fifth, sixth, ninth and tenth (OSRS 1757); at the others it is by the maze's exit portal.
 *
 * UNVERIFIED (MTA-1): where the statue begins in the first, third, fourth, seventh and eighth. In the other five it is recorded. These are of
 * TSPS's list, as are their arrivals, and all ten can be solved from there "in ten moves or less", as the guardian says. A recording of any of them would settle it.
 */
export interface Maze {
    /** The south-western corner of the way round it. */
    corner: [x: number, y: number];
    level: number;
    statue: [x: number, y: number];
    goal: [x: number, y: number];
    arrive: [x: number, y: number];
}

/** From one side of the way round to the other. */
const ACROSS = 11;

export const MAZES: Maze[] = [
    { corner: [3337, 9674], level: 0, statue: [3343, 9680], goal: [3342, 9684], arrive: [3354, 9690] },
    { corner: [3337, 9704], level: 0, statue: [3343, 9705], goal: [3347, 9714], arrive: [3336, 9717] },
    { corner: [3365, 9710], level: 0, statue: [3368, 9712], goal: [3367, 9720], arrive: [3379, 9716] },
    { corner: [3368, 9672], level: 0, statue: [3373, 9678], goal: [3375, 9682], arrive: [3374, 9696] },
    { corner: [3340, 9707], level: 1, statue: [3350, 9717], goal: [3341, 9708], arrive: [3364, 9713] },
    { corner: [3345, 9679], level: 1, statue: [3351, 9684], goal: [3353, 9680], arrive: [3356, 9692] },
    { corner: [3373, 9712], level: 1, statue: [3374, 9713], goal: [3383, 9713], arrive: [3378, 9706] },
    { corner: [3375, 9676], level: 1, statue: [3376, 9686], goal: [3385, 9686], arrive: [3382, 9698] },
    { corner: [3338, 9673], level: 2, statue: [3348, 9674], goal: [3339, 9683], arrive: [3368, 9680] },
    { corner: [3342, 9708], level: 2, statue: [3346, 9718], goal: [3345, 9718], arrive: [3359, 9701] },
];

export type Way = [dx: -1 | 0 | 1, dy: -1 | 0 | 1];

const sideOf = (at: number, from: number): -1 | 0 | 1 => (at <= from ? -1 : at >= from + ACROSS ? 1 : 0);

/**
 * Which way the statue goes for somebody who stands here: "to move the statue north, stand on the north edge of the maze"; none "by standing on
 * the corners of the maze (e.g. where you are north and west of the maze)" (Jagex's manual, article 2334).
 */
export const wayTo = ({ corner: [x, y] }: Maze, at: { x: number; y: number }): Way | null => {
    const way: Way = [sideOf(at.x, x), sideOf(at.y, y)];
    return (way[0] === 0) === (way[1] === 0) ? null : way;
};

/** Where the statue comes to a stop: "only ... when a barrier of the maze gets in its way" (2334). */
export const slideFrom = (from: Position, [dx, dy]: Way, passes: (from: Position, to: Position) => boolean): Position => {
    let at = from;
    for (let tiles = 0; tiles < ACROSS; tiles++) {
        const next = new Position(at.x + dx, at.y + dy, at.level);
        if (!passes(at, next)) {
            break;
        }
        at = next;
    }
    return at;
};

/** How many tiles away from the way round the maze somebody is, 0 on it. */
export const awayFrom = ({ corner: [x, y] }: Maze, at: { x: number; y: number }): number =>
    Math.max(x - at.x, at.x - (x + ACROSS), y - at.y, at.y - (y + ACROSS), 0);
