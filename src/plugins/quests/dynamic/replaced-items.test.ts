import { owedSwaps } from './replaced-items';
import type { Condition, Saga } from './schema';
import { DynamicQuest } from './store';

const saga = {
    id: 'dq:test_grail',
    items: [
        {
            id: 'cup',
            clone: 'rs:bucket',
            name: "Bedwyr's cup",
            replaces: { item: 'rs:bucket', acts: [1, 2], when: [{ flag: 'got_cup' }] },
            as: 'the cup',
        },
        { id: 'ring', clone: 'rs:bucket', as: 'a ring with nothing to replace' },
    ],
} as unknown as Saga;

const quest = new DynamicQuest(saga, []);
const view = (overrides: Partial<Parameters<typeof owedSwaps>[1]> = {}, held: Record<string, number> = { 'rs:bucket': 1 }) => ({
    state: { act: 1, flags: ['got_cup'], journal: [] },
    complete: false,
    holds: (key: string) => held[key] ?? 0,
    holdsCondition: (condition: Condition) => !('flag' in condition) || condition.flag === 'got_cup',
    considered: [],
    ...overrides,
});

describe('swapping an ordinary item the quest used to give for its own', () => {
    it('swaps one when the player was given it and should still hold it', () => {
        expect(owedSwaps(quest, view())).toEqual({
            swaps: [{ own: 'dq:test_grail/cup', ordinary: 'rs:bucket' }],
            considered: ['dq:test_grail/cup'],
        });
    });

    it('swaps nothing outside the acts, without the flags, after the quest, or when the player already has its own', () => {
        expect(owedSwaps(quest, view({ state: { act: 3, flags: ['got_cup'], journal: [] } })).swaps).toEqual([]);
        expect(owedSwaps(quest, view({ holdsCondition: () => false })).swaps).toEqual([]);
        expect(owedSwaps(quest, view({ complete: true })).swaps).toEqual([]);
        expect(owedSwaps(quest, view({}, { 'rs:bucket': 1, 'dq:test_grail/cup': 1 })).swaps).toEqual([]);
        expect(owedSwaps(quest, view({}, {})).swaps).toEqual([]);
    });

    it('looks once per player: what was not owed at the first look is never swapped later', () => {
        const first = owedSwaps(quest, view({ state: { act: 3, flags: ['got_cup'], journal: [] } }));
        expect(first.considered).toEqual(['dq:test_grail/cup']);
        expect(owedSwaps(quest, view({ considered: first.considered })).swaps).toEqual([]);
    });
});
