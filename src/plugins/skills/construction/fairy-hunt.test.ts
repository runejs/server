import { feelOf, tilesTo } from './fairy-hunt';

describe('a magic stone', () => {
    it('is hot beside her, and otherwise warmer or colder than the last time', () => {
        expect([1, 2].map(tiles => feelOf(tiles, 9))).toEqual(['Very hot!', 'Hot!']);
        expect([3, 8, 9, 10].map(tiles => feelOf(tiles, 9))).toEqual(['Warmer...', 'Warmer...', 'Cold.', 'Colder...']);
    });

    it('counts the farther way, and a floor for more than the house is wide', () => {
        const at = (x: number, y: number, level = 0) => ({ x, y, level });
        expect(tilesTo(at(10, 10), at(13, 5))).toBe(5);
        expect(tilesTo(at(10, 10), at(10, 10))).toBe(0);
        expect(tilesTo(at(10, 10), at(10, 10, 1))).toBeGreaterThan(56);
    });
});
