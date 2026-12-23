import { OutboundPacketHandler } from '@engine/net/outbound-packet-handler';
import { ByteBuffer } from '@runejs/common';
import { listenForBrokenText, takeBrokenText } from './broken-text';

describe('text the server sends a client', () => {
    const packets = Object.assign(Object.create(OutboundPacketHandler.prototype), { queue: () => {} }) as OutboundPacketHandler;
    let stop = () => {};

    beforeEach(() => {
        stop = listenForBrokenText(() => 7);
    });

    afterEach(() => {
        stop();
        takeBrokenText();
    });

    it.each(['You steal 30 undefineds.', 'You need NaN coins.', 'You drop the null.', 'Hello, [object Object].', 'Undefined Message'])(
        'has a hole in it: %s',
        text => {
            packets.chatboxMessage(text);
            packets.updateWidgetString(1, 2, text);
            const heard = takeBrokenText();
            expect(heard).toHaveLength(2);
            expect(heard[0]).toContain(`"${text}" on tick 7, from src/engine/net/outbound-packet-handler.ts`);
            expect(takeBrokenText()).toEqual([]);
        },
    );

    it('is heard over a head too, which is no packet of its own, and when it is no text at all', () => {
        new ByteBuffer(50).putString('Take undefined!');
        packets.chatboxMessage(undefined as unknown as string);
        expect(takeBrokenText()).toHaveLength(2);
    });

    it('is left alone when it is whole, or empties a place in the menu of other players', () => {
        packets.chatboxMessage('A nullified spell. Unanimous! Nan bakes a banana cake.');
        packets.updatePlayerOption(null);
        expect(takeBrokenText()).toEqual([]);
    });

    it('is not listened to afterwards', () => {
        stop();
        packets.chatboxMessage('undefined');
        expect(takeBrokenText()).toEqual([]);
    });
});
