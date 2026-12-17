import { Filestore, loadXteaRegionFiles } from '@runejs/filestore';
import { Js5Store } from './js5';
import { nameHash } from './build-cache';
import { decodeLocs, encodeLocs, rewriteLocObjects } from './locs-codec';

/** Every 435 square's l-file, decrypted with the committed keys; a square whose key is missing or wrong is left out. */
const nativeLocFiles = async (): Promise<{ files: Map<string, Buffer>; squares: number }> => {
    const filestore = new Filestore('cache', { xteas: await loadXteaRegionFiles('data/config/xteas') });
    const names = new Set([...Js5Store.open('cache').referenceTable(5).groups.values()].map(group => group.nameHash));
    // The library keeps its region index private; it is the only way to the decrypted bytes
    const regions = filestore.regionStore as unknown as {
        regionIndex: { getFile(name: string, keys: number[]): { content?: Uint8Array } | null };
    };
    const files = new Map<string, Buffer>();
    let squares = 0;
    for (let x = 0; x < 256; x++) {
        for (let y = 0; y < 256; y++) {
            const name = `l${x}_${y}`;
            if (!names.has(nameHash(name))) {
                continue;
            }
            squares++;
            try {
                const file = regions.regionIndex.getFile(name, filestore.regionStore.getMapKeys(x, y));
                if (file?.content) {
                    const bytes = Buffer.from(file.content);
                    decodeLocs(bytes);
                    files.set(name, bytes);
                }
            } catch {
                // Not decryptable with the keys we have
            }
        }
    }
    return { files, squares };
};

describe('the l-file codec', () => {
    let files: Map<string, Buffer>;

    beforeAll(async () => {
        const native = await nativeLocFiles();
        files = native.files;
        // Most of the 435's squares have keys in data/config/xteas
        expect(files.size).toBeGreaterThan(native.squares * 0.8);
    }, 120_000);

    it("encodes every 435 square's objects byte for byte", () => {
        const differing = [...files].filter(([, file]) => !encodeLocs(decodeLocs(file)).equals(file)).map(([name]) => name);
        expect(differing).toEqual([]);
    });

    it('rewrites only the object ids it is told to, and leaves a file it does not touch alone', () => {
        for (const [name, file] of [...files].slice(0, 200)) {
            expect(rewriteLocObjects(file, id => id).equals(file)).toBe(true);
            const locs = decodeLocs(file);
            if (!locs.length) {
                continue;
            }
            const moved = locs[0].objectId;
            const rewritten = decodeLocs(rewriteLocObjects(file, id => (id === moved ? 30000 : id)));
            const expected = locs.map(loc => (loc.objectId === moved ? { ...loc, objectId: 30000 } : loc));
            const order = (a: { objectId: number; x: number; y: number; level: number }) => [a.objectId, a.level, a.x, a.y].join();
            expect(rewritten.map(order).sort()).toEqual(expected.map(order).sort());
            expect(rewritten.length).toBe(locs.length);
            expect(name).toMatch(/^l\d+_\d+$/);
        }
    });

    it("refuses an object id the client's smart shorts cannot reach: 32767 past the one before it", () => {
        const loc = { objectId: 40000, x: 1, y: 2, level: 0, type: 10, orientation: 0 };
        expect(() => encodeLocs([loc])).toThrow(/40001 does not fit an l-file's smart short/);
        expect(decodeLocs(encodeLocs([{ ...loc, objectId: 30000 }]))).toEqual([{ ...loc, objectId: 30000 }]);
    });
});
