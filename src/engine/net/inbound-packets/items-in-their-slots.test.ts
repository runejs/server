import type { Player } from '@engine/world/actor/player/player';
import { ItemContainer } from '@engine/world/items/item-container';
import { ByteBuffer } from '@runejs/common';
import dropItem from './drop-item.packet';
import itemClicks from './item-interaction.packet';
import itemSwap from './item-swap.packet';

const PACK = { widgetId: 149, containerId: 0 };
const BANK = { widgetId: 12, containerId: 89 };
const WORN = { widgetId: 387, containerId: 25 };
jest.mock('@engine/config/config-handler', () => ({
    findItem: () => null,
    widgets: {
        inventory: { widgetId: 149, containerId: 0 },
        equipment: { widgetId: 387, containerId: 25 },
        equipmentStats: { widgetId: 465, containerId: 103 },
    },
}));
jest.mock('@engine/world/items/item', () => ({ getItemOption: () => 'open' }));

const BOX = 6199;
const COINS = 995;

/** As the client writes the first option of a thing in the pack (240), and the last (29). */
const first = (itemId: number, slot: number, { widgetId, containerId } = PACK): ByteBuffer => {
    const buffer = new ByteBuffer(8);
    buffer.put(slot, 'short', 'le');
    buffer.put(itemId, 'short', 'le');
    buffer.put(containerId, 'short', 'le');
    buffer.put(widgetId, 'short');
    return buffer;
};
const last = (itemId: number, slot: number): ByteBuffer => {
    const buffer = new ByteBuffer(8);
    buffer.put(PACK.widgetId, 'short', 'le');
    buffer.put(PACK.containerId, 'short', 'le');
    buffer.put(slot, 'short');
    buffer.put(itemId, 'short', 'le');
    return buffer;
};

describe('a click on a thing in the pack', () => {
    const FIRST = 240;
    const LAST = 29;
    const sent = { [FIRST]: itemClicks.find(({ opcode }) => opcode === FIRST)!, [LAST]: dropItem };
    let inventory: ItemContainer;
    const worn = new ItemContainer(14);
    let call: jest.Mock;
    let isHeld: boolean;
    const holdsHands = () => isHeld;
    const clicks = (opcode: typeof FIRST | typeof LAST, buffer: ByteBuffer): void => {
        buffer.readerIndex = 0;
        const player = {
            inventory,
            equipment: worn,
            begins: () => undefined,
            actionPipeline: { call },
            delayManager: { holdsHands },
        } as unknown as Player;
        sent[opcode].handler(player, { packetId: opcode, packetSize: 8, buffer });
    };

    beforeEach(() => {
        isHeld = false;
        inventory = new ItemContainer(28);
        inventory.set(3, { itemId: BOX, amount: 1 }, false);
        // The box is used up by whoever answers, and coins lie in its place
        call = jest.fn(() => inventory.set(3, { itemId: COINS, amount: 500 }, false));
    });

    it.each([
        ['its first option', FIRST, first],
        ['its last', LAST, last],
    ] as const)('is answered once by %s, however often it is clicked in the tick', (_, opcode, click) => {
        clicks(opcode, click(BOX, 3));
        clicks(opcode, click(BOX, 3));
        clicks(opcode, click(BOX, 3));
        expect(call).toHaveBeenCalledTimes(1);
        expect(call).toHaveBeenCalledWith('item_interaction', expect.anything(), BOX, 3, PACK.widgetId, PACK.containerId, 'open');
    });

    it('is not answered for a thing that is not there, or in no slot at all', () => {
        clicks(FIRST, first(BOX, 4));
        clicks(LAST, last(BOX, 4));
        clicks(FIRST, first(BOX, 400));
        expect(call).not.toHaveBeenCalled();
    });

    it('is not answered while a script holds the player, and is again once it lets go', () => {
        isHeld = true;
        clicks(FIRST, first(BOX, 3));
        clicks(LAST, last(BOX, 3));
        expect(call).not.toHaveBeenCalled();
        isHeld = false;
        clicks(FIRST, first(BOX, 3));
        expect(call).toHaveBeenCalledTimes(1);
    });

    it('is not dragged while a script holds the player, whose client is told that it lies where it did', () => {
        const sendUpdateSingleWidgetItem = jest.fn();
        const drags = (): void => {
            const buffer = new ByteBuffer(9);
            buffer.put(0);
            buffer.put(3, 'short');
            buffer.put(5, 'short', 'le');
            buffer.put(PACK.containerId, 'short');
            buffer.put(PACK.widgetId, 'short');
            buffer.readerIndex = 0;
            const player = {
                inventory,
                interrupt: () => undefined,
                actionPipeline: { call },
                outgoingPackets: { sendUpdateSingleWidgetItem },
                delayManager: { holdsHands },
            } as unknown as Player;
            itemSwap.handler(player, { packetId: itemSwap.opcode, packetSize: 9, buffer });
        };
        isHeld = true;
        drags();
        expect(call).not.toHaveBeenCalled();
        expect(sendUpdateSingleWidgetItem.mock.calls).toEqual([
            [PACK, 3, { itemId: BOX, amount: 1 }],
            [PACK, 5, null],
        ]);
        isHeld = false;
        drags();
        expect(call).toHaveBeenCalledWith('item_swap', expect.anything(), 3, 5, PACK);
    });

    it("is left to whoever answers in another window, whose things are not the pack's", () => {
        clicks(FIRST, first(COINS, 0, BANK));
        expect(call).toHaveBeenCalledTimes(1);
    });
});
