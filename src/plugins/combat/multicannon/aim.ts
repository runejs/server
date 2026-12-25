/**
 * How the dwarf multicannon turns and aims: an eighth of a turn a tick, clockwise from north, and in each direction at what stands in
 * three squares of growing size. The squares are Lost City 377's (cannon_fire.rs2), and a monster stands in one by its south-west tile, whatever its size. Of 535
 * shots recorded in OSRS (16 captures) the direction of 485 is known: all 105 at monsters of one tile and all 199 at monsters of two went so, as did 180 of the 181
 * at monsters whose size the 435 does not tell.
 */
export interface Tile {
    x: number;
    y: number;
}

const DIRECTIONS: [number, number][] = [
    [0, 1],
    [1, 1],
    [1, 0],
    [1, -1],
    [0, -1],
    [-1, -1],
    [-1, 0],
    [-1, 1],
];
export const DIRECTION_COUNT = DIRECTIONS.length;

/** The squares' middles, so many tiles off along a side and along a corner, and how far each reaches from it. */
const SQUARES = [
    { straight: 3, diagonal: 2, reach: 1 },
    { straight: 7, diagonal: 5, reach: 2 },
    { straight: 14, diagonal: 12, reach: 5 },
];

/** The farthest tile any square has, along either axis. */
export const FARTHEST = Math.max(...SQUARES.map(({ straight, reach }) => straight + reach));

/** The cache's sequences, from north on: mcannon_n_fire and its like, and the turns, each by the direction it ends in. */
const FIRES_NORTH = 506;
const TURNS_NORTH = 514;
export const fireSequence = (direction: number): number => FIRES_NORTH + direction;
export const turnSequence = (direction: number): number => TURNS_NORTH + ((direction + 1) % DIRECTION_COUNT);

/** The candidate a cannon facing a direction would shoot at: of the nearest square with one it can see, the one nearest its middle. */
export const targetOf = <T extends Tile>(
    cannon: Tile,
    direction: number,
    candidates: T[],
    sees: (candidate: T) => boolean,
): T | undefined => {
    const [dx, dy] = DIRECTIONS[direction];
    for (const { straight, diagonal, reach } of SQUARES) {
        const off = dx !== 0 && dy !== 0 ? diagonal : straight;
        const middle = { x: cannon.x + dx * off, y: cannon.y + dy * off };
        const away = ({ x, y }: Tile): number => (x - middle.x) ** 2 + (y - middle.y) ** 2;
        const [nearest] = candidates
            .filter(({ x, y }) => Math.max(Math.abs(x - middle.x), Math.abs(y - middle.y)) <= reach)
            .sort((one, other) => away(one) - away(other));
        if (nearest && sees(nearest)) {
            return nearest;
        }
    }
    return undefined;
};
