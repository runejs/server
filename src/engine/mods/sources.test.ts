import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { checkoutHead, fetchedModDir, isInsideRepository, locateMods, parseModsConfig, urlHasCredentials } from './sources';

const COMMIT = 'a'.repeat(40);
const OTHER = 'b'.repeat(40);

describe('the server config’s mods', () => {
    describe('read', () => {
        it('takes no mods list as every local folder', () => {
            expect(parseModsConfig(undefined)).toEqual({ remote: {}, problems: [] });
        });

        it('keeps today’s list of namespaces, every one local', () => {
            expect(parseModsConfig(['promises', 'gwd'])).toEqual({ enabled: ['promises', 'gwd'], remote: {}, problems: [] });
        });

        it('takes a map of namespaces to local folders and git dependencies', () => {
            const remote = { git: 'git@github.com:someone/pack.git', ref: 'main', commit: COMMIT };
            expect(parseModsConfig({ promises: 'local', pack: remote })).toEqual({
                enabled: ['promises', 'pack'],
                remote: { pack: remote },
                problems: [],
            });
        });

        it.each([
            ['a short sha', { git: 'https://example.com/pack.git', commit: 'abc1234' }],
            ['a branch for a commit', { git: 'https://example.com/pack.git', commit: 'main' }],
            ['an upper case sha', { git: 'https://example.com/pack.git', commit: COMMIT.toUpperCase() }],
            ['no commit at all', { git: 'https://example.com/pack.git', ref: 'main' }],
        ])('refuses %s: the commit is the lock', (_, entry) => {
            const { problems } = parseModsConfig({ pack: entry });
            expect(problems.join(' ')).toMatch(/mods\.pack/);
        });

        it('refuses a token or a user in the URL, and an entry with fields it does not know', () => {
            expect(parseModsConfig({ pack: { git: 'https://ghp_secret@github.com/a/b.git', commit: COMMIT } }).problems.join(' ')).toMatch(
                /credential helper/,
            );
            expect(parseModsConfig({ pack: { git: 'git@github.com:a/b.git', commit: COMMIT, token: 'x' } }).problems).not.toEqual([]);
        });

        it('refuses a key that is not a mod namespace', () => {
            expect(parseModsConfig({ rs: 'local' }).problems).not.toEqual([]);
            expect(parseModsConfig({ 'Bad Name': 'local' }).problems).not.toEqual([]);
        });
    });

    describe('a folder inside the repository', () => {
        it.each([
            ['mods/gwd', true],
            ['gwd', true],
            ['../gwd', false],
            ['mods/../../etc', false],
            ['/srv/gwd', false],
            ['./gwd', false],
            ['mods//gwd', false],
            ['mods\\gwd', false],
            ['', false],
        ])('%s: %s', (path, inside) => {
            expect(isInsideRepository(path)).toBe(inside);
        });

        it('is refused in the config when it leaves the repository', () => {
            expect(
                parseModsConfig({ pack: { git: 'git@github.com:a/b.git', commit: COMMIT, path: '../elsewhere' } }).problems.join(' '),
            ).toMatch(/mods\.pack\.path/);
        });
    });

    describe('credentials in a URL', () => {
        it.each([
            ['git@github.com:a/b.git', false],
            ['ssh://git@github.com/a/b.git', false],
            ['https://github.com/a/b.git', false],
            ['file:///srv/mods/pack.git', false],
            ['https://token@github.com/a/b.git', true],
            ['https://user:pass@github.com/a/b.git', true],
            ['ssh://git:secret@github.com/a/b.git', true],
        ])('%s: %s', (url, has) => {
            expect(urlHasCredentials(url)).toBe(has);
        });
    });

    describe('located', () => {
        let root: string;
        let modsDir: string;
        let cacheDir: string;

        /** A fetched checkout with its HEAD at `head`, as git leaves one: detached, the sha in .git/HEAD. */
        const fetched = (namespace: string, commit: string, head = commit): string => {
            const dir = fetchedModDir(cacheDir, namespace, commit);
            mkdirSync(join(dir, '.git'), { recursive: true });
            writeFileSync(join(dir, '.git', 'HEAD'), `${head}\n`);
            return dir;
        };

        beforeEach(() => {
            root = mkdtempSync(join(tmpdir(), 'runejs-mod-sources-'));
            modsDir = join(root, 'mods');
            cacheDir = join(root, 'cache');
            mkdirSync(modsDir);
        });

        afterEach(() => {
            rmSync(root, { recursive: true, force: true });
        });

        const remote = (extra: Record<string, unknown> = {}) =>
            parseModsConfig({ pack: { git: 'file:///srv/pack.git', commit: COMMIT, ...extra } });

        it('finds a fetched checkout at its locked commit', () => {
            const dir = fetched('pack', COMMIT);
            expect(locateMods(remote(), modsDir, cacheDir)).toEqual({ enabled: ['pack'], dirs: { pack: dir }, problems: [] });
        });

        it('loads a mod from its folder inside the checkout', () => {
            const dir = fetched('pack', COMMIT);
            mkdirSync(join(dir, 'mods', 'pack'), { recursive: true });
            expect(locateMods(remote({ path: 'mods/pack' }), modsDir, cacheDir).dirs).toEqual({ pack: join(dir, 'mods', 'pack') });
        });

        it('refuses a folder the commit does not have', () => {
            fetched('pack', COMMIT);
            expect(locateMods(remote({ path: 'mods/pack' }), modsDir, cacheDir).problems.join(' ')).toMatch(/has no folder mods\/pack/);
        });

        it('reads a checkout’s HEAD through a branch ref too', () => {
            const dir = fetchedModDir(cacheDir, 'pack', COMMIT);
            mkdirSync(join(dir, '.git', 'refs', 'heads'), { recursive: true });
            writeFileSync(join(dir, '.git', 'HEAD'), 'ref: refs/heads/main\n');
            writeFileSync(join(dir, '.git', 'refs', 'heads', 'main'), `${COMMIT}\n`);
            expect(checkoutHead(dir)).toBe(COMMIT);
        });

        it('says to fetch a commit that is not fetched', () => {
            expect(locateMods(remote(), modsDir, cacheDir).problems.join(' ')).toMatch(/not fetched.*npm run mods:fetch/);
        });

        it('refuses a checkout whose HEAD is not the locked commit', () => {
            fetched('pack', COMMIT, OTHER);
            expect(locateMods(remote(), modsDir, cacheDir).problems.join(' ')).toMatch(
                new RegExp(`holds ${OTHER}, not the locked ${COMMIT}`),
            );
        });

        it('refuses a local folder with a git mod’s namespace', () => {
            fetched('pack', COMMIT);
            mkdirSync(join(modsDir, 'pack'));
            expect(locateMods(remote(), modsDir, cacheDir).problems.join(' ')).toMatch(/also a folder.*local-override/);
        });

        it('loads the local folder instead when the entry is a development override', () => {
            mkdirSync(join(modsDir, 'pack'));
            expect(locateMods(remote({ 'local-override': true }), modsDir, cacheDir)).toEqual({
                enabled: ['pack'],
                dirs: {},
                problems: [],
            });
        });

        it('refuses a development override with no folder to load', () => {
            expect(locateMods(remote({ 'local-override': true }), modsDir, cacheDir).problems.join(' ')).toMatch(/no .* to load instead/);
        });
    });
});
