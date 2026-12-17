import { OutboundPacketHandler } from '@engine/net/outbound-packet-handler';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { projectileLockOn } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';

/** The packets a handler queued, as the client would read them: opcode first (no cipher), then the payload. */
const sent = (handler: OutboundPacketHandler): Buffer[] => (handler as unknown as { packetQueue: Buffer[] }).packetQueue;

describe('the projectile packet', () => {
    const player = {
        socket: { destroyed: false },
        outCipher: null,
        lastMapRegionUpdatePosition: new Position(3200, 3200, 0),
    } as unknown as Player;

    it('gives the end tile x before y, as the 435 client reads them', () => {
        const handler = new OutboundPacketHandler(player);
        handler.sendProjectile(new Position(3222, 3218, 0), 3, -5, 1202, 40, 36, 66, -2, 41);
        const projectile = sent(handler).find(packet => packet[0] === 1)!;
        expect(projectile).toBeDefined();
        // Opcode, the start tile within the reference, then x and y as signed bytes
        expect(projectile.readInt8(2)).toBe(3);
        expect(projectile.readInt8(3)).toBe(-5);
        expect(projectile.readInt16BE(4)).toBe(-2);
        expect(projectile.readUInt16BE(6)).toBe(1202);
    });
});

describe("a projectile's lock-on", () => {
    it('is index + 1 for an NPC, as NPC sync numbers them', () => {
        expect(projectileLockOn({ type: 'npc', worldIndex: 5 } as unknown as Actor)).toBe(6);
    });

    it("is the negative of the client's index + 1 for a player, whose client index is its world index + 1", () => {
        // The first player in the world is player 1 on every client: the client takes -lockOn - 1
        expect(projectileLockOn({ type: 'player', worldIndex: 0 } as unknown as Actor)).toBe(-2);
        expect(-projectileLockOn({ type: 'player', worldIndex: 7 } as unknown as Actor) - 1).toBe(8);
    });
});
