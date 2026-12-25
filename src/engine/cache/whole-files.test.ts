import { ByteBuffer } from '@runejs/common';
import { Filestore, type SpriteWidget } from '@runejs/filestore';
import { Js5Store, encodeContainer } from './js5';
import { asPackaged } from './whole-files';

const WIDGETS = 3;
/** The Duel Arena's axe: an interface of one picture, whose number stands in the file's last bytes. */
const ONE_PICTURE = 389;
const stored = () => new ByteBuffer(encodeContainer(Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]), 0, 9));

describe('a file the cache keeps uncompressed', () => {
    // jest.settings.js has the mend loaded before every test file; the server and its tools load it themselves
    const filestore = new Filestore('cache', { xteas: {} });
    const ours = Js5Store.open('cache');

    it('is read to its end', () => {
        const picture = filestore.widgetStore.decodeWidget(ONE_PICTURE) as SpriteWidget;
        expect([picture.spriteId, picture.alternateSpriteId]).toEqual([443, -1]);
    });

    it('and every interface is, byte for byte as our own reader has it', () => {
        const wrong: number[] = [];
        for (const [id, { children }] of ours.referenceTable(WIDGETS).groups) {
            if (children.length === 1) {
                const [mine] = ours.groupFiles(WIDGETS, id).values();
                if (!Buffer.from(filestore.getIndex('widgets').getFile(id)!.content).equals(mine)) {
                    wrong.push(id);
                }
            }
        }
        expect(wrong).toEqual([]);
    });

    it('is still cut short by the package itself: red here means it reads them whole, and whole-files.ts may go', () => {
        const { buffer, version } = asPackaged(stored());
        expect([[...buffer!], version]).toEqual([[1, 2, 3, 0, 0, 0, 0, 0], 9]);
    });
});
