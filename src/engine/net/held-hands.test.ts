import { DelayManager } from '@engine/world/actor/delay-manager';
import { ITEM_CLICKS } from '@engine/world/actor/player/lock';
import type { Player } from '@engine/world/actor/player/player';
import { createMockActor } from '@engine/world/actor/utils/_testing';
import { ByteBuffer } from '@runejs/common';
import { handlePacket, incomingPackets } from './inbound-packet-handler';

const EAT = 38;
const BUTTON = 64;
const CONTINUE = 132;

describe('what a player clicks while a script holds them', () => {
    let delayManager: DelayManager;
    let answered: number[];
    const clicks = (opcode: number): boolean =>
        handlePacket({ lock: { locked: false }, delayManager } as unknown as Player, opcode, 8, new ByteBuffer(8));

    beforeEach(() => {
        delayManager = new DelayManager(createMockActor('player').actor);
        answered = [];
        for (const opcode of [...ITEM_CLICKS, BUTTON, CONTINUE]) {
            incomingPackets.set(opcode, { opcode, size: 8, handler: () => answered.push(opcode) });
        }
    });
    afterEach(() => incomingPackets.clear());

    it('is dropped for everything they carry or wear, and its bytes are taken as read', () => {
        void delayManager.applyDelay(1);
        expect([...ITEM_CLICKS].map(clicks)).toEqual([...ITEM_CLICKS].map(() => true));
        expect(answered).toEqual([]);
        delayManager.tick();
        [...ITEM_CLICKS].forEach(clicks);
        expect(answered).toEqual([...ITEM_CLICKS]);
    });

    it('is answered for a button and a box', () => {
        void delayManager.applyDelay(1);
        clicks(BUTTON);
        clicks(CONTINUE);
        expect(answered).toEqual([BUTTON, CONTINUE]);
    });

    it('is answered in a stun', () => {
        void delayManager.applyStun(5);
        clicks(EAT);
        expect(answered).toEqual([EAT]);
    });
});
