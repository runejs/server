import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { createPlayerHarness } from '@engine/world/actor/player/utils/_testing';
import { dealDamage } from '@plugins/combat/core/hits';
import { pickNettles } from './nettles.plugin';

jest.mock('@engine/config/config-handler', () => ({
    ...jest.requireActual('@engine/config/config-handler'),
    findItem: (itemId: number) => ({ gameId: itemId, name: itemId === 1059 ? 'Leather gloves' : 'Leather vambraces' }),
}));
jest.mock('@plugins/combat/core/hits', () => ({ dealDamage: jest.fn() }));

describe('nettles', () => {
    const pick = (hands: string | null) => {
        const harness = createPlayerHarness();
        Object.assign(harness.player, { getEquippedItem: () => (hands ? { itemId: gameId(hands), amount: 1 } : null) });
        void pickNettles({
            player: harness.player,
            object: { objectId: 1181, x: 3125, y: 3237, level: 0 },
        } as unknown as ObjectInteractionAction);
        return harness;
    };

    beforeEach(() => jest.mocked(dealDamage).mockClear());

    it('are picked in gloves, two ticks on', async () => {
        const harness = pick('rs:leather_gloves');
        expect(harness.player.playAnimation).toHaveBeenCalledWith(827);
        await harness.advance(1);
        expect(harness.carried()).toEqual([]);
        await harness.advance(1);
        expect(harness.carried()).toEqual([gameId('rs:nettles')]);
        expect(dealDamage).not.toHaveBeenCalled();
    });

    it.each([[null], ['rs:leather_vambraces']])('sting hands in %s, for two at most, with a green splat', async hands => {
        const harness = pick(hands);
        await harness.advance(3);
        expect(harness.carried()).toEqual([]);
        const [[, hit]] = jest.mocked(dealDamage).mock.calls;
        expect(hit.damage).toBeLessThanOrEqual(2);
        expect(hit.kind).toBe('poison');
        expect(harness.player.sendMessage).toHaveBeenCalledWith('You have been stung by the nettles!');
    });
});
