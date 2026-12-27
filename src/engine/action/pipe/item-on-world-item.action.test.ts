import { actionHookMap } from '@engine/plugins/loader';
import type { Player } from '@engine/world/actor/player/player';
import type { WorldItem } from '@engine/world/items/world-item';
import { Position } from '@engine/world/position';
import pipe from './item-on-world-item.action';

jest.mock('@engine/config/config-handler', () => ({ findItem: () => null }));
jest.mock('@engine/plugins/loader', () => ({ actionHookMap: {}, questMap: {} }));
jest.mock('@engine/action/unhandled', () => ({ reportUnhandled: jest.fn(), itemKey: String, itemName: String }));
jest.mock('@engine/world', () => ({ activeWorld: {} }));

const [WATER, COG] = [1929, 21];

describe('something carried, used on what lies on the ground', () => {
    const water = { itemId: WATER, amount: 1 };
    const cog = { itemId: COG, position: new Position(3200, 3205, 0) } as WorldItem;
    let ran: number;
    let arrives: (() => unknown) | null;
    const player = {
        metadata: {},
        quests: [],
        delayManager: { isDelayed: () => false },
        inventory: { items: [water] as (typeof water | null)[] },
        interact: ({ run }: { run: () => unknown }) => {
            arrives = run;
        },
    };
    const uses = (walkTo?: boolean) => {
        const hook = { items: [{ item: WATER, worldItem: COG }], walkTo, handler: () => void ran++ };
        actionHookMap.item_on_world_item = [hook] as never;
        return pipe[1](player as unknown as Player, water, cog, 149, 0, 0);
    };

    beforeEach(() => {
        ran = 0;
        arrives = null;
        player.inventory.items = [water];
    });

    it('is walked to first where the hook asks for it', () => {
        expect(uses(true)).toBeNull();
        expect(ran).toBe(0);
        arrives?.();
        expect(ran).toBe(1);
    });

    it('comes to nothing when it is no longer carried by then', () => {
        uses(true);
        player.inventory.items = [null];
        arrives?.();
        expect(ran).toBe(0);
    });

    it('is done where they stand without it', () => {
        expect(uses()).toMatchObject({ hooks: [{ walkTo: undefined }] });
        expect(arrives).toBeNull();
    });
});
