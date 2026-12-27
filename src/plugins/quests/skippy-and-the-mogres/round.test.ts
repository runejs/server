import { ROUND, THROWS_AT } from './round';

/** OSRS recording 3299, t17366 to t17396: where he was in each tick, his position kept while he stood. */
const RECORDED = [
    '2975,3194 2976,3195 2976,3196 2977,3195 2978,3195 2979,3195 2980,3195 2981,3195 2982,3195 2983,3195 2984,3195 2984,3195',
    '2983,3195 2983,3196 2982,3196 2981,3196 2980,3196 2979,3196 2978,3196 2977,3196 2976,3196',
    '2976,3196 2976,3196 2976,3196 2976,3196 2976,3196 2975,3195 2975,3194 2974,3194 2974,3194 2974,3194',
].flatMap(row => row.split(' '));

describe("Skippy's round", () => {
    it('is the recorded one, tile by tile', () => {
        let at = '';
        expect(
            ROUND.map(tile => {
                at = tile ? tile.join() : at;
                return at;
            }),
        ).toEqual(RECORDED);
        expect(ROUND).toHaveLength(31);
    });

    it('has him stand for two ticks before a throw and two after it', () => {
        expect(ROUND.slice(THROWS_AT - 2, THROWS_AT + 3)).toEqual([null, null, null, null, null]);
    });

    it('goes from each tile to one beside it, round and round', () => {
        const tiles = ROUND.flatMap(tile => (tile ? [tile] : []));
        const steps = tiles.map(([x, y], n) => {
            const [nextX, nextY] = tiles[(n + 1) % tiles.length];
            return Math.max(Math.abs(nextX - x), Math.abs(nextY - y));
        });
        expect(new Set(steps)).toEqual(new Set([1]));
    });
});
