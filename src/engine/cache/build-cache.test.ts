import { existsSync, mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { isDeepStrictEqual } from 'util';
import { loadItemConfigurations } from '@engine/config/item-config';
import { ItemRegistry } from '@engine/config/item-registry';
import { buildCache } from './build-cache';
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
});
