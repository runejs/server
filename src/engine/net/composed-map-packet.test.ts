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
    };
    let handler: OutboundPacketHandler;
    let centres: number[];
    let worldCentres: number[];

    beforeEach(() => {
        player = {
            position: at,
            lastMapRegionUpdatePosition: new Position(2953, 3224, 0),
            linkDead: false,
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

    it('sends a client that comes back its map a piece aside first when that changed while it was gone, and once', () => {
        handler.sendComposedMap(compose());
        player.linkDead = true;
        handler.updateCurrentMapChunk();
        player.linkDead = false;
        worldCentres = [];
        handler.updateCurrentMapChunk();
        handler.updateCurrentMapChunk();
        expect(worldCentres).toEqual([(at.x >> 3) - 1, at.x >> 3, at.x >> 3]);
    });

    it('has the player on another plane for the changes there, on the tile where they are', () => {
        handler.sendComposedMap(compose());
        const sent: Packet[] = [];
        handler.queue = (packet: Packet) => void sent.push(packet);
        player.position = new Position(at.x + 1, at.y + 2, 0);
        handler.placeSelfOn(2);
        // The client reads the plane above the lowest bit, then how far east on its map, then how far north
        const local = (tile: number, from: number): number => tile - ((from >> 3) - 6) * 8;
        expect(sent.map(({ packetId }) => packetId)).toEqual([129]);
        expect([...Buffer.from(sent[0] as unknown as Uint8Array)].slice(0, 3)).toEqual([4, local(at.x + 1, at.x), local(at.y + 2, at.y)]);
    });
});
