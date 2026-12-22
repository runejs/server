import type { ActionHook } from './action-hook';
import { PASS, runHooks, sortActionHooks } from './action-hook';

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

describe('runHooks', () => {
    const run = async (...hooks: [name: string, answer: unknown, mayPass?: boolean][]): Promise<string[]> => {
        const ran: string[] = [];
        const answer = (name: string, given: unknown) => async (): Promise<unknown> => {
            ran.push(name);
            return given;
        };
        await Promise.all(
            runHooks(
                hooks.map(([name, given, mayPass]) => ({ type: 'object_interaction' as const, mayPass, handler: answer(name, given) })),
                {},
            ),
        );
        return ran;
    };

    it('runs hooks side by side where none may pass', async () => {
        expect(await run(['one', undefined], ['two', undefined])).toEqual(['one', 'two']);
    });

    it('stops at one that may pass and does not', async () => {
        expect(await run(['island', undefined, true], ['everywhere', undefined])).toEqual(['island']);
    });

    it('goes on past those that pass', async () => {
        expect(await run(['island', PASS, true], ['quest', PASS, true], ['everywhere', undefined], ['log', undefined])).toEqual([
            'island',
            'quest',
            'everywhere',
            'log',
        ]);
    });

    it('hands a failing handler on to whoever waits for them', async () => {
        const failing = { type: 'object_interaction' as const, mayPass: true, handler: () => Promise.reject('Actor destroyed') };
        await expect(Promise.all(runHooks([failing], {}))).rejects.toBe('Actor destroyed');
    });
});
