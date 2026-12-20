import { LiveRegistry } from '@engine/config/live-registry';
import { randomBytes } from 'crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { isDeepStrictEqual } from 'util';
import { loadItemConfigurations } from '@engine/config/item-config';
import { ItemRegistry } from '@engine/config/item-registry';
import {
    MAX_DATA_FILE,
    MAX_DATA_FILE_V5,
    NEWER_SEQUENCE_GROUP,
    SOUNDBANK_SLICE,
    buildCache,
    dataFileLimit,
    nameHash,
    referenceTableCrcs,
} from './build-cache';
import { decodeItemFile } from './item-codec';
import { Js5Store } from './js5';
import { decodeNpcFile } from './npc-codec';
import { ObjectDefinition, decodeObjectFile } from './object-codec';
import { SequenceDefinition, decodeSequenceFile } from './sequence-codec';
import { KindRegistry } from '@engine/config/kind-registries';
import { emptyModCacheGroups } from '@engine/mods/cache-files';
import { decodeVarbitFile, encodeVarbitFile, encodeVarpFile } from './var-codec';
import { encodeSpotAnimFile } from './spotanim-codec';
import { ObjectRegistry } from '@engine/config/object-registry';
import { loadNpcConfigurations } from '@engine/config/npc-config';
import { NpcRegistry } from '@engine/config/npc-registry';

/**
 * Builds the checked-in items into a copy of the checkout's cache and reads the result back. Skipped without a
 * cache, as the filestore's own tests are.
 */
const cacheDir = resolve('cache');
const describeWithCache = existsSync(join(cacheDir, 'main_file_cache.dat2')) ? describe : describe.skip;

describeWithCache('buildCache', () => {
    let builtDir: string;
    let registry: ItemRegistry;
    let items: Awaited<ReturnType<typeof loadItemConfigurations>>['items'];

    beforeAll(async () => {
        builtDir = mkdtempSync(join(tmpdir(), 'runejs-built-'));
        registry = new ItemRegistry(JSON.parse(readFileSync(resolve('data/config/item-registry.json'), 'utf8')));
        items = (await loadItemConfigurations(resolve('data/config/items'), registry)).items;
    });

    afterAll(() => rmSync(builtDir, { recursive: true, force: true }));

    it('writes a cache whose item group decodes to the configured definitions, and bumps the version once', () => {
        // The committed registry records the builds the configurations servers run make (the deployed one's mods, a
        // developer's); this one loads data/config/items alone: recorded, or one past the latest
        const latest = registry.latestVersion('items');
        const first = buildCache({ sourceCacheDir: cacheDir, builtCacheDir: builtDir, items, registry });
        expect(first.changed).toBe(true);
        expect([registry.versionOf('items', first.hash), latest + 1]).toContain(first.version);
        expect(registry.versionOf('items', first.hash)).toBe(first.version);
        const recorded = first.version;

        const built = Js5Store.open(builtDir);
        const decoded = [...built.groupFiles(2, 10)].map(([id, file]) => decodeItemFile(id, file));
        // The group ends after the highest item loaded, not at the counter: a mod's registered numbers do not grow it
        expect(decoded.length).toBe(Math.max(...Object.values(items).map(item => item.gameId)) + 1);
        expect(decoded[1205].name).toBe('Bronze dagger');
        const canonical = (value: unknown) =>
            JSON.stringify(value, (_k, v) =>
                v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v,
            );
        const mismatches = Object.values(items).filter(item => canonical(decoded[item.gameId]) !== canonical(item.definition));
        expect(mismatches.map(item => item.key)).toEqual([]);
        expect(built.referenceTable(2).groups.get(10)!.version).toBe(first.version);
        expect(built.referenceTable(2).groups.get(10)!.crc).toBe(first.crc);

        // The same config again: nothing changes and the version stays.
        const again = buildCache({ sourceCacheDir: cacheDir, builtCacheDir: builtDir, items, registry });
        expect(again.changed).toBe(false);
        expect(again.version).toBe(first.version);

        // A changed definition: a new version, past every build recorded, and a new CRC.
        const latestBefore = registry.latestVersion('items');
        const dagger = items['rs:bronze_dagger'];
        dagger.definition.name = 'Bronze dagger (built)';
        const changed = buildCache({ sourceCacheDir: cacheDir, builtCacheDir: builtDir, items, registry });
        expect(changed.changed).toBe(true);
        expect(changed.version).toBe(latestBefore + 1);
        expect(changed.crc).not.toBe(first.crc);
        expect(decodeItemFile(1205, Js5Store.open(builtDir).groupFiles(2, 10).get(1205)!).name).toBe('Bronze dagger (built)');
    });

    it("records each configuration's build, and finds it again by its bytes: two servers, one registry", () => {
        const dir = mkdtempSync(join(tmpdir(), 'runejs-built-two-'));
        try {
            const two = new ItemRegistry(registry.toJSON());
            const dagger = items['rs:bronze_dagger'];
            const other = {
                ...items,
                'rs:bronze_dagger': Object.assign(Object.create(Object.getPrototypeOf(dagger)), dagger, {
                    definition: { ...dagger.definition, name: 'Bronze dagger (the other server)' },
                }),
            };
            const a = buildCache({ sourceCacheDir: cacheDir, builtCacheDir: join(dir, 'a'), items, registry: two });
            const b = buildCache({ sourceCacheDir: cacheDir, builtCacheDir: join(dir, 'b'), items: other, registry: two });
            expect(b.version).toBe(two.latestVersion('items'));
            expect(b.version).toBeGreaterThan(a.version);
            // Each finds its own again, read-only too: neither bumps the other
            const readonly = new ItemRegistry(two.toJSON(), { readonly: true });
            expect(buildCache({ sourceCacheDir: cacheDir, builtCacheDir: join(dir, 'a2'), items, registry: readonly }).version).toBe(
                a.version,
            );
            expect(buildCache({ sourceCacheDir: cacheDir, builtCacheDir: join(dir, 'b2'), items: other, registry: readonly }).version).toBe(
                b.version,
            );
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it('with a read-only registry, builds only the group the registry records', () => {
        const recorded = registry.toJSON();
        const dir = mkdtempSync(join(tmpdir(), 'runejs-built-readonly-'));
        try {
            const readonly = new ItemRegistry(recorded, { readonly: true });
            const built = buildCache({ sourceCacheDir: cacheDir, builtCacheDir: dir, items, registry: readonly });
            expect(built.changed).toBe(true);
            expect(built.version).toBe(readonly.versionOf('items', built.hash));
            expect(readonly.dirty).toBe(false);

            items['rs:bronze_dagger'].definition.name = 'Bronze dagger (unrecorded)';
            expect(() => buildCache({ sourceCacheDir: cacheDir, builtCacheDir: dir, items, registry: readonly })).toThrow(/read-only/);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it('with a read-only registry whose committed items moved on this server, builds them and records it beside the canon', () => {
        const recorded = registry.toJSON();
        const dir = mkdtempSync(join(tmpdir(), 'runejs-built-moved-'));
        try {
            const readonly = new ItemRegistry(recorded, { readonly: true });
            const layer = LiveRegistry.inMemory({ moves: { 'rs:moved': 1 }, builds: {} });
            readonly.attachLive(layer);
            // The group comes out other than the committed registry records, as a moved item makes it
            const dagger = items['rs:bronze_dagger'];
            const moved = {
                ...items,
                'rs:bronze_dagger': Object.assign(Object.create(Object.getPrototypeOf(dagger)), dagger, {
                    definition: { ...dagger.definition, name: 'Bronze dagger (moved)' },
                }),
            };
            const built = buildCache({ sourceCacheDir: cacheDir, builtCacheDir: dir, items: moved, registry: readonly });
            expect(built.version).toBe(new ItemRegistry(recorded).latestVersion('items') + 1);
            expect(layer.build('items')).toEqual({ version: built.version, hash: built.hash });
            expect(readonly.dirty).toBe(false);
            // Built again the same: the version the live layer records, nothing rebuilt
            expect(buildCache({ sourceCacheDir: cacheDir, builtCacheDir: dir, items: moved, registry: readonly }).changed).toBe(false);
            // A writable build after a pull versions past both
            const writable = new ItemRegistry(recorded);
            writable.attachLive(layer);
            const other = {
                ...moved,
                'rs:bronze_dagger': Object.assign(Object.create(Object.getPrototypeOf(dagger)), dagger, {
                    definition: { ...dagger.definition, name: 'Bronze dagger (changed again)' },
                }),
            };
            expect(
                buildCache({ sourceCacheDir: cacheDir, builtCacheDir: join(dir, 'next'), items: other, registry: writable }).version,
            ).toBe(built.version + 1);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it('builds every 435 item exactly as the 435 cache defines it, unless config deliberately changes it', async () => {
        // Keys whose cache block deliberately differs from revision 435, with the reason. Empty: players see no change.
        const changedOnPurpose: Record<string, string> = {};
        const source = Js5Store.open(cacheDir).groupFiles(2, 10);
        const fresh = new ItemRegistry(JSON.parse(readFileSync(resolve('data/config/item-registry.json'), 'utf8')));
        const { items: loaded } = await loadItemConfigurations(resolve('data/config/items'), fresh);
        const dir = mkdtempSync(join(tmpdir(), 'runejs-built-435-'));
        try {
            buildCache({ sourceCacheDir: cacheDir, builtCacheDir: dir, items: loaded, registry: fresh });
            const built = Js5Store.open(dir).groupFiles(2, 10);
            const differing = [...source.keys()]
                .filter(id => !isDeepStrictEqual(decodeItemFile(id, built.get(id)!), decodeItemFile(id, source.get(id)!)))
                .map(id => fresh.keyOf(id) ?? `#${id}`)
                .filter(key => !(key in changedOnPurpose));
            expect(source.size).toBe(9932);
            expect(differing).toEqual([]);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
    it('adds songs and jingles at their ids, the songs named, and rebuilds when one changes', () => {
        const dir = mkdtempSync(join(tmpdir(), 'runejs-built-music-'));
        try {
            const fresh = new ItemRegistry(registry.toJSON());
            const midi = readFileSync(resolve('mods/promises/cache/music/mars_bringer_of_war.mid'));
            const jingle = Js5Store.open(cacheDir).groupFiles(11, 12).get(0)!;
            const songs = [
                { key: 'test:song', archive: 'song' as const, id: 700, name: 'Bringer of War', midi },
                { key: 'test:jingle', archive: 'jingle' as const, id: 300, name: 'A jingle', midi: jingle },
            ];
            const first = buildCache({ sourceCacheDir: cacheDir, builtCacheDir: dir, items, registry: fresh, songs });
            expect(first.changed).toBe(true);
            expect(first.archives).toEqual([2, 6, 11]);

            const built = Js5Store.open(dir);
            expect(built.groupFiles(6, 700).get(0)).toEqual(midi);
            expect(built.groupFiles(11, 300).get(0)).toEqual(jingle);
            const songTable = built.referenceTable(6);
            expect(songTable.groups.get(700)!.nameHash).toBe(nameHash('bringer of war'));
            // The game's own songs are untouched, names and all
            expect(songTable.groups.get(74)!.nameHash).toBe(nameHash('lightwalk'));
            expect(built.groupFiles(6, 74).get(0)).toEqual(Js5Store.open(cacheDir).groupFiles(6, 74).get(0));

            expect(buildCache({ sourceCacheDir: cacheDir, builtCacheDir: dir, items, registry: fresh, songs }).changed).toBe(false);

            // Changed bytes at the same id: the group's CRC changes and its version stays, which is how a client knows
            // to fetch it again
            const before = songTable.groups.get(700)!;
            const edited = Buffer.from(midi);
            edited[edited.length - 5] ^= 1;
            const changed = [{ ...songs[0], midi: edited }, songs[1]];
            expect(buildCache({ sourceCacheDir: cacheDir, builtCacheDir: dir, items, registry: fresh, songs: changed }).changed).toBe(true);
            const after = Js5Store.open(dir).referenceTable(6).groups.get(700)!;
            expect(after.crc).not.toBe(before.crc);
            expect(after.version).toBe(before.version);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it("refuses an added song or jingle at one of the game's ids, or with a song's name", () => {
        const dir = mkdtempSync(join(tmpdir(), 'runejs-built-clash-'));
        try {
            const fresh = new ItemRegistry(registry.toJSON());
            const midi = readFileSync(resolve('mods/promises/cache/music/mars_bringer_of_war.mid'));
            const build = (song: { archive: 'song' | 'jingle'; id: number; name: string }) => () =>
                buildCache({
                    sourceCacheDir: cacheDir,
                    builtCacheDir: dir,
                    items,
                    registry: fresh,
                    songs: [{ key: 'test:x', midi, ...song }],
                });
            // Jingle 100 and song 16 are in the cache though no music region names them
            expect(build({ archive: 'jingle', id: 100, name: 'x' })).toThrow(/jingle 100 is already/);
            expect(build({ archive: 'song', id: 16, name: 'x' })).toThrow(/song 16 is already/);
            expect(build({ archive: 'song', id: 700, name: 'Lightwalk' })).toThrow(/hashes like song 74/);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it('serves a soundbank as archive 13: slices in id order, each within what the client stores, and none without one', () => {
        const dir = mkdtempSync(join(tmpdir(), 'runejs-built-soundbank-'));
        try {
            const fresh = new ItemRegistry(registry.toJSON());
            // Random bytes, which gzip cannot shrink: the worst case for the client's limits.
            const soundbank = randomBytes(2 * SOUNDBANK_SLICE + 100_000);
            const built = buildCache({ sourceCacheDir: cacheDir, builtCacheDir: dir, items, registry: fresh, soundbank });
            expect(built.changed).toBe(true);

            const store = Js5Store.open(dir);
            const table = store.referenceTable(13);
            expect(table.format).toBe(5);
            expect(table.settings).toBe(0);
            expect([...table.groups.keys()]).toEqual([0, 1, 2]);
            const slices = [0, 1, 2].map(group => {
                expect(table.groups.get(group)!.children.map(child => child.id)).toEqual([0]);
                const stored = store.read(13, group)!;
                expect(stored.length).toBeLessThanOrEqual(1_000_000);
                const slice = store.groupFiles(13, group).get(0)!;
                expect(slice.length).toBeLessThan(2_000_000);
                return slice;
            });
            expect(Buffer.concat(slices).equals(soundbank)).toBe(true);

            // The update server's table lists it after the 13 archives the login block names
            const crcs = referenceTableCrcs(dir);
            expect(crcs).toHaveLength(14);
            expect(crcs[13]).not.toBe(0);

            expect(buildCache({ sourceCacheDir: cacheDir, builtCacheDir: dir, items, registry: fresh, soundbank }).changed).toBe(false);

            // Without the soundbank again, archive 13 is gone, file and table
            expect(buildCache({ sourceCacheDir: cacheDir, builtCacheDir: dir, items, registry: fresh }).changed).toBe(true);
            expect(existsSync(join(dir, 'main_file_cache.idx13'))).toBe(false);
            expect(referenceTableCrcs(dir)).toHaveLength(13);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it('refuses a data file the clients it admits would not take, and builds it for release 5 and later alone', () => {
        const dir = mkdtempSync(join(tmpdir(), 'runejs-built-too-big-'));
        try {
            const fresh = new ItemRegistry(registry.toJSON());
            const soundbank = randomBytes(MAX_DATA_FILE - statSync(join(cacheDir, 'main_file_cache.dat2')).size + 1_000_000);
            const build = (minimumClientVersion?: number) =>
                buildCache({
                    sourceCacheDir: cacheDir,
                    builtCacheDir: dir,
                    items,
                    registry: fresh,
                    soundbank,
                    maxDataFile: dataFileLimit(minimumClientVersion),
                });
            expect(dataFileLimit(undefined)).toBe(MAX_DATA_FILE);
            expect(dataFileLimit(4)).toBe(MAX_DATA_FILE);
            expect(dataFileLimit(5)).toBe(MAX_DATA_FILE_V5);
            // Every client that sends a release id at login came after release 5
            expect(dataFileLimit(undefined, 26121801)).toBe(MAX_DATA_FILE_V5);
            expect(dataFileLimit(undefined, 0)).toBe(MAX_DATA_FILE);
            expect(() => build(4)).toThrow(
                /more than the client takes \(52428800\)\. Release 5 and later take 268435456: set the server config's minimumClientRelease \(or minimumClientVersion to 5\)/,
            );

            const large = build(5);
            expect(large.changed).toBe(true);
            expect(statSync(join(dir, 'main_file_cache.dat2')).size).toBeGreaterThan(MAX_DATA_FILE);
            expect(build(5).changed).toBe(false);
            // The same build, once the server admits older clients again, is not served as it is: it is refused
            expect(() => build(undefined)).toThrow(/more than the client takes/);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it('builds every 435 NPC from config exactly as the 435 cache defines it', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'runejs-built-npcs-'));
        try {
            const npcRegistry = new NpcRegistry(JSON.parse(readFileSync(resolve('data/config/npc-registry.json'), 'utf8')));
            const { definitions } = await loadNpcConfigurations(resolve('data/config/npcs'), npcRegistry);
            const fresh = new ItemRegistry(registry.toJSON());
            buildCache({
                sourceCacheDir: cacheDir,
                builtCacheDir: dir,
                items,
                registry: fresh,
                npcs: { definitions, registry: npcRegistry },
            });
            const built = Js5Store.open(dir).groupFiles(2, 9);
            const source = Js5Store.open(cacheDir).groupFiles(2, 9);
            expect(built.size).toBe(source.size);
            const differing = [...source]
                .filter(([id, file]) => !isDeepStrictEqual(decodeNpcFile(id, built.get(id)!), decodeNpcFile(id, file)))
                .map(([id]) => id);
            expect(differing).toEqual([]);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it('writes every 435 object byte for byte, and an object content defines at its registered id', () => {
        const dir = mkdtempSync(join(tmpdir(), 'runejs-built-objects-'));
        try {
            const objectRegistry = new ObjectRegistry(JSON.parse(readFileSync(resolve('data/config/object-registry.json'), 'utf8')));
            const objectsBefore = objectRegistry.latestVersion('objects');
            const stoneId = objectRegistry.assign('pack:standing_stone');
            const stone = Object.assign(new ObjectDefinition(), {
                gameId: stoneId,
                name: 'Standing stone',
                options: ['Read', null, null, null, null],
            });
            const fresh = new ItemRegistry(registry.toJSON());
            buildCache({
                sourceCacheDir: cacheDir,
                builtCacheDir: dir,
                items,
                registry: fresh,
                objects: { definitions: new Map([[stoneId, stone]]), registry: objectRegistry },
            });
            const built = Js5Store.open(dir).groupFiles(2, 6);
            const source = Js5Store.open(cacheDir).groupFiles(2, 6);
            expect([...source].filter(([id, file]) => !built.get(id)!.equals(file)).map(([id]) => id)).toEqual([]);
            expect(decodeObjectFile(stoneId, built.get(stoneId)!)).toEqual(stone);
            expect(objectRegistry.latestVersion('objects')).toBe(objectsBefore + 1);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it("writes a mod's raw files at their numbers, its sequences only into group 64, and group 12 as the 435's", () => {
        const dir = mkdtempSync(join(tmpdir(), 'runejs-built-mod-cache-'));
        try {
            const sequences = new KindRegistry(
                'sequences',
                JSON.parse(readFileSync(resolve('data/config/registry/sequences.json'), 'utf8')),
            );
            const sequencesBefore = sequences.latestVersion('sequences');
            const walk = Object.assign(new SequenceDefinition(), {
                gameId: 7016,
                frames: [{ length: 4, frame: 1341 * 65536 }],
                frameSounds: [1],
            });
            const groups = {
                models: new Map([[27660, Buffer.from([1, 2, 3])]]),
                framemaps: new Map([[1202, Buffer.from([9, 9])]]),
                frames: new Map([
                    [
                        1341,
                        new Map([
                            [0, Buffer.from([0x04, 0xb2, 7])],
                            [3, Buffer.from([0x04, 0xb2, 8])],
                        ]),
                    ],
                ]),
                sequences: new Map([[7016, walk]]),
                varbits: new Map(),
                varps: new Map(),
                spotanims: new Map(),
                sounds: new Map(),
                songs: [],
                squares: new Map(),
                bytes: { gwd: 10 },
            };
            const fresh = () => new ItemRegistry(registry.toJSON());
            expect(() =>
                buildCache({
                    sourceCacheDir: cacheDir,
                    builtCacheDir: dir,
                    items,
                    registry: fresh(),
                    modCache: { groups, sequences, sequenceFormat: '435' },
                }),
            ).toThrow(/Mods bring sequences, which only group 64 holds: set the server config's sequenceFormat to 'newer'/);

            const built = buildCache({
                sourceCacheDir: cacheDir,
                builtCacheDir: dir,
                items,
                registry: fresh(),
                modCache: { groups, sequences, sequenceFormat: 'newer' },
            });
            expect(built.archives).toEqual([0, 1, 2, 7]);
            const store = Js5Store.open(dir);
            expect(store.groupFiles(7, 27660).get(0)).toEqual(Buffer.from([1, 2, 3]));
            expect(store.groupFiles(1, 1202).get(0)).toEqual(Buffer.from([9, 9]));
            expect([...store.groupFiles(0, 1341).keys()]).toEqual([0, 3]);
            // Group 12 is the 435's, byte for byte, without the mod's sequence: every client reads it
            const source = Js5Store.open(cacheDir).groupFiles(2, 12);
            const group12 = store.groupFiles(2, 12);
            expect(group12.size).toBe(source.size);
            expect([...source].filter(([id, file]) => !file.equals(group12.get(id)!)).map(([id]) => id)).toEqual([]);
            // Group 64 holds every sequence in the newer format: the mod's at its number, every 435 one the same sequence
            expect(store.referenceTable(2).groups.has(NEWER_SEQUENCE_GROUP)).toBe(true);
            const group64 = store.groupFiles(2, NEWER_SEQUENCE_GROUP);
            expect(decodeSequenceFile(7016, group64.get(7016)!, 'newer')).toEqual(walk);
            const differing = [...source]
                .filter(
                    ([id, file]) =>
                        !isDeepStrictEqual(decodeSequenceFile(id, group64.get(id)!, 'newer'), decodeSequenceFile(id, file, '435')),
                )
                .map(([id]) => id);
            expect(differing).toEqual([]);
            expect(sequences.latestVersion('sequences')).toBe(sequencesBefore + 1);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it("adds a mod's sounds to archive 4 at their numbers, the 435's untouched, and lists the archive", () => {
        const dir = mkdtempSync(join(tmpdir(), 'runejs-built-sounds-'));
        try {
            const source = Js5Store.open(cacheDir);
            const gong = source.groupFiles(4, 71).get(0)!;
            const built = buildCache({
                sourceCacheDir: cacheDir,
                builtCacheDir: dir,
                items,
                registry: new ItemRegistry(registry.toJSON()),
                modCache: {
                    groups: { ...emptyModCacheGroups(), sounds: new Map([[3239, gong]]), bytes: { gwd: gong.length } },
                    sequences: new KindRegistry('sequences'),
                    sequenceFormat: '435',
                },
            });
            expect(built.archives).toEqual([2, 4]);
            const store = Js5Store.open(dir);
            expect(store.groupFiles(4, 3239).get(0)).toEqual(gong);
            expect(store.referenceTable(4).groups.size).toBe(3240);
            const changed = [...source.referenceTable(4).groups.keys()].filter(
                id => !store.groupFiles(4, id).get(0)!.equals(source.groupFiles(4, id).get(0)!),
            );
            expect(changed).toEqual([]);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it("builds no group 64 on the 435 format, and leaves group 12 the 435's", () => {
        const dir = mkdtempSync(join(tmpdir(), 'runejs-built-435-sequences-'));
        try {
            const sequences = new KindRegistry(
                'sequences',
                JSON.parse(readFileSync(resolve('data/config/registry/sequences.json'), 'utf8')),
            );
            const groups = {
                models: new Map(),
                framemaps: new Map(),
                frames: new Map(),
                sequences: new Map(),
                varbits: new Map(),
                varps: new Map(),
                spotanims: new Map(),
                sounds: new Map(),
                songs: [],
                squares: new Map(),
                bytes: {},
            };
            buildCache({
                sourceCacheDir: cacheDir,
                builtCacheDir: dir,
                items,
                registry: new ItemRegistry(registry.toJSON()),
                modCache: { groups, sequences, sequenceFormat: '435' },
            });
            const built = Js5Store.open(dir);
            expect(built.referenceTable(2).groups.has(NEWER_SEQUENCE_GROUP)).toBe(false);
            // Group 12 untouched: the same stored container, so the same CRC and version in the table
            const source = Js5Store.open(cacheDir);
            expect(built.read(2, 12)).toEqual(source.read(2, 12));
            expect(built.referenceTable(2).groups.get(12)).toEqual(source.referenceTable(2).groups.get(12));
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it("writes a mod's map squares into archive 5 by name: a 435 square where it was, a new one at the next ids", () => {
        const dir = mkdtempSync(join(tmpdir(), 'runejs-built-squares-'));
        try {
            const sequences = new KindRegistry(
                'sequences',
                JSON.parse(readFileSync(resolve('data/config/registry/sequences.json'), 'utf8')),
            );
            const squares = new Map([
                ['30_30', { map: Buffer.from('new terrain'), locs: Buffer.from([0]) }],
                ['50_50', { map: Buffer.from('replaced terrain'), locs: Buffer.from([0]) }],
            ]);
            const groups = {
                models: new Map(),
                framemaps: new Map(),
                frames: new Map(),
                sequences: new Map(),
                varbits: new Map(),
                varps: new Map(),
                spotanims: new Map(),
                sounds: new Map(),
                songs: [],
                squares,
                bytes: {},
            };
            const built = buildCache({
                sourceCacheDir: cacheDir,
                builtCacheDir: dir,
                items,
                registry: new ItemRegistry(registry.toJSON()),
                modCache: { groups, sequences, sequenceFormat: '435' },
            });
            expect(built.archives).toContain(5);
            const before = Js5Store.open(cacheDir).referenceTable(5).groups;
            const after = Js5Store.open(dir).referenceTable(5).groups;
            const idOf = (table: typeof before, name: string) => [...table].find(([, group]) => group.nameHash === nameHash(name))?.[0];
            const top = Math.max(...before.keys());
            expect(idOf(after, 'm50_50')).toBe(idOf(before, 'm50_50'));
            expect(idOf(after, 'l50_50')).toBe(idOf(before, 'l50_50'));
            expect([idOf(after, 'm30_30'), idOf(after, 'l30_30')]).toEqual([top + 1, top + 2]);
            expect(after.size).toBe(before.size + 2);
            const store = Js5Store.open(dir);
            expect(store.groupFiles(5, idOf(after, 'm30_30')!).get(0)).toEqual(Buffer.from('new terrain'));
            expect(store.groupFiles(5, idOf(after, 'm50_50')!).get(0)).toEqual(Buffer.from('replaced terrain'));
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it("adds a mod's varbits and varps to config groups 14 and 16, the 435's byte for byte, and moves their versions", () => {
        const dir = mkdtempSync(join(tmpdir(), 'runejs-built-vars-'));
        try {
            const sequences = new KindRegistry(
                'sequences',
                JSON.parse(readFileSync(resolve('data/config/registry/sequences.json'), 'utf8')),
            );
            const varbits = new KindRegistry('varbits', JSON.parse(readFileSync(resolve('data/config/registry/varbits.json'), 'utf8')));
            const varps = new KindRegistry('varps', JSON.parse(readFileSync(resolve('data/config/registry/varps.json'), 'utf8')));
            const spotanims = new KindRegistry(
                'spotanims',
                JSON.parse(readFileSync(resolve('data/config/registry/spotanims.json'), 'utf8')),
            );
            const before = [varbits.latestVersion('varbits'), varps.latestVersion('varps'), spotanims.latestVersion('spotanims')];
            const groups = {
                ...emptyModCacheGroups(),
                varbits: new Map([[2866, encodeVarbitFile({ gameId: 2866, varp: 911, lowBit: 0, highBit: 7 })]]),
                varps: new Map([[911, encodeVarpFile({ gameId: 911 })]]),
                spotanims: new Map([[877, encodeSpotAnimFile({ gameId: 877, model: 27660, sequence: 7022 })]]),
            };
            buildCache({
                sourceCacheDir: cacheDir,
                builtCacheDir: dir,
                items,
                registry: new ItemRegistry(registry.toJSON()),
                modCache: { groups, sequences, sequenceFormat: '435', varbits, varps, spotanims },
            });
            const built = Js5Store.open(dir);
            const source = Js5Store.open(cacheDir);
            for (const [group, added] of [
                [14, 2866],
                [16, 911],
                [13, 877],
            ]) {
                const files = built.groupFiles(2, group);
                expect(files.size).toBe(added + 1);
                expect([...source.groupFiles(2, group)].filter(([id, file]) => !file.equals(files.get(id)!))).toEqual([]);
            }
            expect(decodeVarbitFile(2866, built.groupFiles(2, 14).get(2866)!)).toMatchObject({ varp: 911, highBit: 7 });
            // Each group one past every build its registry records
            expect([varbits.latestVersion('varbits'), varps.latestVersion('varps'), spotanims.latestVersion('spotanims')]).toEqual(
                before.map(version => version + 1),
            );
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
