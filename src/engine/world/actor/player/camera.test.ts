import { OutboundPacketHandler } from '@engine/net/outbound-packet-handler';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { CameraDirector } from './camera';

describe("a cutscene's camera and the region the client has", () => {
    const CRYPT = { x: 3230, y: 3210, height: 300 };
    const COFFIN = { x: 3232, y: 3212, height: 100 };

    const directorAt = (x: number, y: number) => {
        const player = { socket: { destroyed: false }, outCipher: null, position: new Position(x, y, 0) } as unknown as Player;
        player.lastMapRegionUpdatePosition = new Position(x, y, 0);
        const packets = new OutboundPacketHandler(player);
        Object.assign(player, { outgoingPackets: packets });
        const queue = (packets as unknown as { packetQueue: Buffer[] }).packetQueue;
        return {
            camera: new CameraDirector(player),
            /** The tiles sent since it was last asked, as the client reads them on its map. */
            sent: () => queue.splice(0).map(packet => [packet[1], packet[2]]),
            goesTo: (to: Position) => {
                player.position = to;
                player.lastMapRegionUpdatePosition = to;
            },
        };
    };

    it('is put back after a region that still reaches it', () => {
        const { camera, sent, goesTo } = directorAt(3222, 3218);
        camera.moveTo(CRYPT);
        camera.lookAt(COFFIN);
        camera.flush(false);
        const before = sent();
        expect(before).toHaveLength(2);
        goesTo(new Position(3222, 3226, 0));
        camera.flush(true);
        expect(sent()).toHaveLength(2);
        expect(camera.active).toBe(true);
    });

    it('is left behind by a player taken far off, and the client is told of no tile it does not have', () => {
        const { camera, sent, goesTo } = directorAt(3222, 3218);
        camera.moveTo(CRYPT);
        camera.lookAt(COFFIN);
        camera.flush(false);
        sent();
        goesTo(new Position(2964, 3382, 0));
        camera.flush(true);
        expect(sent()).toEqual([]);
        expect(camera.active).toBe(false);
        camera.moveTo(CRYPT);
        camera.flush(false);
        expect(sent()).toEqual([]);
        expect(camera.active).toBe(false);
    });
});
