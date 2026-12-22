import type { PacketData } from '@engine/net/inbound-packet-handler';
import type { Player } from '@engine/world/actor/player/player';

jest.mock('@engine/world/actor/player/player', () => ({ Rights: { ADMIN: 2, MOD: 1, USER: 0 } }));

import commandPackets from './command.packet';

describe('a line typed after "::"', () => {
    const type = (rights: number, packetId: number) => {
        const call = jest.fn();
        const told = jest.fn();
        const player = { rights, actionPipeline: { call }, sendLogMessage: told, sendMessage: told } as unknown as Player;
        const [{ handler }] = commandPackets;
        handler(player, { packetId, buffer: { getString: () => 'give coins 5' } } as unknown as PacketData);
        return { ran: call.mock.calls.length, told: told.mock.calls.length };
    };

    it.each([246, 248])('runs for an administrator and does and says nothing for anyone else (packet %i)', packetId => {
        expect(type(2, packetId)).toEqual({ ran: 1, told: 0 });
        expect(type(1, packetId)).toEqual({ ran: 0, told: 0 });
        expect(type(0, packetId)).toEqual({ ran: 0, told: 0 });
    });
});
