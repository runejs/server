import { OutboundPacketHandler } from '@engine/net/outbound-packet-handler';
import type { Player } from '@engine/world/actor/player/player';
import type { WorldItem } from '@engine/world/items/world-item';
import type { Chunk } from '@engine/world/map/chunk';
import { Position } from '@engine/world/position';
import { logger } from '@runejs/common';
import type { LandscapeObject } from '@runejs/filestore';

/** The packets a handler queued, as the client would read them: opcode first (no cipher), then the payload. */
const sent = (handler: OutboundPacketHandler): Buffer[] => (handler as unknown as { packetQueue: Buffer[] }).packetQueue;

/** The client's map is 104 tiles each way; around 3200 it goes from 3152 to 3255. */
const FIRST = 3152;
const LAST = 3255;
const REFERENCE = 254;

const objectAt = ({ x, y, level }: Position): LandscapeObject => ({ objectId: 1530, x, y, level, type: 0, orientation: 0 });
const itemAt = (position: Position): WorldItem => ({ itemId: 995, amount: 5, position }) as WorldItem;
const chunkOf = (at: Position): Chunk => ({ position: new Position(at.chunkX, at.chunkY, at.level) }) as Chunk;

/** Everything sent to a player that says where on the map it is. */
const PLACED: Record<string, (packets: OutboundPacketHandler, at: Position) => void> = {
    'a sound at a tile': (packets, at) => packets.playSoundAtPosition(100, at.x, at.y),
    'a graphic on a tile': (packets, at) => packets.sendStationaryGraphic(at, 200),
    'a projectile': (packets, at) => packets.sendProjectile(at, 0, 0, 300, 40, 36, 66, 0, 41),
    'a ground item': (packets, at) => packets.setWorldItem(itemAt(at), at),
    'a ground item gone': (packets, at) => packets.removeWorldItem(itemAt(at), at),
    'an object': (packets, at) => packets.setLocationObject(objectAt(at), at),
    'an object gone': (packets, at) => packets.removeLocationObject(objectAt(at), at),
    "an object's animation": (packets, at) => packets.animateLocationObject(objectAt(at), at, 400),
    'a chunk cleared': (packets, at) => packets.clearChunk(chunkOf(at)),
    "a chunk's changes": (packets, at) => packets.updateChunk(chunkOf(at), [{ type: 'ADD', object: objectAt(at) }]),
};

describe('what is sent of a place on the map', () => {
    let errors: jest.SpyInstance;
    let packets: OutboundPacketHandler;

    beforeEach(() => {
        errors = jest.spyOn(logger, 'error').mockImplementation(() => undefined as never);
        // Teleported, say, and not sent the new map yet: the client still counts from the old one
        const player = { socket: { destroyed: false }, outCipher: null, lastMapRegionUpdatePosition: new Position(3200, 3200, 0) };
        packets = new OutboundPacketHandler(player as unknown as Player);
    });

    afterEach(() => errors.mockRestore());

    for (const [what, send] of Object.entries(PLACED)) {
        it(`is nothing at all for ${what} beyond the map the client has`, () => {
            const beyond = [
                [FIRST - 1, 3200],
                [LAST + 1, 3200],
                [3200, FIRST - 1],
                [3200, LAST + 1],
                [3200 - 1000, 3200],
                [3200, 9600],
            ];
            for (const [x, y] of beyond) {
                send(packets, new Position(x, y, 0));
            }
            expect(sent(packets)).toEqual([]);
            expect(errors).not.toHaveBeenCalled();
        });

        it(`is sent as before for ${what} on its first and last tiles`, () => {
            send(packets, new Position(FIRST, FIRST, 0));
            const first = sent(packets).length;
            expect(first).toBeGreaterThan(0);
            send(packets, new Position(LAST, LAST, 0));
            expect(sent(packets).length).toBe(first * 2);
            expect(errors).not.toHaveBeenCalled();
        });
    }

    it('names the tile first, y before x, and then what is on it', () => {
        packets.playSoundAtPosition(100, 3155, 3160);
        expect(sent(packets).map(packet => packet[0])).toEqual([REFERENCE, 9]);
        expect([...sent(packets)[0].subarray(1)]).toEqual([3160 - FIRST, 3155 - FIRST]);
    });

    it('is nothing for a projectile that starts on the map and lands beyond it, as the client would show none', () => {
        packets.sendProjectile(new Position(LAST - 2, 3200, 0), 3, 0, 300, 40, 36, 66, 0, 41);
        packets.sendProjectile(new Position(3200, FIRST + 2, 0), 0, -3, 300, 40, 36, 66, 0, 41);
        expect(sent(packets)).toEqual([]);
        packets.sendProjectile(new Position(FIRST, FIRST, 0), 103, 103, 300, 40, 36, 66, 0, 41);
        expect(sent(packets).length).toBe(2);
    });
});
