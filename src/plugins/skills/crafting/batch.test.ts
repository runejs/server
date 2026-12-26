import type { Player } from '@engine/world/actor/player/player';
import { makeInBatches } from './batch';

/** What a batch says when it runs out. */
describe('a batch', () => {
    const player = { tickQueue: { requestTicks: () => Promise.resolve() } } as unknown as Player;
    const batchOf = (materials: number) => {
        const ranOut = jest.fn();
        const make = jest.fn(() => materials-- > 0);
        return { batch: { ready: () => materials > 0, start: jest.fn(), make, ranOut }, ranOut, make };
    };

    it.each([
        ['says so when it runs out before the number asked for', 2, 5, 2, 1],
        ['says nothing when it made all that was asked for', 3, 3, 3, 0],
        ['says nothing of having nothing to begin with', 0, 5, 0, 0],
    ])('%s', async (_, materials, asked, made, said) => {
        const { batch, ranOut, make } = batchOf(materials);
        await makeInBatches(player, asked, batch);
        expect([make.mock.calls.length, ranOut.mock.calls.length]).toEqual([made, said]);
    });
});
