import type { ActionHook } from './action-hook';
import { sortActionHooks } from './action-hook';

jest.mock('@engine/plugins/loader', () => ({ actionHookMap: {} }));

type NamedHook = ActionHook & { name: string };

const hook = (name: string, extra: Partial<ActionHook> = {}): NamedHook => ({
    type: 'button',
    name,
    ...extra,
});

describe('sortActionHooks', () => {
    describe('with quest-gated hooks among plain ones', () => {
        const sorted = sortActionHooks([
            hook('plain'),
            hook('quest', { questRequirement: { questId: 'rs:cooks_assistant' } }),
            hook('other plain'),
        ]);

        it('should put the quest-gated hook first', () => {
            expect(sorted.map(h => (h as NamedHook).name)).toEqual(['quest', 'plain', 'other plain']);
        });
    });

    describe('with priorities', () => {
        const sorted = sortActionHooks([hook('low', { priority: 1 }), hook('none'), hook('high', { priority: 10 })]);

        it('should run the highest priority first and treat a missing priority as zero', () => {
            expect(sorted.map(h => (h as NamedHook).name)).toEqual(['high', 'low', 'none']);
        });
    });

    describe('with equal hooks', () => {
        const input = [hook('first'), hook('second'), hook('third')];
        const sorted = sortActionHooks(input);

        it('should keep the registration order', () => {
            expect(sorted.map(h => (h as NamedHook).name)).toEqual(['first', 'second', 'third']);
        });

        it('should not sort the list in place', () => {
            expect(input).not.toBe(sorted);
        });
    });
});
