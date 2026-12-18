import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { loadItemConfigurations } from '@engine/config/item-config';
import { ItemRegistry } from '@engine/config/item-registry';
import { modSources, namedKeyProblem } from './content';
import { ModError, loadMods } from './manifest';
import { satisfies } from './version';

/** A mods folder of its own per test, with mods written as `mod.json` and the folders they say they include. */
const modsFolder = () => {
    const dir = mkdtempSync(join(tmpdir(), 'runejs-mods-'));
    const add = (namespace: string, manifest: Record<string, unknown> = {}, folders: string[] = []) => {
        mkdirSync(join(dir, namespace), { recursive: true });
        writeFileSync(
            join(dir, namespace, 'mod.json'),
            JSON.stringify({
                namespace,
                description: `The ${namespace} mod`,
                version: '1.0.0',
                includes: { configs: folders.includes('config'), hooks: folders.includes('hooks'), cache: false },
                ...manifest,
            }),
        );
        for (const folder of folders) {
            mkdirSync(join(dir, namespace, folder), { recursive: true });
        }
    };
    return { dir, add, done: () => rmSync(dir, { recursive: true, force: true }) };
};

const reasons = (run: () => unknown): string => {
    try {
        run();
    } catch (error) {
        if (error instanceof ModError) {
            return error.reasons.join(' | ');
        }
        throw error;
    }
    return '';
};

describe('mods', () => {
    it('load after the mods they depend on, ties by namespace', () => {
        const mods = modsFolder();
        try {
            mods.add('zeta', { depends_on: { alpha: '^1.0.0' } });
            mods.add('alpha');
            mods.add('beta', { depends_on: { zeta: '*' } });
            mods.add('gamma');
            expect(loadMods(mods.dir).map(mod => mod.namespace)).toEqual(['alpha', 'zeta', 'beta', 'gamma']);
            expect(loadMods(mods.dir, ['alpha', 'gamma']).map(mod => mod.namespace)).toEqual(['alpha', 'gamma']);
            expect(loadMods(join(mods.dir, 'none'))).toEqual([]);
        } finally {
            mods.done();
        }
    });

    it('with sequences of their own refuse unless they require the newer sequence format', () => {
        const mods = modsFolder();
        try {
            for (const [namespace, manifest] of [
                ['loose', {}],
                ['declared', { requires: { sequence_format: 'newer' } }],
            ] as const) {
                mods.add(namespace, { ...manifest, includes: { configs: false, hooks: false, cache: true } }, ['cache/sequences']);
                writeFileSync(join(mods.dir, namespace, 'cache', 'sequences', 'walk.dat'), Buffer.from([0]));
            }
            expect(reasons(() => loadMods(mods.dir, ['loose'], { sequenceFormat: 'newer' }))).toBe(
                'loose brings sequences (cache/sequences), which only a server with the newer sequence format serves: ' +
                    'add "requires": { "sequence_format": "newer" } to its mod.json',
            );
            expect(loadMods(mods.dir, ['declared'], { sequenceFormat: 'newer' }).map(mod => mod.namespace)).toEqual(['declared']);
        } finally {
            mods.done();
        }
    });

    it('are left out, saying why, when the server does not meet what they require, and refuse when the config names them', () => {
        const mods = modsFolder();
        try {
            mods.add('gwd', { requires: { sequence_format: 'newer' } });
            mods.add('promises');
            mods.add('slice', { depends_on: { gwd: '*' } });
            const leftOut: string[] = [];
            const note = (namespace: string, why: string) => leftOut.push(`${namespace}: ${why}`);
            expect(loadMods(mods.dir, ['gwd', 'promises', 'slice'], { sequenceFormat: 'newer' }).map(mod => mod.namespace)).toEqual([
                'gwd',
                'promises',
                'slice',
            ]);
            expect(loadMods(mods.dir, ['promises'], { sequenceFormat: '435' }, note).map(mod => mod.namespace)).toEqual(['promises']);
            expect(leftOut).toEqual([]);
            expect(reasons(() => loadMods(mods.dir, undefined, { sequenceFormat: '435' }, note))).toBe(
                'slice depends on gwd, which is left out: this server does not meet what it requires',
            );
            expect(leftOut).toEqual([
                "gwd: it needs sequences in the newer format (sequenceFormat 'newer', with the client release that reads them)",
            ]);
            expect(reasons(() => loadMods(mods.dir, ['gwd', 'promises'], { sequenceFormat: '435' }))).toMatch(
                /^gwd is enabled in the server config, but it needs sequences in the newer format/,
            );
            mods.add('odd', { requires: { client_feature: 4 } });
            expect(reasons(() => loadMods(mods.dir, ['odd']))).toMatch(/odd.*requires/);
        } finally {
            mods.done();
        }
    });

    it('refuse to load, with every reason, for a manifest that is wrong', () => {
        const mods = modsFolder();
        try {
            mods.add('rs');
            mods.add('badversion', { version: 'one' });
            mods.add('badrange', { depends_on: { alpha: 'latest' } });
            mods.add('badtag', { collides: ['firemaking'] });
            mods.add('elsewhere', { namespace: 'other' });
            mods.add('says_hooks', { includes: { configs: false, hooks: true, cache: false } });
            mods.add('has_config', {}, []);
            mkdirSync(join(mods.dir, 'has_config', 'config'));
            mkdirSync(join(mods.dir, 'no_manifest'));
            mkdirSync(join(mods.dir, 'not_json'));
            writeFileSync(join(mods.dir, 'not_json', 'mod.json'), '{');
            const why = reasons(() => loadMods(mods.dir));
            expect(why).toMatch(/rs\/mod\.json namespace: a namespace is/);
            expect(why).toMatch(/badversion\/mod\.json version: a version, as 1\.0\.0/);
            expect(why).toMatch(/badrange\/mod\.json depends_on\.alpha: a version range/);
            expect(why).toMatch(/badtag\/mod\.json collides\.0: a tag is <kind>:<name>/);
            expect(why).toMatch(/elsewhere\/mod\.json names namespace other; a mod's folder is its namespace/);
            expect(why).toMatch(/says_hooks: mod\.json says includes\.hooks is true, but its hooks\/ folder is not/);
            expect(why).toMatch(/has_config: mod\.json says includes\.configs is false, but its config\/ folder is there/);
            expect(why).toMatch(/no_manifest: no mod\.json/);
            expect(why).toMatch(/not_json\/mod\.json is not JSON/);
        } finally {
            mods.done();
        }
    });

    it('refuse to load for a dependency missing, disabled or of another version, and for a circle', () => {
        const mods = modsFolder();
        try {
            mods.add('base', { version: '2.1.0' });
            mods.add('wants_missing', { depends_on: { nowhere: '*' } });
            mods.add('wants_old', { depends_on: { base: '^1.0.0' } });
            mods.add('wants_newer', { depends_on: { base: '~2.2.0' } });
            mods.add('one', { depends_on: { two: '*' } });
            mods.add('two', { depends_on: { one: '*' } });
            const why = reasons(() => loadMods(mods.dir));
            expect(why).toMatch(/wants_missing depends on nowhere, which is not installed/);
            expect(why).toMatch(/wants_old depends on base \^1\.0\.0, but base is 2\.1\.0/);
            expect(why).toMatch(/wants_newer depends on base ~2\.2\.0, but base is 2\.1\.0/);
            expect(why).toMatch(/the mods depend on each other in a circle: one -> two -> one/);
            expect(reasons(() => loadMods(mods.dir, ['wants_old']))).toMatch(/wants_old depends on base, which is not enabled/);
            expect(reasons(() => loadMods(mods.dir, ['base', 'gone']))).toMatch(/gone is enabled in the server config, but there is no/);
        } finally {
            mods.done();
        }
    });

    it('refuse to load two mods that claim the same tag, by collides or overrides', () => {
        const mods = modsFolder();
        try {
            mods.add('fire_a', { collides: ['skill:firemaking'] });
            mods.add('fire_b', { collides: ['skill:firemaking'] });
            mods.add('map_a', { overrides: ['map:m45_58'] });
            mods.add('map_b', { collides: ['map:m45_58'] });
            const why = reasons(() => loadMods(mods.dir));
            expect(why).toMatch(/fire_a and fire_b both claim skill:firemaking; only one of them can be enabled/);
            expect(why).toMatch(/map_a and map_b both claim map:m45_58/);
            expect(loadMods(mods.dir, ['fire_a', 'map_a'])).toHaveLength(2);
        } finally {
            mods.done();
        }
    });

    it('take a version range as 1.2.3, ^, ~, >= or *, and nothing else', () => {
        expect(['1.2.3', '1.9.0'].map(version => satisfies(version, '^1.2.3'))).toEqual([true, true]);
        expect(['1.2.2', '2.0.0'].map(version => satisfies(version, '^1.2.3'))).toEqual([false, false]);
        expect(['1.2.9', '1.3.0'].map(version => satisfies(version, '~1.2.3'))).toEqual([true, false]);
        expect(['3.0.0', '1.2.2'].map(version => satisfies(version, '>=1.2.3'))).toEqual([true, false]);
        expect([satisfies('1.2.3', '1.2.3'), satisfies('1.2.4', '1.2.3'), satisfies('0.0.1', '*')]).toEqual([true, false, true]);
        expect([satisfies('1.2.3', '1.x'), satisfies('v1.2.3', '*')]).toEqual([false, false]);
    });
});

describe("a mod's content", () => {
    const registry = () => new ItemRegistry(JSON.parse(readFileSync('data/config/item-registry.json', 'utf8')));
    const CHARM = {
        cache: { name: 'Lucky charm', model: { inventory: 2462, zoom: 990 } },
        examine: 'It feels lucky.',
    };

    const withMod = async (items: Record<string, unknown>, manifest: Record<string, unknown> = {}) => {
        const mods = modsFolder();
        mods.add('pack', manifest, ['config']);
        mkdirSync(join(mods.dir, 'pack', 'config', 'items'));
        writeFileSync(join(mods.dir, 'pack', 'config', 'items', 'items.json'), JSON.stringify(items));
        try {
            const loaded = loadMods(mods.dir);
            return await loadItemConfigurations('data/config/items', registry(), {}, {}, modSources(loaded, 'items'));
        } finally {
            mods.done();
        }
    };

    it("adds its items beside the game's, in its own namespace, with ids from the registry", async () => {
        const { items } = await withMod({ 'pack:lucky_charm': CHARM });
        expect(items['pack:lucky_charm'].name).toBe('Lucky charm');
        expect(items['pack:lucky_charm'].gameId).toBe(registry().nextFreeId);
        expect(items['rs:holy_symbol']).toBeDefined();
    });

    it('is refused for a key outside its namespace, or a preset from a mod it does not depend on', async () => {
        await expect(withMod({ 'rs:lucky_charm': CHARM })).rejects.toThrow(
            /pack defines rs:lucky_charm in its items; a mod defines keys in its own namespace/,
        );
        await expect(withMod({ 'other:lucky_charm': CHARM })).rejects.toThrow(/own namespace \(pack:…\)/);
        await expect(withMod({ 'pack:lucky_charm': { ...CHARM, extends: 'other:preset' } })).rejects.toThrow(
            /pack names other:preset in pack:lucky_charm's extends, but does not depend on other/,
        );
        await expect(withMod({ presets: { 'rs:charm_preset': {} } })).rejects.toThrow(/pack defines rs:charm_preset in its item presets/);
    });

    it('names only what the game, it and the mods it depends on define', () => {
        const source = { namespace: 'pack', dir: '', visible: new Set(['rs', 'pack', 'base']) };
        expect(namedKeyProblem(source, 'rs:bucket', 'its shops')).toBeNull();
        expect(namedKeyProblem(source, 'base:thing', 'its shops')).toBeNull();
        expect(namedKeyProblem(source, 'other:thing', 'its shops')).toMatch(/does not depend on other \(add it to depends_on\)/);
        expect(namedKeyProblem(source, 'bucket', 'its shops')).toMatch(/which is not a key/);
    });
});
