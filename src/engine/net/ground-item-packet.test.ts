import { OutboundPacketHandler } from '@engine/net/outbound-packet-handler';
import type { Player } from '@engine/world/actor/player/player';
import type { WorldItem } from '@engine/world/items/world-item';
import type { Chunk } from '@engine/world/map/chunk';
import { Position } from '@engine/world/position';
import { logger } from '@runejs/common';

describe('a pile on the ground', () => {
    const COINS = 995;
    const pile = (amount: number) => ({ itemId: COINS, amount, position: new Position(3200, 3200, 0) }) as WorldItem;
    const handler = (): OutboundPacketHandler => {
        const player = { socket: { destroyed: false }, outCipher: null, lastMapRegionUpdatePosition: new Position(3200, 3200, 0) };
        return new OutboundPacketHandler(player as unknown as Player);
    };
    const sent = (told: OutboundPacketHandler, opcode: number): Buffer =>
        (told as unknown as { packetQueue: Buffer[] }).packetQueue.find(([first]) => first === opcode)!;
    /** What the client reads: the item in two bytes, the amount in two and the place on the chunk in one, last of all in either packet. */
    const read = (packet: Buffer): [itemId: number, amount: number] => [
        packet.readUInt16LE(packet.length - 5),
        packet.readUInt16BE(packet.length - 3),
    ];
    const DROPPED = 175;
    const OF_A_CHUNK = 63;
    let failed: jest.SpyInstance;

    beforeEach(() => {
        failed = jest.spyOn(logger, 'error').mockImplementation(() => undefined as never);
    });
    afterEach(() => jest.restoreAllMocks());

    it.each([
        [1, 1],
        [65_535, 65_535],
        [65_536, 65_535],
        [100_000, 65_535],
        [2_147_483_647, 65_535],
    ])('of %i is shown as one of %i, dropped in view or come upon', (amount, shown) => {
        const dropped = handler();
        dropped.setWorldItem(pile(amount), new Position(3200, 3200, 0));
        expect(read(sent(dropped, DROPPED))).toEqual([COINS, shown]);

        const comeUpon = handler();
        const chunk = { position: new Position(3200 / 8 - 6, 3200 / 8 - 6, 0) } as unknown as Chunk;
        comeUpon.updateChunk(chunk, [{ type: 'ADD', worldItem: pile(amount) }]);
        expect(read(sent(comeUpon, OF_A_CHUNK))).toEqual([COINS, shown]);
        expect(failed).not.toHaveBeenCalled();
    });
});
