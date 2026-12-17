import { execFileSync } from 'child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { activeMods, findItem } from '@engine/config/config-handler';
import { fetchMod } from '../tools/mods-remote/remote';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A mod as a git dependency (mods/README.md, Remote mods): the harness pack, committed to a repository served from disk (a
 * file:// URL, no network), named in the server config by its commit and fetched as the build would fetch it, loads
 * as an ordinary mod. A local mod depends on it; the client draws the pack's item, and the pack's own hook, code from
 * the fetched checkout, answers it.
 */
describe('a mod from git', () => {
    const SEED = 52;
    const AT = { x: 3222, y: 3218 };

    const root = mkdtempSync(join(tmpdir(), 'runejs-remote-mod-scene-'));
    const dataDir = join(root, 'data');
    const modsDir = join(root, 'mods');
    const cacheDir = join(root, 'cache');
    const bare = join(root, 'harness_pack.git');
    let commit: string;
    let fetchedTo: string;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const charm = () => findItem('harness_pack:lucky_charm')!;

    const git = (cwd: string, ...args: string[]): string =>
        execFileSync('git', ['-c', 'user.name=Mod Author', '-c', 'user.email=author@example.invalid', ...args], {
            cwd,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'],
        }).trim();

    beforeAll(async () => {
        // The pack's author publishes it: its own repository, pushed to a bare one that stands in for GitHub
        const work = join(root, 'work');
        cpSync(resolve('src/harness/mods/harness_pack'), work, { recursive: true });
        git(work, 'init', '--quiet', '-b', 'main');
        git(work, 'add', '-A');
        git(work, 'commit', '--quiet', '-m', 'The harness pack');
        git(root, 'init', '--quiet', '--bare', '-b', 'main', bare);
        git(work, 'push', '--quiet', bare, 'main');
        commit = git(work, 'rev-parse', 'HEAD');

        // This server: the addon is a local folder, the pack a git dependency, fetched at build time
        mkdirSync(modsDir);
        cpSync(resolve('src/harness/mods/harness_addon'), join(modsDir, 'harness_addon'), { recursive: true });
        const pack = { git: `file://${bare}`, ref: 'main', commit };
        fetchedTo = fetchMod('harness_pack', pack, cacheDir);

        cpSync('data', dataDir, { recursive: true });
        scene = await Scene.create({
            seed: SEED,
            dataDir,
            builtCacheDir: join(dataDir, 'build'),
            modsDir,
            mods: { harness_pack: pack, harness_addon: 'local' },
            modsCacheDir: cacheDir,
        });
        scene.placePlayer({ at: AT, inventory: [charm().gameId] });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene?.destroy();
        rmSync(root, { recursive: true, force: true });
    });

    it('loads the pack from its fetched commit, before the local mod that depends on it', () => {
        expect(fetchedTo).toBe(join(cacheDir, 'harness_pack', commit));
        expect(activeMods.map(mod => [mod.namespace, mod.dir])).toEqual([
            ['harness_pack', fetchedTo],
            ['harness_addon', join(modsDir, 'harness_addon')],
        ]);
    });

    it("draws the pack's item from the built cache", async () => {
        expect((await player.look()).inventory.map(item => item.name)).toEqual(['Lucky charm']);
    });

    it("answers the item with the pack's own hook, loaded from the checkout", async () => {
        const before = (await player.look()).chat.length;
        await player.click('item:0', 'Rub');
        let lines: string[] = [];
        for (let tick = 0; tick < 5 && lines.length === 0; tick++) {
            await time.advance(1);
            lines = (await player.look()).chat.slice(before).map(line => line.text);
        }
        expect(lines).toContain('The charm hums.');
    });
});
