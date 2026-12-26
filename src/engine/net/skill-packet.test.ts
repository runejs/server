import { OutboundPacketHandler } from '@engine/net/outbound-packet-handler';
import type { Player } from '@engine/world/actor/player/player';

describe('the packet of a skill', () => {
    it('shows a level past what a byte holds as 255, and not as 0', () => {
        const handler = new OutboundPacketHandler({ socket: { destroyed: false }, outCipher: null } as unknown as Player);
        [99, 255, 5000].forEach(level => handler.updateSkill(3, level, 1154));
        const { packetQueue } = handler as unknown as { packetQueue: Buffer[] };
        expect(packetQueue.map(packet => [...packet.subarray(0, 3)])).toEqual([
            [34, 99, 3],
            [34, 255, 3],
            [34, 255, 3],
        ]);
    });
});
