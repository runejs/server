import type { Player } from '@engine/world/actor/player/player';
import { ByteBuffer } from '@runejs/common';
import packet from './number-input.packet';

it.each([
    [0, 0],
    [37, 37],
    [2 ** 31 - 1, 2 ** 31 - 1],
    // What no client of ours sends: it is no large number, but none
    [-1, -1],
    [-(2 ** 31), -(2 ** 31)],
])('a number typed is read with its sign: %d', (typed, read) => {
    const next = jest.fn();
    const buffer = new ByteBuffer(4);
    buffer.writeInt32BE(typed);
    packet.handler({ numericInputEvent: { next } } as unknown as Player, { packetId: 238, packetSize: 4, buffer });
    expect(next).toHaveBeenCalledWith(read);
});
