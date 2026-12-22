import type { PacketData } from '@engine/net/inbound-packet-handler';
import type { Player } from '@engine/world/actor/player/player';
import walkPackets from './walk.packet';

const LINE = "You're frozen and can't move!";
const [GROUND, MINIMAP, WITH_A_CLICK_ON_A_THING] = [73, 236, 89];

describe('a walk asked for while held', () => {
    const askedFor = (opcode: number): jest.Mock => {
        const sendMessage = jest.fn();
        const player = { isFrozen: () => true, frozenLine: LINE, sendMessage } as unknown as Player;
        walkPackets.find(packet => packet.opcode === opcode)!.handler(player, { packetId: opcode, packetSize: 5 } as PacketData);
        return sendMessage;
    };

    it.each([GROUND, MINIMAP])('says why it is refused, once (%i)', opcode => {
        expect(askedFor(opcode).mock.calls).toEqual([[LINE]]);
    });

    it('leaves the word to the interaction when it comes with a click on a thing', () => {
        expect(askedFor(WITH_A_CLICK_ON_A_THING)).not.toHaveBeenCalled();
    });
});
