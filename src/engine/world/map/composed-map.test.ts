import { cutOut, oneFloor, turnedObject, turnedTile } from './composed-map';

jest.mock('@engine/world', () => ({ activeWorld: {} }));
jest.mock('@engine/config/config-handler', () => ({ findObject: () => null }));

const EIGHT = [0, 1, 2, 3, 4, 5, 6, 7];
const TURNS = [0, 1, 2, 3];

describe('a place cut out of the world', () => {
    it('is the world as it lies there, on the floors that were cut, and nothing beyond or above', () => {
        const circle = cutOut({ x: 3216, y: 3360, w: 24, h: 32 }, 2);
        for (const level of [2, 3]) {
            expect(circle.pieceAt({ x: 3216, y: 3360, level })).toBeNull();
        }
        for (const level of [0, 1]) {
            expect(circle.pieceAt({ x: 3216, y: 3360, level })).toEqual({ from: { x: 3216, y: 3360, level }, turn: 0 });
            expect(circle.pieceAt({ x: 3232, y: 3384, level })).toEqual({ from: { x: 3232, y: 3384, level }, turn: 0 });
        }
        for (const [x, y] of [
            [3208, 3360],
            [3240, 3360],
            [3216, 3352],
            [3216, 3392],
        ]) {
            expect(circle.pieceAt({ x, y, level: 0 })).toBeNull();
        }
    });

    it('is one floor alone where one is asked for', () => {
        const maze = oneFloor({ x: 3328, y: 9704, w: 40, h: 24 }, 1);
        expect([0, 1, 2, 3].map(level => maze.pieceAt({ x: 3336, y: 9712, level }))).toEqual([
            null,
            { from: { x: 3336, y: 9712, level: 1 }, turn: 0 },
            null,
            null,
        ]);
        expect(maze.pieceAt({ x: 3368, y: 9712, level: 1 })).toBeNull();
    });
});

describe('a piece of the map, turned', () => {
    it('keeps its sixty-four tiles, and is itself again after four quarters', () => {
        for (const turn of TURNS) {
            const tiles = EIGHT.flatMap(x => EIGHT.map(y => turnedTile(x, y, turn)));
            expect(new Set(tiles.map(({ x, y }) => `${x},${y}`)).size).toBe(64);
            expect(tiles.every(({ x, y }) => x >= 0 && x < 8 && y >= 0 && y < 8)).toBe(true);
        }
        let tile = { x: 1, y: 6 };
        for (let quarter = 0; quarter < 4; quarter++) {
            tile = turnedTile(tile.x, tile.y, 1);
        }
        expect(tile).toEqual({ x: 1, y: 6 });
    });

    it('goes round to the right: its west side becomes its north side', () => {
        expect(EIGHT.map(y => turnedTile(0, y, 1).y)).toEqual(EIGHT.map(() => 7));
    });

    it('has every object on the very tiles it stood on, turned with them, whatever its size and own turn', () => {
        const under = (x: number, y: number, width: number, depth: number): string[] =>
            Array.from({ length: width }, (_, dx) => Array.from({ length: depth }, (_, dy) => `${x + dx},${y + dy}`)).flat();
        for (const [sizeX, sizeY] of [
            [1, 1],
            [2, 2],
            [1, 2],
            [3, 1],
            [2, 5],
        ]) {
            for (const orientation of TURNS) {
                for (const turn of TURNS) {
                    const [width, depth] = orientation & 1 ? [sizeY, sizeX] : [sizeX, sizeY];
                    const turned = turnedObject({ x: 1, y: 2, orientation }, { x: sizeX, y: sizeY }, turn);
                    const [turnedWidth, turnedDepth] = turned.orientation & 1 ? [sizeY, sizeX] : [sizeX, sizeY];
                    const before = under(1, 2, width, depth).map(tile => {
                        const [x, y] = tile.split(',').map(Number);
                        const now = turnedTile(x, y, turn);
                        return `${now.x},${now.y}`;
                    });
                    expect(under(turned.x, turned.y, turnedWidth, turnedDepth).sort()).toEqual(before.sort());
                    expect(turned.orientation).toBe((orientation + turn) % 4);
                }
            }
        }
    });
});
