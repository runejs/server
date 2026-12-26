import { OutboundPacketHandler } from '@engine/net/outbound-packet-handler';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { logger } from '@runejs/common';

describe('the packet of a sound at a tile', () => {
    /** What the client reads of the sound: its number, how far it is heard, how often it plays and how late it begins. */
    const heard = (radius: number, delay: number, id = 1661): number[] => {
        const player = { socket: { destroyed: false }, outCipher: null, lastMapRegionUpdatePosition: new Position(3200, 3200, 0) };
        const handler = new OutboundPacketHandler(player as unknown as Player);
        handler.playSoundAtPosition(id, 3200, 3200, 1, radius, delay);
        const packet = (handler as unknown as { packetQueue: Buffer[] }).packetQueue.find(([opcode]) => opcode === 9)!;
        const [reachAndPlays, begins] = packet.subarray(-2);
        return [packet.readUInt16BE(packet.length - 4), reachAndPlays >> 4, reachAndPlays & 7, begins];
    };
    let warned: jest.SpyInstance;
    let failed: jest.SpyInstance;

    beforeEach(() => {
        warned = jest.spyOn(logger, 'warn').mockImplementation(() => undefined as never);
        failed = jest.spyOn(logger, 'error').mockImplementation(() => undefined as never);
    });
    afterEach(() => jest.restoreAllMocks());

    it('says how far and how late as it is told, up to 15 tiles and 255 cycles', () => {
        expect(heard(5, 0)).toEqual([1661, 5, 1, 0]);
        expect(heard(15, 255)).toEqual([1661, 15, 1, 255]);
        expect(warned).not.toHaveBeenCalled();
    });

    it('takes no more than that, so that the sound is heard, and warns once of each sound', () => {
        expect(heard(20, 0)).toEqual([1661, 15, 1, 0]);
        expect(heard(16, 0)).toEqual([1661, 15, 1, 0]);
        expect(warned).toHaveBeenCalledTimes(1);
        expect(heard(10, 300, 557)).toEqual([557, 10, 1, 255]);
        expect(warned).toHaveBeenCalledTimes(2);
        expect(failed).not.toHaveBeenCalled();
    });
});
