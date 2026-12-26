import { DIRECTION_COUNT, FARTHEST, fireSequence, targetOf, turnSequence } from './aim';

const CANNON = { x: 100, y: 100 };
const always = () => true;
const aimed = (direction: number, ...tiles: [number, number][]) =>
    targetOf(
        CANNON,
        direction,
        tiles.map(([x, y]) => ({ x: CANNON.x + x, y: CANNON.y + y })),
        always,
    );

describe("the multicannon's aim", () => {
    it('finds each of eight around it in the one direction that faces it', () => {
        const around: [number, number][] = [
            [0, 7],
            [5, 5],
            [7, 0],
            [5, -5],
            [0, -7],
            [-5, -5],
            [-7, 0],
            [-5, 5],
        ];
        around.forEach(([x, y], facing) => {
            const found = Array.from({ length: DIRECTION_COUNT }, (_, direction) => direction).filter(direction =>
                aimed(direction, [x, y]),
            );
            expect(found).toEqual([facing]);
        });
    });

    it('takes the nearest square first, and there the one nearest its middle', () => {
        expect(aimed(0, [0, 14], [0, 7], [1, 4], [0, 4])).toEqual({ x: 100, y: 104 });
    });

    it('looks no further than nineteen tiles along a side and seventeen along a corner', () => {
        expect(FARTHEST).toBe(19);
        expect([aimed(2, [19, 0]), aimed(2, [20, 0])].map(Boolean)).toEqual([true, false]);
        expect([aimed(1, [17, 17]), aimed(1, [18, 18])].map(Boolean)).toEqual([true, false]);
    });

    it('goes on to the next square where it cannot see the one in the nearest', () => {
        const [hidden, seen] = [
            { x: 100, y: 103 },
            { x: 100, y: 107 },
        ];
        expect(targetOf(CANNON, 0, [hidden, seen], tile => tile !== hidden)).toBe(seen);
    });

    it('fires the way it faces and turns to the next, round and round', () => {
        expect([fireSequence(0), turnSequence(0), fireSequence(7), turnSequence(7)]).toEqual([506, 515, 513, 514]);
    });
});
