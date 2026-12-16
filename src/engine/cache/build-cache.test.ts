import { existsSync, mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { isDeepStrictEqual } from 'util';
import { loadItemConfigurations } from '@engine/config/item-config';
import { ItemRegistry } from '@engine/config/item-registry';
import { buildCache, nameHash } from './build-cache';
import { decodeItemFile } from './item-codec';
import { Js5Store } from './js5';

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
        // The committed registry records the version of the committed config; adding an item moves it, not this test
        const recorded = registry.versions.items;
        const first = buildCache({ sourceCacheDir: cacheDir, builtCacheDir: builtDir, items, registry });
        expect(first.changed).toBe(true);
        expect(first.version).toBe(recorded);
        expect(registry.versions.items).toBe(recorded);
        expect(registry.hash.items).toBe(first.hash);

        const built = Js5Store.open(builtDir);
        const decoded = [...built.groupFiles(2, 10)].map(([id, file]) => decodeItemFile(id, file));
        expect(decoded.length).toBe(registry.nextFreeId);
        expect(decoded[1205].name).toBe('Bronze dagger');
        const canonical = (value: unknown) =>
            JSON.stringify(value, (_k, v) =>
                v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v,
            );
        const mismatches = Object.values(items).filter(item => canonical(decoded[item.gameId]) !== canonical(item.definition));
        expect(mismatches.map(item => item.key)).toEqual([]);
        expect(built.referenceTable(2).groups.get(10)!.version).toBe(recorded);
        expect(built.referenceTable(2).groups.get(10)!.crc).toBe(first.crc);

        // The same config again: nothing changes and the version stays.
        const again = buildCache({ sourceCacheDir: cacheDir, builtCacheDir: builtDir, items, registry });
        expect(again.changed).toBe(false);
        expect(again.version).toBe(recorded);

        // A changed definition: a new version, a new CRC.
        const dagger = items['rs:bronze_dagger'];
        dagger.definition.name = 'Bronze dagger (built)';
        const changed = buildCache({ sourceCacheDir: cacheDir, builtCacheDir: builtDir, items, registry });
        expect(changed.changed).toBe(true);
        expect(changed.version).toBe(recorded + 1);
        expect(changed.crc).not.toBe(first.crc);
        expect(decodeItemFile(1205, Js5Store.open(builtDir).groupFiles(2, 10).get(1205)!).name).toBe('Bronze dagger (built)');
    });

    it('with a read-only registry, builds only the group the registry records', () => {
        const recorded = registry.toJSON();
        const dir = mkdtempSync(join(tmpdir(), 'runejs-built-readonly-'));
        try {
            const readonly = new ItemRegistry(recorded, { readonly: true });
            const built = buildCache({ sourceCacheDir: cacheDir, builtCacheDir: dir, items, registry: readonly });
            expect(built.changed).toBe(true);
            expect(built.version).toBe(recorded.versions.items);
            expect(readonly.dirty).toBe(false);

            items['rs:bronze_dagger'].definition.name = 'Bronze dagger (unrecorded)';
            expect(() => buildCache({ sourceCacheDir: cacheDir, builtCacheDir: dir, items, registry: readonly })).toThrow(/read-only/);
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
            const midi = readFileSync(resolve('data/music/promises/mars_bringer_of_war.mid'));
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
            const midi = readFileSync(resolve('data/music/promises/mars_bringer_of_war.mid'));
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
});
