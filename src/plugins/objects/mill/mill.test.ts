import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { createPlayerHarness } from '@engine/world/actor/player/utils/_testing';
import { FLOUR_BIN_CONFIG, action as pullLever } from './hopper-controls.plugin';
import { MILL_FLOUR, MILL_GRAIN, action as fillHopper } from './hopper.plugin';

/**
 * The mill in the order a player uses it: grain into the hopper upstairs, pull the lever, flour waits in the bin.
 */
describe('the mill', () => {
    const hopper = { objectId: 2714, x: 3166, y: 3307, level: 2 };
    const controls = { objectId: 2718, x: 3166, y: 3305, level: 2 };

    let harness: ReturnType<typeof createPlayerHarness>;

    const useGrainOnHopper = () =>
        fillHopper({
            player: harness.player,
            object: hopper,
            objectConfig: { name: 'Hopper' },
            item: { itemId: gameId('rs:grain'), amount: 1 },
            position: harness.player.position,
        } as unknown as ItemOnObjectAction);

    const operate = () =>
        pullLever({
            player: harness.player,
            object: controls,
            objectConfig: { name: 'Hopper controls' },
            position: harness.player.position,
            option: 'operate',
        } as unknown as ObjectInteractionAction);

    beforeEach(() => {
        harness = createPlayerHarness({ inventory: [gameId('rs:grain')] });
    });

    describe('grain used on the hopper', () => {
        beforeEach(async () => {
            useGrainOnHopper();
            await harness.advance(1);
        });

        it('takes the grain a tick later, and is heard then', () => {
            expect(harness.carried()).toEqual([]);
            expect(harness.player.playSound).toHaveBeenCalledWith(2576);
        });

        it('remembers the grain in the hopper', () => {
            expect(harness.player.savedMetadata[MILL_GRAIN]).toBe(1);
        });

        it('says so, and nothing of the lever', () => {
            expect((harness.player.sendMessage as jest.Mock).mock.calls).toEqual([['You put the grain in the hopper.']]);
        });

        it('leaves the player free to move on', () => {
            expect(harness.delayManager.isDelayed()).toBe(false);
        });
    });

    describe('grain used on a hopper that already holds some', () => {
        beforeEach(async () => {
            harness.player.savedMetadata[MILL_GRAIN] = 1;
            useGrainOnHopper();
            await harness.advance(1);
        });

        it('keeps the grain', () => {
            expect(harness.carried()).toEqual([gameId('rs:grain')]);
        });

        it('says so', () => {
            expect(harness.player.sendMessage).toHaveBeenCalledWith('There is already grain in the hopper.');
        });
    });

    describe('grain just tipped into the hopper', () => {
        it('is not heard before it is in', () => {
            useGrainOnHopper();
            expect(harness.player.playAnimation).toHaveBeenCalledWith(3572);
            expect(harness.player.playSound).not.toHaveBeenCalled();
        });
    });

    describe('the lever with grain in the hopper', () => {
        beforeEach(async () => {
            useGrainOnHopper();
            await harness.advance(1);
            // All on the tick it is pulled
            await operate();
        });

        it('is heard, and the millstones with it', () => {
            expect((harness.player.playSound as jest.Mock).mock.calls.slice(-3)).toEqual([[2400], [2579], [2400]]);
        });

        it('turns the grain into flour waiting in the bin', () => {
            expect(harness.player.savedMetadata[MILL_FLOUR]).toBe(1);
            expect(harness.player.savedMetadata[MILL_GRAIN]).toBe(0);
        });

        it('shows the flour in the bin', () => {
            expect(harness.player.outgoingPackets.updateClientConfig).toHaveBeenCalledWith(FLOUR_BIN_CONFIG, 1);
        });

        it('describes the grain sliding down', () => {
            expect(harness.player.sendMessage).toHaveBeenCalledWith('You operate the hopper. The grain slides down the chute.');
        });
    });

    describe('the lever with the bin nearly full', () => {
        const withFlour = async (flour: number) => {
            harness.player.savedMetadata[MILL_FLOUR] = flour;
            useGrainOnHopper();
            await harness.advance(1);
            operate();
            await harness.advance(1);
        };

        it('says so at thirty', async () => {
            await withFlour(29);
            expect(harness.player.savedMetadata[MILL_FLOUR]).toBe(30);
            expect(harness.player.sendMessage).toHaveBeenLastCalledWith('The flour bin downstairs is now full.');
        });

        it('takes no more, and keeps the grain in the hopper', async () => {
            await withFlour(30);
            expect(harness.player.savedMetadata[MILL_FLOUR]).toBe(30);
            expect(harness.player.savedMetadata[MILL_GRAIN]).toBe(1);
            expect(harness.player.sendMessage).toHaveBeenLastCalledWith('The flour bin downstairs is full, I should empty it first.');
        });
    });

    describe('the lever with an empty hopper', () => {
        beforeEach(async () => {
            operate();
            await harness.advance(1);
        });

        it('does nothing interesting', () => {
            expect(harness.player.sendMessage).toHaveBeenCalledWith('You operate the empty hopper. Nothing interesting happens.');
            expect(harness.player.savedMetadata[MILL_FLOUR]).toBeUndefined();
        });
    });
});
