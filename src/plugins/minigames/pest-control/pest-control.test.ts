import { WorldInstance } from '@engine/world/instances';
import { CREATURES, PORTALS, kindOf } from './data';
import { Defences } from './defences';
import { whoSails } from './lander';

describe('Pest Control', () => {
    it('lets out seven kinds, each of five strengths, whose shares make a hundred', () => {
        const kinds = Object.values(CREATURES);
        expect(kinds).toHaveLength(7);
        expect(kinds.every(({ npcs }) => npcs.length === 5)).toBe(true);
        expect(kinds.reduce((sum, { weight }) => sum + weight, 0)).toBe(100);
        expect(kindOf('rs:torcher:3755')).toBe('torcher');
        expect(kindOf('rs:portal')).toBeUndefined();
        expect(PORTALS).toHaveLength(4);
    });

    describe('its lander', () => {
        const waiting = (count: number, priority = 0) => Array.from({ length: count }, (_, who) => ({ who, priority }));

        it('takes everybody, up to twenty-five, as they came', () => {
            expect(whoSails(waiting(7))).toEqual([0, 1, 2, 3, 4, 5, 6]);
            expect(whoSails(waiting(30))).toHaveLength(25);
            expect(whoSails(waiting(30))).not.toContain(25);
        });

        it('takes those first who were left behind', () => {
            expect(whoSails([...waiting(25), { who: 99, priority: 1 }])[0]).toBe(99);
        });
    });

    describe("its fort's defences", () => {
        const GATE = { x: 2670, y: 2592 };
        let defences: Defences;
        beforeEach(() => {
            defences = new Defences(new WorldInstance('test'));
        });

        it('has a gate that opens and shuts, both leaves at once', () => {
            expect(defences.isShutGate(GATE)).toBe(true);
            expect(defences.isShutGate({ x: 2670, y: 2593 })).toBe(true);
            expect(defences.swing(GATE)).toBe(true);
            expect(defences.isShutGate(GATE)).toBe(false);
            // Swung out onto the next tiles east, as recorded
            expect(defences.swing({ x: 2671, y: 2593 })).toBe(true);
            expect(defences.isShutGate({ x: 2670, y: 2593 })).toBe(true);
        });

        it('has a gate that three blows destroy, which then moves no more', () => {
            expect([1, 2, 3, 4].map(() => defences.strike(GATE))).toEqual([true, true, true, false]);
            expect(defences.swing(GATE)).toBe(false);
        });

        it('stands until it is torn down, nearest first', () => {
            const [nearest] = defences.standing({ x: 2676, y: 2584 });
            expect(Math.max(Math.abs(nearest.x - 2676), Math.abs(nearest.y - 2584))).toBeLessThanOrEqual(1);
        });
    });
});
