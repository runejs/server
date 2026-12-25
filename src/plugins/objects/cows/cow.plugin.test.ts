import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { createPlayerHarness } from '@engine/world/actor/player/utils/_testing';
import { actionInteract } from './cow.plugin';

/** Milking as OSRS recording 3179 has it: the first bucket two ticks after the click, each other eight after the last. */
describe('milking a dairy cow', () => {
    const BUCKET = gameId('rs:bucket');
    const MILK = gameId('rs:bucket_of_milk');

    let harness: ReturnType<typeof createPlayerHarness>;

    /** The click comes between two ticks and is played in the coming one: from that one the ticks below are counted. */
    const milk = async (buckets: number) => {
        harness = createPlayerHarness({ inventory: Array(buckets).fill(BUCKET) });
        Object.assign(harness.player.inventory, { has: (id: number) => harness.carried().includes(id) });
        void actionInteract({ player: harness.player, position: harness.player.position } as unknown as ObjectInteractionAction);
        await harness.advance(1);
    };
    const milked = () => harness.carried().filter(id => id === MILK).length;

    it('takes two ticks for the first bucket, animation, sound and line with the milk', async () => {
        await milk(1);
        await harness.advance(1);
        expect(milked()).toBe(0);
        expect(harness.player.playAnimation).not.toHaveBeenCalled();
        await harness.advance(1);
        expect(milked()).toBe(1);
        expect(harness.player.playAnimation).toHaveBeenCalledWith(2305);
        expect(harness.player.playSound).toHaveBeenCalledWith(372);
        expect(harness.player.sendMessage).toHaveBeenCalledWith('You milk the cow.');
    });

    it('goes on to the next bucket eight ticks later, and no further than there are buckets', async () => {
        await milk(2);
        await harness.advance(9);
        expect(milked()).toBe(1);
        await harness.advance(1);
        expect(harness.carried()).toEqual([MILK, MILK]);
        await harness.advance(20);
        expect(harness.player.sendMessage).toHaveBeenCalledTimes(2);
    });

    it('is over when the player walks off', async () => {
        await milk(2);
        await harness.advance(3);
        harness.walkAway();
        await harness.advance(20);
        expect(harness.carried().sort()).toEqual([BUCKET, MILK].sort());
    });
});
