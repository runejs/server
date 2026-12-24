import nameInput from '@engine/net/inbound-packets/name-input.packet';
import { stringToLong } from '@engine/util/strings';
import { ByteBuffer } from '@runejs/common';
import { Subject } from 'rxjs';
import { askName } from './name-input';
import type { Player } from './player';

describe('a name asked for in the chatbox', () => {
    let player: Player;
    const shown = jest.fn();
    const type = (name: string): void => {
        const buffer = new ByteBuffer(nameInput.size);
        buffer.writeBigInt64BE(stringToLong(name));
        nameInput.handler(player, { buffer } as never);
    };

    beforeEach(() => {
        shown.mockClear();
        player = {
            nameInputEvent: new Subject<string>(),
            interrupted$: new Subject<string>(),
            outgoingPackets: { showTextInputDialogue: shown },
        } as unknown as Player;
    });

    it('is what the client sends, in lower case', async () => {
        const name = askName(player);
        expect(shown).toHaveBeenCalledTimes(1);
        type('Harness2');
        await expect(name).resolves.toBe('harness2');
    });

    it("is none when the player does something else, and a name that comes late is nobody's", async () => {
        const name = askName(player);
        (player.interrupted$ as Subject<never>).next('movement' as never);
        type('Harness2');
        await expect(name).resolves.toBeNull();
    });
});
