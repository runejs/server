import type { Socket } from 'net';
import type { Packet } from '@engine/net/packet';
import type { Player } from '@engine/world/actor/player/player';
import type { ComposedMap } from '@engine/world/map/composed-map';
import { Position } from '@engine/world/position';
import { OutboundPacketHandler } from './outbound-packet-handler';

jest.mock('@server/game/game-server', () => ({ serverConfig: {} }));
jest.mock('@engine/config/config-handler', () => ({ xteaRegions: {} }));
jest.mock('@engine/world', () => ({ activeWorld: {} }));

/** The client passes over a map around the piece it already has one around. */
describe('sending a composed map', () => {
    const at = new Position(6452, 6452, 0);
    const compose = (): ComposedMap => ({ pieceAt: () => ({ from: { x: 1856, y: 5064, level: 0 }, turn: 1 }) }) as unknown as ComposedMap;
    let player: {
        position: Position;
        lastMapRegionUpdatePosition: Position;
        linkDead: boolean;
        updateFlags: { mapRegionUpdateRequired: boolean };
    };
    let handler: OutboundPacketHandler;
    let centres: number[];
    let worldCentres: number[];

    beforeEach(() => {
        player = {
            position: at,
            lastMapRegionUpdatePosition: new Position(2953, 3224, 0),
            linkDead: false,
            updateFlags: { mapRegionUpdateRequired: false },
        };
        handler = new OutboundPacketHandler(player as unknown as Player);
        centres = [];
        worldCentres = [];
        handler.queue = (packet: Packet) => {
            const bytes = Buffer.from(packet as unknown as Uint8Array);
            if (packet.packetId === 166) {
                worldCentres.push(bytes.readUInt16LE(2));
            } else {
                centres.push(bytes.readUInt16BE(4));
            }
        };
    });

    it('sends it once, around the player', () => {
        handler.sendComposedMap(compose());
        expect(centres).toEqual([at.x >> 3]);
        expect(player.lastMapRegionUpdatePosition).toBe(at);
    });

    it('sends another on the same spot a piece aside first, and the same again only once', () => {
        const map = compose();
        handler.sendComposedMap(map);
        handler.sendComposedMap(map);
        expect(centres).toEqual([at.x >> 3, at.x >> 3]);
        centres = [];
        handler.sendComposedMap(compose());
        expect(centres).toEqual([(at.x >> 3) - 1, at.x >> 3]);
    });

    it('sends the world again on the spot of a map of pieces a piece aside first, and only then', () => {
        handler.updateCurrentMapChunk();
        handler.updateCurrentMapChunk();
        expect(worldCentres).toEqual([at.x >> 3, at.x >> 3]);
        worldCentres = [];
        handler.sendComposedMap(compose());
        handler.updateCurrentMapChunk();
        expect(worldCentres).toEqual([(at.x >> 3) - 1, at.x >> 3]);
    });

    it('has a client that comes back sent the map that changed while it was gone, and no other', () => {
        const back = () => handler.attach({} as Socket);
        handler.sendComposedMap(compose());
        back();
        expect(player.updateFlags.mapRegionUpdateRequired).toBe(false);

        player.linkDead = true;
        handler.updateCurrentMapChunk();
        player.linkDead = false;
        back();
        expect(player.updateFlags.mapRegionUpdateRequired).toBe(true);
        worldCentres = [];
        handler.updateCurrentMapChunk();
        handler.updateCurrentMapChunk();
        expect(worldCentres).toEqual([(at.x >> 3) - 1, at.x >> 3, at.x >> 3]);
    });
});
