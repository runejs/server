import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import * as rng from '@engine/util/rng';
import { createPlayerHarness } from '@engine/world/actor/player/utils/_testing';
import { Position } from '@engine/world/position';
import toys from './toys.plugin';

jest.mock('@engine/config/config-handler', () => ({ widgets: { inventory: { widgetId: 149, containerId: 0 } } }));

const PLATE = 4613;
const SPIN = 1902;
const AT = new Position(3080, 3245, 0);

/** The plate spun, with these rolls: what the player does, by the tick from the first spin, and what they are left with. */
const spinWith = async (...rolls: number[]) => {
    const roll = jest.spyOn(rng, 'randomBetween');
    for (const rolled of rolls) {
        roll.mockReturnValueOnce(rolled);
    }
    const { player, advance } = createPlayerHarness();
    const items: ({ itemId: number; amount: number } | null)[] = [null, { itemId: PLATE, amount: 1 }];
    const seen: [tick: number, animation: number][] = [];
    let tick = 0;
    const spawnWorldItem = jest.fn();
    Object.assign(player, {
        position: AT,
        instance: { spawnWorldItem },
        inventory: {
            items,
            remove: (slot: number) => {
                items[slot] = null;
            },
        },
        playAnimation: (animation: number) => seen.push([tick, animation]),
    });
    const hooks = toys.hooks as unknown as { options: string; handler: (action: ItemInteractionAction) => void }[];
    const { handler } = hooks.find(({ options }) => options === 'spin')!;
    await advance(1, () => handler({ player, itemId: PLATE, itemSlot: 1 } as unknown as ItemInteractionAction));
    for (tick = 1; tick <= 30; tick++) {
        await advance(1);
    }
    return { seen, held: items[1], spawnWorldItem, player };
};

afterEach(() => jest.restoreAllMocks());

describe('the spinning plate', () => {
    it('is spun eleven times, put down and cheered, on the ticks of OSRS recording 3200', async () => {
        const { seen, held, spawnWorldItem } = await spinWith(4);
        expect(seen).toEqual([...Array.from({ length: 11 }, (_, spin) => [spin * 2, SPIN]), [22, 1904], [25, 862]]);
        expect(held).toEqual({ itemId: PLATE, amount: 1 });
        expect(spawnWorldItem).not.toHaveBeenCalled();
    });

    it("falls three times in four, whole and at the player's feet, to tears", async () => {
        for (const fall of [1, 2, 3]) {
            const { seen, held, spawnWorldItem, player } = await spinWith(fall, 2);
            expect(seen).toEqual([
                [0, SPIN],
                [2, SPIN],
                [4, 1906],
                [7, 860],
            ]);
            expect(held).toBeNull();
            expect(spawnWorldItem.mock.calls).toEqual([[PLATE, AT, { owner: player, expires: 300 }]]);
        }
        expect(rng.randomBetween).toHaveBeenCalledWith(1, 4);
    });
});
