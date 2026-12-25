import type { InteractionRequest } from '@engine/world/actor/interaction';
import type { Player } from '@engine/world/actor/player/player';
import { NOTHING_INTERESTING, endsInNothing, nothingCameOfIt, nothingInteresting } from './nothing-interesting';
import { unhandledActions } from './unhandled';

describe('a click nothing answers', () => {
    const target = { kind: 'position', position: {} } as unknown as InteractionRequest['target'];

    it('is in the catalogue at once, and told only on arrival, a tick after a last step', () => {
        const asked: InteractionRequest[] = [];
        const said: string[] = [];
        const player = {
            username: 'ann',
            interact: (request: InteractionRequest) => asked.push(request),
            sendMessage: (line: string) => said.push(line),
        } as unknown as Player;
        nothingInteresting(player, target, { kind: 'object', target: 'a wall nobody minds', name: 'Wall', option: 'lean' });

        expect(unhandledActions.ranked(1000).some(({ target }) => target === 'a wall nobody minds')).toBe(true);
        expect(said).toEqual([]);
        expect(asked).toHaveLength(1);
        expect(asked[0]).toMatchObject({ target, arriveDelay: true });
        expect(asked[0].run()).toBeUndefined();
        expect(said).toEqual([NOTHING_INTERESTING]);
    });

    it('is told from a walk that ends in something', () => {
        const walks: InteractionRequest[] = [];
        const player = { username: 'ann', interact: (request: InteractionRequest) => walks.push(request) } as unknown as Player;
        nothingInteresting(player, target, { kind: 'npc', target: 'rs:hans', name: 'Hans', option: 'tickle' });
        expect(endsInNothing(walks[0])).toBe(true);
        expect(endsInNothing({ target, run: () => undefined })).toBe(false);
    });

    it.each([
        ['at once by one who stood there', false, 0],
        ['a tick later by one whom a step has just brought', true, 1],
    ])('is heard %s, when everybody who could have answered let it pass', async (_, stepped, ticks) => {
        const waited: number[] = [];
        const said: string[] = [];
        const player = {
            username: 'ann',
            tickQueue: { currentTick: 100 },
            interaction: { movedSince: (tick: number) => stepped && tick <= 100 },
            delayManager: { applyDelay: async (delay: number) => waited.push(delay) },
            sendMessage: (line: string) => said.push(line),
        } as unknown as Player;
        await nothingCameOfIt(player, { kind: 'npc', target: 'rs:hans', name: 'Hans', option: 'tickle' });
        expect(waited).toEqual(ticks ? [ticks] : []);
        expect(said).toEqual([NOTHING_INTERESTING]);
    });
});
