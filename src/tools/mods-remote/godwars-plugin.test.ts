import { mkdirSync, mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { readModCacheFiles } from '@engine/mods/cache-files';
import { loadMods } from '@engine/mods/manifest';
import { DEFAULT_MODS_LOCK_PATH, locateMods, parseModsConfig, readModsLock } from '@engine/mods/sources';
import { buildHooksOf } from '../mods-build';
import { checkoutProblem, fetchMod } from './remote';

/**
 * The first real git mod: the God Wars Dungeon, split out of mods/gwd into its own repository, whose root is the mod,
 * at the commit mods.lock.json pins. Fetched from GitHub into a fresh folder, so it runs only when asked for
 * (RUNEJS_REMOTE_MOD_TEST=1); every other test of git mods is offline.
 */
const describeOnline = process.env.RUNEJS_REMOTE_MOD_TEST === '1' ? describe : describe.skip;

describeOnline('the God Wars Dungeon plugin, from GitHub', () => {
    const GODWARS = readModsLock(DEFAULT_MODS_LOCK_PATH).remote.gwd;

    let root: string;

    beforeAll(() => {
        root = mkdtempSync(join(tmpdir(), 'runejs-godwars-plugin-'));
    });

    afterAll(() => {
        rmSync(root, { recursive: true, force: true });
    });

    it('fetches the locked commit and loads it as the gwd mod, cache files and hooks', () => {
        expect(GODWARS?.git).toBe('https://github.com/Promises/runejs-godwars-dungeon-plugin.git');
        const modsDir = join(root, 'mods');
        const cacheDir = join(root, 'cache');
        mkdirSync(modsDir);

        const dir = fetchMod('gwd', GODWARS, cacheDir);
        expect(checkoutProblem(dir, GODWARS.commit)).toBeNull();

        const { dirs, problems } = locateMods(parseModsConfig({ gwd: GODWARS }), modsDir, cacheDir);
        expect(problems).toEqual([]);
        // gwd's sequences need the newer format, so only a server offering it loads the mod
        const [gwd, ...others] = loadMods(modsDir, ['gwd'], { sequenceFormat: 'newer' }, undefined, dirs);
        expect(others).toEqual([]);
        expect([gwd.namespace, gwd.dir, gwd.manifest.includes]).toEqual(['gwd', dir, { configs: true, hooks: true, cache: true }]);

        const cache = readModCacheFiles(gwd)!;
        expect(cache.models.size).toBeGreaterThan(0);
        expect(cache.sequences.size).toBeGreaterThan(0);
        expect(cache.squares.size).toBeGreaterThan(0);

        expect(buildHooksOf('gwd', gwd.dir, join(root, 'dist')).length).toBeGreaterThan(0);
    }, 180_000);
});
