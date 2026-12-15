import { ByteBuffer } from '@runejs/common';
import { inventoryOption1 } from './item-interaction.packet';

describe('the item option packet from newer interfaces (240)', () => {
    it('reads an item id above 32767 as the client sent it', () => {
        // As the client encodes it (WidgetV2ItemInteractionMessageEncoder): slot LE, item LE, widget and container ME2.
        const buffer = new ByteBuffer(8);
        buffer.put(3, 'short', 'le');
        buffer.put(60001, 'short', 'le');
        buffer.put(0, 'int');
        buffer.readerIndex = 0;
        expect(inventoryOption1(buffer)).toMatchObject({ slot: 3, itemId: 60001 });
    });
});
