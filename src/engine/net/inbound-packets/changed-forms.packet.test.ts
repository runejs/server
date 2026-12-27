import type { PacketData } from '@engine/net/inbound-packet-handler';
import type { Player } from '@engine/world/actor/player/player';
import { ByteBuffer, logger } from '@runejs/common';
import npcPackets from './npc-interaction.packet';
import objectPackets from './object-interaction.packet';

/** Two that change by a varp: 0 is asleep and has nothing to click, 1 can be talked to or searched, 2 is not there at all. */
const NPC = 7;
const OBJECT = 100;
const FORMS = [101, 102, -1];
const SETTING = 5;

jest.mock('@engine/config/config-handler', () => ({
    ...jest.requireActual('@engine/config/config-handler'),
    findNpc: (id: number) => ({ 101: { gameId: 101, options: [] }, 102: { gameId: 102, options: ['Talk-to', null, 'Pickpocket'] } })[id],
    findObject: (id: number) =>
        ({
            100: { objectId: 100, varbitId: -1, configId: 5, configChangeDest: [101, 102, -1], options: [] },
            101: { objectId: 101, options: [] },
            102: { objectId: 102, options: ['Search', null, 'Open'] },
        })[id] ?? null,
}));
jest.mock('@engine/world', () => ({
    activeWorld: {
        npcList: Array.from({ length: 8 }, (_, index) => ({
            id: index,
            options: [],
            childrenIds: [101, 102, -1],
            position: {},
            visibleTo: () => true,
        })),
        findObjectAtLocation: () => ({ object: { objectId: 100 }, cacheOriginal: true }),
    },
}));
jest.mock('./out-of-sight', () => ({ isOutOfSight: () => false }));

const TALK = 63;
const ATTACK = 57;
const FIRST = 30;

const player = (shown: number) => {
    const call = jest.fn();
    const configs: number[] = [];
    configs[SETTING] = shown;
    const { findNpc } = jest.requireMock('@engine/config/config-handler');
    return {
        call,
        as: {
            position: { level: 0 },
            metadata: { configs },
            begins: jest.fn(),
            actionPipeline: { call },
            getMorphedNpcDetails: () => (FORMS[shown] === -1 ? null : findNpc(FORMS[shown])),
        } as unknown as Player,
    };
};

const click = (packets: typeof npcPackets, opcode: number, shown: number, ...bytes: [number, 'le' | 'be'][]) => {
    const { as, call } = player(shown);
    const buffer = new ByteBuffer(bytes.length * 2);
    bytes.forEach(([value, order]) => buffer.put(value, 'short', order));
    buffer.readerIndex = 0;
    packets.find(packet => packet.opcode === opcode)!.handler(as, { packetId: opcode, buffer } as unknown as PacketData);
    return call.mock.calls.map(([kind, , , , , last]) => [kind, last]).length;
};
const clickNpc = (opcode: number, shown: number) => click(npcPackets, opcode, shown, [NPC, opcode === ATTACK ? 'be' : 'le']);
/** The first option's packet: object, y, x. */
const clickObject = (shown: number) => click(objectPackets, FIRST, shown, [OBJECT, 'be'], [3200, 'be'], [3200, 'le']);
/** The second's: x, y, object. */
const clickObjectsSecond = (shown: number) => click(objectPackets, 164, shown, [3200, 'le'], [3200, 'le'], [OBJECT, 'le']);

describe('a click on what changes for the player', () => {
    const error = jest.spyOn(logger, 'error').mockImplementation(() => undefined as never);
    beforeEach(() => error.mockClear());
    afterAll(() => error.mockRestore());

    it('is answered where the form shown has the option', () => {
        expect([clickNpc(TALK, 1), clickObject(1)]).toEqual([1, 1]);
        expect(error).not.toHaveBeenCalled();
    });

    it.each([
        ['a form without it', 0],
        ['nothing at all', 2],
    ])('is dropped without a word where another form has the option and %s is shown by now', (_, shown) => {
        expect([clickNpc(TALK, shown), clickObject(shown)]).toEqual([0, 0]);
        expect(error).not.toHaveBeenCalled();
    });

    it('is a fault where no form has the option', () => {
        expect(clickNpc(ATTACK, 1)).toBe(0);
        expect(error).toHaveBeenCalledTimes(1);
        expect(clickObjectsSecond(1)).toBe(0);
        expect(error).toHaveBeenCalledTimes(2);
    });
});
