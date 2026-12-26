import type { PacketData } from '@engine/net/inbound-packet-handler';
import type { Player } from '@engine/world/actor/player/player';
import { ByteBuffer } from '@runejs/common';
import packets, { groundOption } from './world-item-interaction.packet';

const LOGS = 1511;
const STATUE = 6888;
const SWORD = 1277;

jest.mock('@engine/config/config-handler', () => ({
    ...jest.requireActual('@engine/config/config-handler'),
    findItem: (id: number) =>
        ({
            1511: { groundOptions: [null, null, 'Take', 'Light', null] },
            6888: { groundOptions: [null, null, 'Observe', 'Reset', null] },
            1277: { groundOptions: [] },
        })[id],
}));
jest.mock('@engine/world/items/world-item-for', () => ({
    worldItemFor: (_: unknown, { x, y }: { x: number; y: number }, itemId: number) => ({ itemId, at: [x, y] }),
}));

const [X, Y] = [3343, 9680];

/** The bytes the client writes for each option, as its encoder has them. */
const ORDER: Record<number, (id: number) => [value: number, little: boolean][]> = {
    244: id => [
        [X, true],
        [Y, false],
        [id, false],
    ],
    190: id => [
        [X, true],
        [id, false],
        [Y, false],
    ],
    85: id => [
        [Y, false],
        [id, false],
        [X, true],
    ],
    65: id => [
        [id, false],
        [Y, false],
        [X, true],
    ],
    27: id => [
        [X, false],
        [id, false],
        [Y, false],
    ],
};

const clicks = (opcode: number, id: number): unknown[] => {
    const buffer = new ByteBuffer(6);
    for (const [value, little] of ORDER[opcode](id)) {
        buffer.put(value, 'short', little ? 'le' : 'be');
    }
    buffer.readerIndex = 0;
    const heard: unknown[] = [];
    const player = {
        position: { level: 0 },
        begins: () => heard.push('begins'),
        actionPipeline: { call: (_: string, __: unknown, item: unknown, option: string) => heard.push([item, option]) },
    } as unknown as Player;
    packets.find(packet => packet.opcode === opcode)!.handler(player, { buffer } as unknown as PacketData);
    return heard;
};

describe('a click on an item on the ground', () => {
    it.each([
        ['Take', 85, SWORD, 'pick-up'],
        ['Take, by its own word', 85, LOGS, 'pick-up'],
        ['Light', 65, LOGS, 'light'],
        ['Observe, where others have Take', 85, STATUE, 'observe'],
        ['Reset', 65, STATUE, 'reset'],
    ])('%s', (_, opcode, id, option) => {
        // First what stands in the way is shut, a level-up's box
        expect(clicks(opcode, id)).toEqual(['begins', [{ itemId: id, at: [X, Y] }, option]]);
    });

    it.each([244, 190, 65, 27])('is nothing where the item has no such option (%d)', opcode => {
        expect(clicks(opcode, SWORD)).toEqual([]);
    });

    it.each([
        [1, 'study'],
        [2, undefined],
        [3, 'pick-up'],
        [4, 'light-up'],
    ])('option %d is called %s', (option, name) => {
        expect(groundOption(['Study', null, null, 'Light Up', null], option)).toBe(name);
    });
});
