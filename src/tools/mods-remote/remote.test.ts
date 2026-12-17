import { execFileSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { ModError, loadMods } from '@engine/mods/manifest';
import { locateMods, parseModsConfig } from '@engine/mods/sources';
import { RemoteModError, checkoutProblem, fetchMod, resolveRef, updateLock } from './remote';

/**
 * Remote mods against a real git repository, served from a bare repository on disk (a file:// URL), so no network is
 * needed: fetched by commit, loaded as an ordinary mod, refused for a commit the repository does not have, for a
 * namespace that is not the config's, for a checkout changed after fetching; and a lock moved to what its ref names.
 */
describe('a mod fetched from git', () => {
    let root: string;
    let work: string;
    let bare: string;
    let url: string;
    let modsDir: string;
    let cacheDir: string;

    const run = (cwd: string, ...args: string[]): string =>
        execFileSync('git', ['-c', 'user.name=Mod Author', '-c', 'user.email=author@example.invalid', ...args], {
            cwd,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'],
        }).trim();

    const manifest = (namespace: string, version = '1.0.0') =>
        JSON.stringify({ namespace, description: 'A mod kept in git', version, includes: { configs: false, hooks: false, cache: false } });

    /** Commits the files to the working repository and pushes them to the bare one: the new commit's sha. */
    const commit = (files: Record<string, string>, message: string): string => {
        for (const [path, content] of Object.entries(files)) {
            writeFileSync(join(work, path), content);
        }
        run(work, 'add', '-A');
        run(work, 'commit', '--quiet', '-m', message);
        run(work, 'push', '--quiet', bare, 'main');
        return run(work, 'rev-parse', 'HEAD');
    };

    const located = (mods: unknown) => locateMods(parseModsConfig(mods), modsDir, cacheDir);

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), 'runejs-remote-mods-'));
        work = join(root, 'work');
        bare = join(root, 'pack.git');
        url = `file://${bare}`;
        modsDir = join(root, 'mods');
        cacheDir = join(root, 'cache');
        mkdirSync(work);
        mkdirSync(modsDir);
        run(root, 'init', '--quiet', '--bare', '-b', 'main', bare);
        run(work, 'init', '--quiet', '-b', 'main');
    });

    afterEach(() => {
        rmSync(root, { recursive: true, force: true });
    });

    it('loads the locked commit as an ordinary mod', () => {
        const sha = commit({ 'mod.json': manifest('pack') }, 'The pack');
        const dir = fetchMod('pack', { git: url, ref: 'main', commit: sha }, cacheDir);

        expect(checkoutProblem(dir, sha)).toBeNull();
        const { dirs, problems } = located({ pack: { git: url, ref: 'main', commit: sha } });
        expect(problems).toEqual([]);
        const mods = loadMods(modsDir, ['pack'], undefined, undefined, dirs);
        expect(mods.map(mod => [mod.namespace, mod.manifest.version, mod.dir])).toEqual([['pack', '1.0.0', dir]]);
    });

    it('loads a mod from a folder inside its repository', () => {
        mkdirSync(join(work, 'mods', 'pack'), { recursive: true });
        const sha = commit({ 'README.md': 'Mods', 'mods/pack/mod.json': manifest('pack') }, 'A repository of mods');
        const dir = fetchMod('pack', { git: url, commit: sha, path: 'mods/pack' }, cacheDir);

        const { dirs, problems } = located({ pack: { git: url, commit: sha, path: 'mods/pack' } });
        expect(problems).toEqual([]);
        expect(dirs).toEqual({ pack: join(dir, 'mods', 'pack') });
        expect(loadMods(modsDir, ['pack'], undefined, undefined, dirs).map(mod => mod.namespace)).toEqual(['pack']);
    });

    it('fetches exactly the locked commit, not what the branch holds now', () => {
        const first = commit({ 'mod.json': manifest('pack', '1.0.0') }, 'The pack');
        commit({ 'mod.json': manifest('pack', '2.0.0') }, 'The pack, again');

        const dir = fetchMod('pack', { git: url, ref: 'main', commit: first }, cacheDir);

        expect(JSON.parse(readFileSync(join(dir, 'mod.json'), 'utf8')).version).toBe('1.0.0');
    });

    it('uses a commit it has fetched without the network, offline too', () => {
        const sha = commit({ 'mod.json': manifest('pack') }, 'The pack');
        const dir = fetchMod('pack', { git: url, commit: sha }, cacheDir);
        rmSync(bare, { recursive: true, force: true });

        expect(fetchMod('pack', { git: url, commit: sha }, cacheDir)).toBe(dir);
        expect(fetchMod('pack', { git: url, commit: sha }, cacheDir, true)).toBe(dir);
    });

    it('refuses an offline build a commit it has not fetched', () => {
        const sha = commit({ 'mod.json': manifest('pack') }, 'The pack');
        expect(() => fetchMod('pack', { git: url, commit: sha }, cacheDir, true)).toThrow(/not in .*offline/);
    });

    it('refuses a commit the repository does not have, leaving nothing half-fetched', () => {
        commit({ 'mod.json': manifest('pack') }, 'The pack');
        const missing = 'f'.repeat(40);

        expect(() => fetchMod('pack', { git: url, ref: 'main', commit: missing }, cacheDir)).toThrow(RemoteModError);
        expect(() => fetchMod('pack', { git: url, ref: 'main', commit: missing }, cacheDir)).toThrow(/cannot fetch f{40}/);
        expect(existsSync(join(cacheDir, 'pack')) ? readdirSync(join(cacheDir, 'pack')) : []).toEqual([]);
        expect(located({ pack: { git: url, commit: missing } }).problems.join(' ')).toMatch(/not fetched/);
    });

    it('catches a mod whose namespace is not its key in the server config', () => {
        const sha = commit({ 'mod.json': manifest('other') }, 'Someone else’s mod');
        fetchMod('pack', { git: url, commit: sha }, cacheDir);
        const { dirs } = located({ pack: { git: url, commit: sha } });

        expect(() => loadMods(modsDir, ['pack'], undefined, undefined, dirs)).toThrow(ModError);
        expect(() => loadMods(modsDir, ['pack'], undefined, undefined, dirs)).toThrow(/names namespace other; a git mod's key/);
    });

    it('refuses a fetched checkout someone has changed', () => {
        const sha = commit({ 'mod.json': manifest('pack') }, 'The pack');
        const dir = fetchMod('pack', { git: url, commit: sha }, cacheDir);
        writeFileSync(join(dir, 'mod.json'), manifest('pack', '9.9.9'));

        expect(() => fetchMod('pack', { git: url, commit: sha }, cacheDir)).toThrow(/changes beside the locked commit/);
    });

    describe('the lock, moved', () => {
        it('follows a branch to the commit it names now', () => {
            const first = commit({ 'mod.json': manifest('pack') }, 'The pack');
            const config = join(root, 'server-config.json');
            writeFileSync(
                config,
                JSON.stringify({ port: 43594, mods: { promises: 'local', pack: { git: url, ref: 'main', commit: first } } }),
            );
            const second = commit({ 'mod.json': manifest('pack', '1.1.0') }, 'The pack, better');

            expect(updateLock(config, 'pack')).toEqual({ from: first, to: second });
            const written = JSON.parse(readFileSync(config, 'utf8'));
            expect(written).toEqual({ port: 43594, mods: { promises: 'local', pack: { git: url, ref: 'main', commit: second } } });
        });

        it('takes an annotated tag’s commit, not the tag object', () => {
            const sha = commit({ 'mod.json': manifest('pack') }, 'The pack');
            run(work, 'tag', '-a', 'v1.0.0', '-m', 'Release');
            run(work, 'push', '--quiet', bare, 'v1.0.0');

            expect(resolveRef(url, 'v1.0.0')).toBe(sha);
        });

        it('refuses a ref the repository does not have, and an entry with no ref', () => {
            const sha = commit({ 'mod.json': manifest('pack') }, 'The pack');
            const config = join(root, 'server-config.json');
            writeFileSync(
                config,
                JSON.stringify({ mods: { pack: { git: url, commit: sha }, gone: { git: url, ref: 'nowhere', commit: sha } } }),
            );

            expect(() => updateLock(config, 'pack')).toThrow(/no ref/);
            expect(() => updateLock(config, 'gone')).toThrow(/no branch or tag nowhere/);
            expect(() => updateLock(config, 'absent')).toThrow(/no git entry for absent/);
        });
    });
});
