import { Position } from '@engine/world/position';
import { MAZES, type Way, awayFrom, slideFrom, wayTo } from './mazes';

describe("the Telekinetic Theatre's mazes", () => {
    const [, second] = MAZES;

    it('are ten, each with its statue and its exit square inside the way round it', () => {
        expect(MAZES).toHaveLength(10);
        for (const {
            corner: [x, y],
            statue,
            goal,
        } of MAZES) {
            for (const [tileX, tileY] of [statue, goal]) {
                expect([tileX - x, tileY - y].every(within => within >= 1 && within <= 10)).toBe(true);
            }
        }
    });

    it('have the whole of themselves in what is cut out of their floor, and nothing of another', () => {
        for (const { corner, arrive, cut } of MAZES) {
            const far: [number, number] = [corner[0] + 11, corner[1] + 11];
            for (const [x, y] of [corner, far, arrive]) {
                expect(x >= cut.x && x < cut.x + cut.w && y >= cut.y && y < cut.y + cut.h).toBe(true);
            }
        }
        for (const one of MAZES) {
            for (const { cut } of MAZES.filter(other => other !== one && other.level === one.level)) {
                const apart = (at: 'x' | 'y', long: 'w' | 'h'): boolean =>
                    one.cut[at] + one.cut[long] <= cut[at] || cut[at] + cut[long] <= one.cut[at];
                expect(apart('x', 'w') || apart('y', 'h')).toBe(true);
            }
        }
    });

    it('send the statue to the side one stands on, and nowhere from a corner', () => {
        const [x, y] = second.corner;
        const from = (dx: number, dy: number): Way | null => wayTo(second, { x: x + dx, y: y + dy });
        expect([from(5, 11), from(11, 5), from(5, 0), from(0, 5)]).toEqual([
            [0, 1],
            [1, 0],
            [0, -1],
            [-1, 0],
        ]);
        expect([from(0, 0), from(11, 11), from(0, 11), from(11, 0)]).toEqual([null, null, null, null]);
        // Farther off it is the same
        expect([from(5, 14), from(-3, -2)]).toEqual([[0, 1], null]);
    });

    it('have it slide until a wall is in the way', () => {
        const start = new Position(10, 10, 1);
        const passes = (from: Position, to: Position): boolean => to.x <= 14 && from.y === to.y;
        expect(slideFrom(start, [1, 0], passes)).toMatchObject({ x: 14, y: 10, level: 1 });
        expect(slideFrom(start, [0, 1], passes)).toMatchObject({ x: 10, y: 10 });
        // The tile it was told of is left as it was
        expect(start).toMatchObject({ x: 10, y: 10 });
    });

    it('count the tiles one is away from the way round them', () => {
        const [x, y] = second.corner;
        expect([awayFrom(second, { x, y }), awayFrom(second, { x: x + 5, y: y + 11 }), awayFrom(second, { x: x - 4, y: y + 13 })]).toEqual([
            0, 0, 4,
        ]);
    });
});
