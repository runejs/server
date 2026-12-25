import type { SpawnedItemInteractionAction } from '@engine/action/pipe/spawned-item-interaction.action';
import type { ItemDetails } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import { createPlayerHarness } from '@engine/world/actor/player/utils/_testing';
import type { WorldItem } from '@engine/world/items/world-item';
import { Position } from '@engine/world/position';
import { handler } from './pickup-item.plugin';

/** A thing on the floor comes at once; one on a table a tick after the pose is dropped, with the hand and the sound (OSRS 3128 t1049). */
describe('taking an item', () => {
    const SHEARS = gameId('rs:shears');
    const HERE = new Position(3222, 3218, 0);
    const BESIDE = new Position(3223, 3218, 0);
    const REACH_OUT = 832;

    let harness: ReturnType<typeof createPlayerHarness>;
    let freeSlot: number;
    let item: WorldItem;

    const player = () => harness.player as unknown as Record<string, jest.Mock>;
    const added = jest.fn();

    /** Clicked in the player's own turn, as the walk there ends. */
    const takeIt = (at: Position) => {
        harness = createPlayerHarness();
        added.mockReset().mockReturnValue({ slot: 0, item: { itemId: SHEARS, amount: 1 } });
        freeSlot = 0;
        Object.assign(harness.player, {
            position: HERE,
            inventory: { getFirstOpenSlot: () => freeSlot, add: added },
            outgoingPackets: { sendUpdateSingleWidgetItem: jest.fn() },
        });
        const instance = { despawnWorldItem: jest.fn(() => Object.assign(item, { removed: true })) };
        item = { itemId: SHEARS, amount: 1, position: at, instance } as unknown as WorldItem;
        return harness.advance(1, () => {
            void handler({ player: harness.player, worldItem: item, itemDetails: {} as ItemDetails } as SpawnedItemInteractionAction);
        });
    };

    it('comes at once from the floor, without a gesture', async () => {
        await takeIt(HERE);
        expect(added).toHaveBeenCalledTimes(1);
        expect(player().playSound).toHaveBeenCalledTimes(1);
        expect(player().playAnimation).not.toHaveBeenCalled();
    });

    it('comes a tick later from a table, with the hand and the sound', async () => {
        await takeIt(BESIDE);
        expect(player().stopAnimation).toHaveBeenCalledTimes(1);
        expect([added.mock.calls.length, player().playAnimation.mock.calls.length, player().playSound.mock.calls.length]).toEqual([
            0, 0, 0,
        ]);
        await harness.advance(1);
        expect(player().playAnimation.mock.calls).toEqual([[REACH_OUT]]);
        expect(added).toHaveBeenCalledTimes(1);
        expect(player().playSound).toHaveBeenCalledTimes(1);
    });

    it('is not taken twice when somebody is quicker', async () => {
        await takeIt(BESIDE);
        Object.assign(item, { removed: true });
        await harness.advance(1);
        expect(added).not.toHaveBeenCalled();
        expect(player().playAnimation).not.toHaveBeenCalled();
    });

    it('stays on the table when the pack has filled meanwhile', async () => {
        await takeIt(BESIDE);
        freeSlot = -1;
        await harness.advance(1);
        expect(added).not.toHaveBeenCalled();
        expect(item.removed).toBeUndefined();
        expect(player().sendMessage).toHaveBeenCalledWith("You don't have enough inventory space to hold that item.");
    });
});
