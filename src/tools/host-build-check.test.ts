import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { checkHostBuild, hostBuildConfig } from './host-build-check';

describe("the host's build check", () => {
    const repo = resolve('.');

    it("takes only the settings that shape the build from the host's config, never its key", () => {
        const config = hostBuildConfig(
            {
                rsaMod: '123',
                rsaExp: 'secret',
                mods: ['promises', 'gwd'],
                sequenceFormat: 'newer',
                minimumClientVersion: 5,
                soundbankPath: '/opt/runejs/soundbank.sf2',
                dataDir: '/opt/runejs/app/data',
            },
            { repo: '/here', builtCacheDir: '/tmp/build', localSoundbank: '/here/soundbank.sf2' },
        );
        expect(config).toEqual({
            mods: ['promises', 'gwd'],
            sequenceFormat: 'newer',
            minimumClientVersion: 5,
            soundbankPath: '/here/soundbank.sf2',
            cacheDir: '/here/cache',
            dataDir: '/here/data',
            modsDir: '/here/mods',
            modsLockPath: '/here/mods.lock.json',
            modsCacheDir: '/here/.cache/mods',
            builtCacheDir: '/tmp/build',
        });
        // No local soundbank: none, rather than a path that is only the host's
        expect(hostBuildConfig({ soundbankPath: '/opt/x.sf2' }, { repo: '/here', builtCacheDir: '/b' }).soundbankPath).toBeUndefined();
    });

    it('passes the builds the committed registries record, and refuses one they do not, read-only, as the host would', async () => {
        const settings = { mods: ['promises'], sequenceFormat: '435' };
        expect(await checkHostBuild(settings, { repo })).toBeNull();

        // A checkout whose item registry lost the build: the host would refuse it and never start
        const copy = mkdtempSync(join(tmpdir(), 'runejs-host-check-'));
        try {
            for (const name of ['cache', 'config', 'mods', 'mods.lock.json']) {
                symlinkSync(join(repo, name), join(copy, name));
            }
            cpSync(join(repo, 'data'), join(copy, 'data'), { recursive: true });
            const registryPath = join(copy, 'data', 'config', 'item-registry.json');
            const registry = JSON.parse(readFileSync(registryPath, 'utf8'));
            registry.builds.items = {};
            writeFileSync(registryPath, JSON.stringify(registry));
            const problem = await checkHostBuild(settings, { repo: copy });
            expect(problem).toMatch(/item group/);
            expect(problem).toMatch(/mods promises and sequenceFormat '435'/);
            // Read-only: the copy's registry was not written
            expect(JSON.parse(readFileSync(registryPath, 'utf8')).builds.items).toEqual({});
        } finally {
            rmSync(copy, { recursive: true, force: true });
        }
    }, 300_000);
});
