import { cocoonsNear } from './cocoons';

const near = (x: number, y: number) => cocoonsNear({ x, y }).map(each => [each.x, each.y, each.opens]);

/** Where the Queen stood in OSRS's recordings, and which cocoons burst. */
describe("the cocoons of the Kalphite Queen's chamber", () => {
    it('burst near her, one after another in the order recorded', () => {
        // 96 t1914
        expect(near(3479, 9489)).toEqual([
            [3480, 9481, 'NORTH'],
            [3477, 9481, 'NORTH'],
            [3486, 9498, 'SOUTH'],
        ]);
        // 96 t4018
        expect(near(3477, 9502)).toEqual([
            [3472, 9508, 'EAST'],
            [3486, 9498, 'SOUTH'],
            [3482, 9502, 'WEST'],
            [3486, 9506, 'NORTH'],
        ]);
        // 96 t3583
        expect(near(3484, 9493).map(([x, y]) => [x, y])).toEqual([
            [3486, 9498],
            [3482, 9502],
            [3490, 9502],
        ]);
        // 96 t4406
        expect(near(3472, 9499).map(([x]) => x)).toEqual([3464, 3472]);
    });

    it('stay shut from the tenth tile on', () => {
        // 1757 t5822: the one at 3472,9508 is twelve tiles north of her, that at 3464,9495 ten west
        expect(near(3474, 9496).map(([x, y]) => [x, y])).toEqual([[3482, 9502]]);
        // 1757 t5952
        expect(near(3470, 9498).map(([x]) => x)).toEqual([3464]);
    });
});
