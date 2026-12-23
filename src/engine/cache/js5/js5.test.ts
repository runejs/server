import { copyFileSync, mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { Filestore } from '@runejs/filestore';
import {
    Js5Store,
    containerCrc,
    decodeContainer,
    decodeGroupFiles,
    decodeReferenceTable,
    encodeContainer,
    encodeGroupFiles,
    encodeReferenceTable,
} from '.';

/** Against the committed 435 cache: every reader here must agree with it, and every writer must give it back. */
const SOURCE = 'cache';
const ITEM_INDEX = 2;
const ITEM_GROUP = 10;

describe('the JS5 store', () => {
    const store = Js5Store.open(SOURCE);
    const indexIds = [...Array(255).keys()].filter(id => store.read(255, id) !== null);

    it('finds the reference table of every index', () => {
        expect(indexIds.length).toBeGreaterThan(10);
    });

    it("writes a group's files at their own ids, gaps and all, and reads them back so", () => {
        const copy = Js5Store.open(SOURCE);
        const files = new Map([
            [0, Buffer.from('first')],
            [2, Buffer.from('third')],
            [5, Buffer.from('sixth')],
        ]);
        copy.replaceGroup(0, 1400, files, 1, 2);
        expect(
            copy
                .referenceTable(0)
                .groups.get(1400)!
                .children.map(child => child.id),
        ).toEqual([0, 2, 5]);
        expect(copy.groupFiles(0, 1400)).toEqual(files);
    });

    it('re-encodes every reference table byte for byte', () => {
        for (const id of indexIds) {
            const { data } = decodeContainer(store.read(255, id)!);
            expect(encodeReferenceTable(decodeReferenceTable(data)).equals(data)).toBe(true);
        }
    });

    it('computes the CRC the reference table holds, for every group of every index', () => {
        for (const indexId of indexIds) {
            for (const [groupId, entry] of store.referenceTable(indexId).groups) {
                const stored = store.read(indexId, groupId);
                if (!stored) {
                    continue;
                }
                expect([indexId, groupId, containerCrc(stored, true) | 0]).toEqual([indexId, groupId, entry.crc | 0]);
            }
        }
    });

    it('splits the item group into one file per item and joins it back byte for byte', () => {
        const { data, version, compression } = decodeContainer(store.read(ITEM_INDEX, ITEM_GROUP)!);
        const entry = store.referenceTable(ITEM_INDEX).groups.get(ITEM_GROUP)!;
        const files = decodeGroupFiles(data, entry.children.length);
        expect(files.length).toBe(9932);
        expect(compression).toBe(1);
        expect(version).toBe(130);
        expect(encodeGroupFiles(files).equals(data)).toBe(true);
    });

    it('decodes containers as the filestore library does', () => {
        const filestore = new Filestore(SOURCE, { xteas: {} });
        const ours = store.groupFiles(ITEM_INDEX, ITEM_GROUP);
        for (const id of [0, 1205, 4151, 9931]) {
            const theirs = filestore.configStore.itemStore.itemArchive.getFile(id)!.content;
            expect(ours.get(id)!.equals(Buffer.from(theirs))).toBe(true);
        }
    });

    it("writes bzip2 only where compressjs's encoder round-trips, else gzip: index 0's reference table with one more group breaks it", () => {
        // Index 0's table with a group 1341 added, as a mod's frame group adds it: compressjs's bzip2 corrupts it
        const reference = decodeReferenceTable(decodeContainer(store.read(255, 0)!).data);
        reference.groups.set(1341, { crc: 1, version: 1, children: [{ id: 0 }, { id: 3 }] });
        const table = encodeReferenceTable(reference);
        const container = decodeContainer(encodeContainer(table, 1));
        expect(container.data).toEqual(table);
        expect(container.compression).toBe(2);
        const small = decodeContainer(store.read(255, 2)!).data;
        expect(decodeContainer(encodeContainer(small, 1))).toMatchObject({ compression: 1, data: small });
    });

    it('writes the same gzip on a Mac as on Linux, whose header names the system, so a cache may be built on either', () => {
        const container = encodeContainer(Buffer.from('a soundbank slice'), 2);
        // Past the container's own nine bytes: gzip's magic, method, no flags, no time, and Linux
        expect([...container.subarray(9, 19)]).toEqual([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 3]);
        expect(decodeContainer(container).data.toString()).toBe('a soundbank slice');
    });

    it('compresses a container that decompresses to the same data', () => {
        const { data, version } = decodeContainer(store.read(ITEM_INDEX, ITEM_GROUP)!);
        const again = decodeContainer(encodeContainer(data, 1, version));
        expect(again.data.equals(data)).toBe(true);
        expect(again.version).toBe(version);
        expect(decodeContainer(encodeContainer(data, 2, 7)).data.equals(data)).toBe(true);
        expect(decodeContainer(encodeContainer(data, 0)).data.equals(data)).toBe(true);
    });

    describe('with the item group replaced', () => {
        let dir: string;
        let rebuilt: Js5Store;
        const files = [...store.groupFiles(ITEM_INDEX, ITEM_GROUP).values()];

        beforeAll(() => {
            const copy = Js5Store.open(SOURCE);
            copy.replaceGroup(ITEM_INDEX, ITEM_GROUP, files, 131, 1);
            dir = mkdtempSync(join(tmpdir(), 'js5-'));
            copy.write(dir);
            copyFileSync(join(SOURCE, 'file-names.properties'), join(dir, 'file-names.properties'));
            rebuilt = Js5Store.open(dir);
        });

        afterAll(() => rmSync(dir, { recursive: true, force: true }));

        it('serves the new group under its new version and CRC', () => {
            const entry = rebuilt.referenceTable(ITEM_INDEX).groups.get(ITEM_GROUP)!;
            const stored = rebuilt.read(ITEM_INDEX, ITEM_GROUP)!;
            expect(entry.version).toBe(131);
            expect(containerCrc(stored, true) | 0).toBe(entry.crc | 0);
            expect(decodeContainer(stored).version).toBe(131);
            expect([...rebuilt.groupFiles(ITEM_INDEX, ITEM_GROUP).values()].every((file, id) => file.equals(files[id]))).toBe(true);
        });

        it('leaves every other stored file byte for byte as it was', () => {
            for (const indexId of indexIds) {
                for (const groupId of store.referenceTable(indexId).groups.keys()) {
                    if (indexId === ITEM_INDEX && groupId === ITEM_GROUP) {
                        continue;
                    }
                    const before = store.read(indexId, groupId);
                    const after = rebuilt.read(indexId, groupId);
                    expect(after === null ? null : after.equals(before!)).toBe(before === null ? null : true);
                }
            }
            const tables = indexIds.filter(id => id !== ITEM_INDEX);
            expect(tables.every(id => rebuilt.read(255, id)!.equals(store.read(255, id)!))).toBe(true);
        });

        it('is read back by the filestore library the game server uses', () => {
            const filestore = new Filestore(dir, { xteas: {} });
            expect(filestore.configStore.itemStore.getItem(1205)?.name).toBe('Bronze dagger');
            const source = new Filestore(SOURCE, { xteas: {} });
            expect(filestore.configStore.npcStore.getNpc(1)?.name).toBe(source.configStore.npcStore.getNpc(1)?.name);
        });
    });
});
