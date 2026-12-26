// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import { Position } from '@engine/world/position';
import { roadOf } from './points';
import type { MineState } from './stages';

/** The levers that are over, by their letters on the board. */
const roadWith = (over: string): string => {
    const state = Object.fromEntries([...over].map(letter => [`lever${letter}`, true])) as unknown as MineState;
    const { ends } = roadOf(state);
    return ends instanceof Position ? `sinks at ${ends.x},${ends.y}` : ends;
};

describe('the points of the mine', () => {
    it('send the cart to the far side as recorded: OSRS 1768, tick 5353', () => {
        expect(roadWith('BAEI')).toBe('there');
    });

    it('ask nothing of E, I and K on the right road, and everything of the others', () => {
        for (const idle of ['E', 'I', 'K', 'EIK']) {
            expect(roadWith(`AB${idle}`)).toBe('there');
        }
        for (const wrong of ['A', 'B', 'ABC', 'ABD', 'ABJ']) {
            expect(roadWith(wrong)).not.toBe('there');
        }
    });

    it('sink it in five places, or bring it back', () => {
        const letters = 'ABCDEIJK';
        const ends = new Set(
            Array.from({ length: 1 << letters.length }, (_, bits) => roadWith([...letters].filter((_, i) => (bits >> i) & 1).join(''))),
        );
        expect([...ends].sort()).toEqual([
            'back',
            'sinks at 2787,4539',
            'sinks at 2789,4527',
            'sinks at 2790,4522',
            'sinks at 2790,4524',
            'sinks at 2791,4530',
            'there',
        ]);
    });
});
