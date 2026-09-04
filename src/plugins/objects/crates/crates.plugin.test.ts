import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { createPlayerHarness } from '@engine/world/actor/player/utils/_testing';
import { itemIds } from '@engine/world/config/item-ids';
import { action } from './crates.plugin';

jest.mock('@engine/config/config-handler', () => ({
    findItem: (itemId: number) => ({ gameId: itemId, name: 'Onion' }),
}));

jest.mock('@engine/util/rng', () => ({ random: () => 0 }));

describe('searching a crate', () => {
    const crate = { objectId: 366, x: 3223, y: 3286, level: 0 };

    let harness: ReturnType<typeof createPlayerHarness>;

    beforeEach(async () => {
        harness = createPlayerHarness();
        action({
            player: harness.player,
            object: crate,
            objectConfig: { name: 'Crate' },
            position: harness.player.position,
            option: 'search',
        } as unknown as ObjectInteractionAction);
        await harness.advance(1);
    });

    it('turns up a vegetable a tick later', () => {
        expect(harness.carried()).toEqual([itemIds.onion]);
    });

    it('empties the crate for a minute', () => {
        expect(harness.player.instance.hideGameObjectTemporarily).toHaveBeenCalledWith(crate, 60);
    });

    it('leaves the player free again', () => {
        expect(harness.delayManager.isDelayed()).toBe(false);
    });
});
