import type { Player } from '@engine/world/actor/player/player';
import { OutboundPacketHandler } from './outbound-packet-handler';
import type { Packet } from './packet';

/** The arrow over a player names them as the player updates do: by their place in the world's list, counted from one. */
it('points the arrow at the player the client knows by that number', () => {
    const sent: Packet[] = [];
    const packets = Object.assign(Object.create(OutboundPacketHandler.prototype), {
        queue: (packet: Packet) => sent.push(packet),
    }) as OutboundPacketHandler;
    packets.showPlayerHintIcon({ worldIndex: 299 } as Player);

    const [packet] = sent;
    expect(packet.packetId).toBe(186);
    expect([...packet.subarray(0, 3)]).toEqual([10, 300 >> 8, 300 & 0xff]);
    // The client reads six bytes, whatever kind of arrow it is
    expect(packet.writerIndex).toBe(6);
});
