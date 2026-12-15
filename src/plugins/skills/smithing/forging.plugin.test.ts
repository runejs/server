import { createPlayerHarness } from '@engine/world/actor/player/utils/_testing';
import { FORGE_CYCLE_TICKS, forge } from './forging.plugin';
import type { Smithable } from './forging-types';
import { gameId } from '@engine/config/item-keys';

jest.mock('@engine/config/config-handler', () => ({
    findItem: () => ({ name: 'Bronze dagger' }),
    widgets: { inventory: 149, anvil: { widgetId: 312 } },
}));

const BRONZE_DAGGER: Smithable = {
    item: { itemId: 1205, amount: 1 },
    level: 1,
    experience: 12.5,
    ingredient: { itemId: gameId('rs:bronze_bar'), amount: 1 },
};

/**
 * A player at the anvil with `bars` bronze bars.
 */
const createSmith = (bars: number) => {
    const harness = createPlayerHarness({ inventory: new Array(bars).fill(gameId('rs:bronze_bar')) });
    const inventory = harness.carried();
    Object.assign(harness.player, {
        inventory: {
            findAll: (itemId: number) => inventory.filter(id => id === itemId),
            removeFirst: (itemId: number) => inventory.splice(inventory.indexOf(itemId), 1),
            add: (item: { itemId: number }) => inventory.push(item.itemId),
        },
        outgoingPackets: { sendUpdateAllWidgetItems: jest.fn() },
    });
    const daggers = () => inventory.filter(id => id === BRONZE_DAGGER.item.itemId).length;
    return { ...harness, daggers };
};

describe('forging bronze daggers', () => {
    let smith: ReturnType<typeof createSmith>;

    describe('five with bars for five', () => {
        beforeEach(() => {
            smith = createSmith(5);
            forge(smith.player, BRONZE_DAGGER, 5);
        });

        it('makes the first dagger at once', () => {
            expect(smith.daggers()).toBe(1);
        });

        it('makes the next four ticks later', async () => {
            await smith.advance(FORGE_CYCLE_TICKS - 1);
            expect(smith.daggers()).toBe(1);

            await smith.advance(1);
            expect(smith.daggers()).toBe(2);
        });

        it('swings the hammer for each', async () => {
            await smith.advance(FORGE_CYCLE_TICKS * 4);

            expect(smith.daggers()).toBe(5);
            expect(smith.player.playAnimation).toHaveBeenCalledTimes(5);
        });

        it('stops when the player walks away', async () => {
            smith.walkAway();
            await smith.advance(FORGE_CYCLE_TICKS * 4);

            expect(smith.daggers()).toBe(1);
        });
    });

    describe('five with bars for two', () => {
        it('makes the two it can', async () => {
            smith = createSmith(2);
            forge(smith.player, BRONZE_DAGGER, 5);
            await smith.advance(FORGE_CYCLE_TICKS * 4);

            expect(smith.daggers()).toBe(2);
        });
    });
});
