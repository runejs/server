import type { Socket } from 'net';
import type { Isaac } from '@engine/net/isaac';
import { OutboundPacketHandler } from '@engine/net/outbound-packet-handler';
import { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';

const mockChunk = { equals: () => true };
jest.mock('@engine/world', () => ({
    activeWorld: {
        chunkManager: { getChunkForWorldPosition: () => mockChunk },
        playerTree: { push: () => undefined, remove: () => undefined },
    },
}));

jest.mock('@server/game/game-server', () => ({ serverConfig: { encryptionEnabled: false } }));

jest.mock('@engine/config/config-handler', () => ({ ...jest.requireActual('@engine/config/config-handler'), xteaRegions: {} }));

const REFERENCE = 254;
const MAP = 166;

/**
 * Where the client puts what it is told of: each reference tile, counted from the map it had when the packet came. A map
 * sent later moves what it holds along with it (method789), so these world tiles are final.
 */
const placed = (handler: OutboundPacketHandler, loaded: Position): { tiles: string[]; maps: number } => {
    let [baseX, baseY] = [loaded.chunkX * 8, loaded.chunkY * 8];
    const tiles: string[] = [];
    let maps = 0;
    for (const packet of (handler as unknown as { packetQueue: Buffer[] }).packetQueue) {
        if (packet[0] === REFERENCE) {
            tiles.push(`${baseX + packet.readUInt8(2)},${baseY + packet.readUInt8(1)}`);
        } else if (packet[0] === MAP) {
            // After the opcode and the two bytes of its length: local y, chunk x, local x, chunk y
            baseX = (packet.readUInt16LE(5) - 6) * 8;
            baseY = (packet.readUInt16LE(9) - 6) * 8;
            maps++;
        }
    }
    return { tiles, maps };
};

/** A player whose client has the map around `at`, with as much of the world about them as a teleport touches. */
const playerAt = (at: Position): Player => {
    const player = Object.create(Player.prototype) as Player;
    const fields = {
        _position: at,
        _lastMapRegionUpdatePosition: at,
        _arena: null,
        instance: { map: null },
        lock: { mayStandOn: () => true },
        interaction: { cancel: () => undefined },
        walkingQueue: { clear: () => undefined },
        metadata: {},
        updateFlags: { mapRegionUpdateRequired: false },
        socket: { destroyed: false },
        outCipher: null,
        camera: { flush: () => undefined },
        playerUpdateTask: { execute: async () => undefined },
        npcUpdateTask: { execute: async () => undefined },
        tellOwnState: () => undefined,
        stepped: () => undefined,
    };
    for (const [name, value] of Object.entries(fields)) {
        Object.defineProperty(player, name, { value, writable: true, configurable: true });
    }
    Object.defineProperty(player, '_outgoingPackets', { value: new OutboundPacketHandler(player) });
    return player;
};

const doorAt = (x: number, y: number): LandscapeObject => ({ objectId: 1532, x, y, level: 0, type: 0, orientation: 0 });

describe('what a client is told in the tick of a teleport', () => {
    const START = new Position(3200, 3200, 0);
    /** Two chunks on, so its map starts 16 tiles further than the one the client has. */
    const LANDING = new Position(3216, 3216, 0);
    const DOOR = new Position(3216, 3217, 0);

    it('lands on its own tile, whether it is sent before the map or after', async () => {
        const player = playerAt(START);
        player.teleport(LANDING);
        player.outgoingPackets.removeLocationObject(doorAt(DOOR.x, DOOR.y), DOOR);
        await player.update();
        player.outgoingPackets.setLocationObject(doorAt(DOOR.x, DOOR.y), DOOR);

        expect(placed(player.outgoingPackets, START)).toEqual({ tiles: ['3216,3217', '3216,3217'], maps: 1 });
    });

    it('lands on its own tile after two teleports, only the last of which is sent', async () => {
        const player = playerAt(START);
        player.teleport(new Position(3230, 3190, 0));
        player.teleport(LANDING);
        player.outgoingPackets.setLocationObject(doorAt(DOOR.x, DOOR.y), DOOR);
        await player.update();
        player.outgoingPackets.setLocationObject(doorAt(DOOR.x, DOOR.y), DOOR);

        expect(placed(player.outgoingPackets, START)).toEqual({ tiles: ['3216,3217', '3216,3217'], maps: 1 });
    });

    it('is counted from the map the client keeps when the move needs no new one', async () => {
        const player = playerAt(START);
        player.jumpTo(LANDING);
        await player.update();
        player.outgoingPackets.setLocationObject(doorAt(DOOR.x, DOOR.y), DOOR);

        expect(placed(player.outgoingPackets, START)).toEqual({ tiles: ['3216,3217'], maps: 0 });
    });

    it('is told where it is and who is about once it is back, whatever was sent while its connection was gone', async () => {
        const player = playerAt(START);
        const packetsOf = () => (player.outgoingPackets as unknown as { packetQueue: Buffer[] }).packetQueue;
        Object.assign(player, { trackedPlayers: ['somebody'], trackedNpcs: ['something'] });
        player.teleport(LANDING);
        await player.update();
        expect(packetsOf().map(packet => packet[0])).toContain(MAP);
        player.updateFlags.mapRegionUpdateRequired = false;

        Object.defineProperty(player, 'interfaceState', { value: { hasAnyOpen: () => true } });
        player.reattach({ destroyed: false } as Socket, null as unknown as Isaac, null as unknown as Isaac);
        expect(packetsOf()).toEqual([]);
        await player.update();
        player.outgoingPackets.setLocationObject(doorAt(DOOR.x, DOOR.y), DOOR);

        expect(placed(player.outgoingPackets, START)).toEqual({ tiles: ['3216,3217'], maps: 1 });
        expect([player.trackedPlayers, player.trackedNpcs, player.nearbyChunks]).toEqual([[], [], []]);
        player.updateFlags.mapRegionUpdateRequired = false;
        await player.update();
        expect(placed(player.outgoingPackets, START).maps).toBe(1);
    });
});
