import { closeSync, openSync, readSync } from 'fs';
import { Filestore } from '@runejs/filestore';
import { AXE_OVERLAY } from './screens';

/** The place the graphic's number has in an interface of one picture and nothing else (the 435 client's decodeIf1). */
const GRAPHIC_AT = 19;
const SECTOR = 520;
const SECTOR_HEAD = 8;
/** An uncompressed file's own head: how it is packed, and its length. */
const FILE_HEAD = 5;

/** Bytes of the cache as they lie there: the filestore drops the last five of a file that is not compressed, and with them the graphic. */
const bytesAt = (file: string, position: number, length: number): Buffer => {
    const bytes = Buffer.alloc(length);
    const opened = openSync(`cache/${file}`, 'r');
    try {
        readSync(opened, bytes, 0, length, position);
    } finally {
        closeSync(opened);
    }
    return bytes;
};

const graphicOf = (widgetId: number): number => {
    const sector = bytesAt('main_file_cache.idx3', widgetId * 6 + 3, 3).readUIntBE(0, 3);
    const file = bytesAt('main_file_cache.dat2', sector * SECTOR + SECTOR_HEAD, FILE_HEAD + GRAPHIC_AT + 4);
    expect(file[0]).toBe(0);
    return file.readInt32BE(FILE_HEAD + GRAPHIC_AT);
};

/** The hash by which the cache keeps a file's name. */
const nameHash = (name: string): number => [...name].reduce((hash, letter) => (letter.charCodeAt(0) + (hash << 5) - hash) | 0, 0);

describe('the overlay of the challenging area', () => {
    it('draws the battle axe', () => {
        const sprite = new Filestore('cache', { xteas: {} }).getIndex('sprites').getFile(graphicOf(AXE_OVERLAY));
        expect(sprite?.nameHash).toBe(nameHash('overlay_duel'));
    });
});
