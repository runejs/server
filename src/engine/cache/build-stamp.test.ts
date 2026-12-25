import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { ItemDetails } from '@engine/config/item-config';
import { ItemRegistry } from '@engine/config/item-registry';
import { KindRegistry } from '@engine/config/kind-registries';
import { LiveRegistry } from '@engine/config/live-registry';
import { NpcRegistry } from '@engine/config/npc-registry';
import { ObjectRegistry } from '@engine/config/object-registry';
import { emptyModCacheGroups } from '@engine/mods/cache-files';
import { logger } from '@runejs/common';
import { type BuildCacheOptions, buildCache } from './build-cache';
import { BUILD_STAMP_FILE, builderHash, builtFiles, hashFolder } from './build-stamp';
import { ItemConfig } from './item-codec';
import { NpcDefinition } from './npc-codec';
import { ObjectDefinition } from './object-codec';

const cacheDir = resolve('cache');
const describeWithCache = existsSync(join(cacheDir, 'main_file_cache.dat2')) ? describe : describe.skip;

/** An item of its own at a number, which is all the builder reads of one. */
const item = (gameId: number, name: string): ItemDetails =>
    Object.assign(new ItemDetails(), { gameId, definition: Object.assign(new ItemConfig(), { gameId, name }) });
const registryOf = <T>(kind: new (data: never, options?: never) => T, file: string): T =>
    new kind(JSON.parse(readFileSync(resolve('data/config', file), 'utf8')) as never);

/**
 * A cache built on one machine and shipped to another (deploy/host/deploy.sh): used there when all it was made from is the same,
 * built again when anything is not. The builds here have an item or two, so each takes a moment.
 */
describeWithCache('a cache built elsewhere', () => {
    let work: string;
    let shipped: string;
    let options: BuildCacheOptions;
    let told: string[];

    beforeAll(() => {
        work = mkdtempSync(join(tmpdir(), 'runejs-shipped-'));
        shipped = join(work, 'shipped');
        options = {
            sourceCacheDir: cacheDir,
            builtCacheDir: shipped,
            items: { a: item(1, 'One') },
            registry: registryOf(ItemRegistry as never, 'item-registry.json'),
            mods: ['gwd 1.0.0 aaaa'],
            soundbank: Buffer.from('a soundbank'),
            songs: [{ key: 'rs:song', archive: 'song', id: 20_000, name: 'a song of ours', midi: Buffer.from('midi') }],
            npcs: {
                definitions: new Map([[1, Object.assign(new NpcDefinition(), { gameId: 1, name: 'Man' })]]),
                registry: registryOf(NpcRegistry as never, 'npc-registry.json'),
            },
            objects: {
                definitions: new Map([[1, Object.assign(new ObjectDefinition(), { gameId: 1, name: 'Door' })]]),
                registry: registryOf(ObjectRegistry as never, 'object-registry.json'),
            },
            modCache: {
                groups: { ...emptyModCacheGroups(), models: new Map([[30_000, Buffer.from([1, 2, 3])]]) },
                sequences: new KindRegistry('sequences', JSON.parse(readFileSync(resolve('data/config/registry/sequences.json'), 'utf8'))),
                sequenceFormat: '435',
            },
        } as BuildCacheOptions;
        expect(buildCache(options).changed).toBe(true);
    });

    beforeEach(() => {
        told = [];
        jest.spyOn(logger, 'info').mockImplementation(((line: string) => void told.push(line)) as never);
    });

    afterEach(() => jest.restoreAllMocks());

    afterAll(() => rmSync(work, { recursive: true, force: true }));

    let copies = 0;
    /** The shipped cache as another machine gets it. */
    const arrived = (): string => {
        const dir = join(work, `arrived-${copies++}`);
        cpSync(shipped, dir, { recursive: true });
        return dir;
    };

    /** Builds with something changed over the shipped cache: built again, for that reason. */
    const buildsAgain = (change: Partial<BuildCacheOptions>, reason: string): void => {
        const dir = arrived();
        expect(buildCache({ ...options, ...change, builtCacheDir: dir }).changed).toBe(true);
        expect(told[0]).toContain(`was built from something else (${reason})`);
        rmSync(dir, { recursive: true });
    };

    it('is used as it is where everything is the same, by a server that may not record a build', () => {
        const dir = arrived();
        const registry = new ItemRegistry(options.registry.toJSON(), { readonly: true });
        const { changed } = buildCache({ ...options, registry, builtCacheDir: dir });
        expect(changed).toBe(false);
        expect(told).toEqual([]);
    });

    it('comes out as in an empty folder when it is built again', () => {
        const change = { items: { a: item(1, 'Other') }, soundbank: undefined };
        const [over, empty] = [arrived(), join(work, 'empty')];
        buildCache({ ...options, ...change, builtCacheDir: over });
        buildCache({ ...options, ...change, builtCacheDir: empty });
        expect(builtFiles(over)).toEqual(builtFiles(empty));
    });

    it('is built again when an item in the configs differs', () => {
        buildsAgain({ items: { a: item(1, 'Another') } }, 'hash, versions');
    });

    it('is built again when a live item took the number, and the item has another', () => {
        buildsAgain({ items: { a: item(2, 'One') } }, 'hash, versions');
    });

    it("is built again when this server's live layer gave the same group another version", () => {
        const { hash } = JSON.parse(readFileSync(join(shipped, BUILD_STAMP_FILE), 'utf8'));
        const data = options.registry.toJSON();
        const registry = new ItemRegistry({ ...data, builds: { ...data.builds, items: {} } }, { readonly: true });
        registry.attachLive(LiveRegistry.inMemory({ moves: {}, builds: { items: { version: 999, hash } } }));
        buildsAgain({ registry }, 'versions');
    });

    it("is built again when an NPC or a mod's object differs", () => {
        const { npcs, objects } = options;
        const guard = new Map([[1, Object.assign(new NpcDefinition(), { gameId: 1, name: 'Guard' })]]);
        buildsAgain({ npcs: { ...npcs!, definitions: guard } }, 'npcs, versions');
        told = [];
        const gate = new Map([[1, Object.assign(new ObjectDefinition(), { gameId: 1, name: 'Gate' })]]);
        buildsAgain({ objects: { ...objects!, definitions: gate } }, 'objects, versions');
    });

    it("is built again when a mod's files, its commit or the mods loaded differ", () => {
        const groups = { ...emptyModCacheGroups(), models: new Map([[30_000, Buffer.from([1, 2, 4])]]) };
        buildsAgain({ modCache: { ...options.modCache!, groups } }, 'modCache');
        for (const mods of [['gwd 1.0.0 bbbb'], ['gwd 1.0.1 aaaa'], [], ['gwd 1.0.0 aaaa', 'promises 1.2.0 promises']]) {
            told = [];
            buildsAgain({ mods }, 'mods');
        }
    });

    it('is built again when the sequence format differs', () => {
        buildsAgain({ modCache: { ...options.modCache!, sequenceFormat: 'newer' } }, 'modCache');
    });

    it('is built again when the soundbank or a song differs, or the soundbank is gone', () => {
        buildsAgain({ soundbank: Buffer.from('b soundbank') }, 'soundbank');
        told = [];
        buildsAgain({ soundbank: undefined }, 'soundbank');
        told = [];
        buildsAgain({ songs: [{ ...options.songs![0], midi: Buffer.from('other') }] }, 'music');
    });

    it('is built again when the source cache differs, in the game or in the file names beside it', () => {
        for (const name of ['main_file_cache.dat2', 'file-names.properties']) {
            const source = join(work, `source-${name}`);
            cpSync(cacheDir, source, { recursive: true });
            appendFileSync(join(source, name), '\n');
            told = [];
            buildsAgain({ sourceCacheDir: source }, 'source');
            rmSync(source, { recursive: true });
        }
    });

    it("is built again when the builder that made it was another's version", () => {
        const dir = arrived();
        const path = join(dir, BUILD_STAMP_FILE);
        const stamp = JSON.parse(readFileSync(path, 'utf8'));
        expect(stamp.builder).toBe(builderHash());
        writeFileSync(path, JSON.stringify({ ...stamp, builder: 'older' }));
        expect(buildCache({ ...options, builtCacheDir: dir }).changed).toBe(true);
        expect(told[0]).toContain('(builder)');
    });

    it('takes the builder for another when its code changes, and not when a test or a source map does', () => {
        const code = join(work, 'code');
        mkdirSync(join(code, 'js5'), { recursive: true });
        writeFileSync(join(code, 'js5', 'container.js'), 'one');
        const wanted = (name: string) => name.endsWith('.js');
        const before = hashFolder(code, wanted);
        writeFileSync(join(code, 'js5', 'container.js.map'), 'map');
        writeFileSync(join(code, '.DS_Store'), 'finder');
        expect(hashFolder(code, wanted)).toBe(before);
        writeFileSync(join(code, 'js5', 'container.js'), 'two');
        expect(hashFolder(code, wanted)).not.toBe(before);
    });

    it('is built again when it is missing, cut short, changed or has a file too many', () => {
        const right = builtFiles(shipped);
        const dat = 'main_file_cache.dat2';
        const breakages: [string, (dir: string) => void][] = [
            ['nothing there', dir => rmSync(dir, { recursive: true })],
            [
                'an empty folder',
                dir => {
                    rmSync(dir, { recursive: true });
                    mkdirSync(dir);
                    writeFileSync(join(dir, '.keep'), '');
                },
            ],
            ['no stamp', dir => rmSync(join(dir, BUILD_STAMP_FILE))],
            ['half a stamp', dir => truncateSync(join(dir, BUILD_STAMP_FILE), 40)],
            ['an empty stamp', dir => writeFileSync(join(dir, BUILD_STAMP_FILE), 'null')],
            ['a stamp of before', dir => writeFileSync(join(dir, BUILD_STAMP_FILE), '{"hash":"x","version":1,"crc":1,"itemCount":1}')],
            ['no data file', dir => rmSync(join(dir, dat))],
            ['a data file cut short', dir => truncateSync(join(dir, dat), 1_000_000)],
            [
                'one byte changed',
                dir => {
                    const bytes = readFileSync(join(dir, dat));
                    bytes[5_000_000] ^= 1;
                    writeFileSync(join(dir, dat), bytes);
                },
            ],
            ['an index gone', dir => rmSync(join(dir, 'main_file_cache.idx13'))],
            ['an index too many', dir => writeFileSync(join(dir, 'main_file_cache.idx14'), 'x')],
        ];
        for (const [what, breakIt] of breakages) {
            const dir = arrived();
            breakIt(dir);
            expect([what, buildCache({ ...options, builtCacheDir: dir }).changed]).toEqual([what, true]);
            expect([what, builtFiles(dir)]).toEqual([what, right]);
            expect([what, buildCache({ ...options, builtCacheDir: dir }).changed]).toEqual([what, false]);
            rmSync(dir, { recursive: true });
        }
    });
});
