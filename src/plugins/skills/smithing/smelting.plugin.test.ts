import { createPlayerHarness } from '@engine/world/actor/player/utils/_testing';
import { itemIds } from '@engine/world/config/item-ids';
import { SMELT_CYCLE_TICKS, smelt } from './smelting.plugin';
import type { Smeltable } from './smelting-types';

jest.mock('@engine/config/config-handler', () => ({
    ...jest.requireActual('@engine/config/config-handler'),
    findItem: () => ({ name: 'Bronze bar' }),
}));

const BRONZE: Smeltable = {
    takesInput: false,
    count: 1,
    bar: {
        barId: itemIds.bars.bronze,
        requiredLevel: 1,
        ingredients: [
            { itemId: itemIds.ores.copper, amount: 1 },
            { itemId: itemIds.ores.tin, amount: 1 },
        ],
        experience: 6.2,
    },
};

/**
 * A player at the furnace with ore for `sets` bronze bars.
 */
const createSmelter = (sets: number) => {
    const harness = createPlayerHarness({ inventory: new Array(sets).fill([itemIds.ores.copper, itemIds.ores.tin]).flat() });
    Object.assign(harness.player, {
        inventory: {
            findIndex: (item: { itemId: number }) => harness.carried().indexOf(item.itemId),
            amountInStack: () => 1,
        },
        outgoingPackets: { playSound: jest.fn() },
    });
    Object.assign(harness.player.skills, { hasLevel: () => true });
    const bars = () => harness.carried().filter(itemId => itemId === itemIds.bars.bronze).length;
    return { ...harness, bars };
};

describe('smelting bronze', () => {
    let smelter: ReturnType<typeof createSmelter>;

    describe('three bars with ore for three', () => {
        beforeEach(() => {
            smelter = createSmelter(3);
            smelt(smelter.player, BRONZE, 3);
        });

        it('makes the first bar at once', () => {
            expect(smelter.bars()).toBe(1);
        });

        it('makes the next bar three ticks later', async () => {
            await smelter.advance(SMELT_CYCLE_TICKS - 1);
            expect(smelter.bars()).toBe(1);

            await smelter.advance(1);
            expect(smelter.bars()).toBe(2);
        });

        it('makes all three given enough ticks', async () => {
            await smelter.advance(SMELT_CYCLE_TICKS * 2);

            expect(smelter.bars()).toBe(3);
            expect(smelter.player.skills.addExp).toHaveBeenCalledTimes(3);
        });

        it('stops when the player walks away', async () => {
            await smelter.advance(1);
            smelter.walkAway();
            await smelter.advance(SMELT_CYCLE_TICKS * 2);

            expect(smelter.bars()).toBe(1);
        });
    });

    describe('three bars with ore for one', () => {
        beforeEach(async () => {
            smelter = createSmelter(1);
            smelt(smelter.player, BRONZE, 3);
            await smelter.advance(SMELT_CYCLE_TICKS);
        });

        it('makes the one it can', () => {
            expect(smelter.bars()).toBe(1);
        });

        it('says the ore has run out', () => {
            expect(smelter.player.sendMessage).toHaveBeenCalledWith("You don't have enough bronze bar.", true);
        });
    });
});
