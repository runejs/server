import { existsSync, readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';

/**
 * Every NPC a hook names by key (`npcs: 'rs:…'` or a list of them) must exist: in the NPC registry, or as an NPC config
 * of the game or a mod. A key that names nothing makes its hook dead without a word, as `rs:blue_moon_innk_bartender`
 * did for the Blue Moon Inn's bartender.
 */
const ROOT = join(__dirname, '..', '..', '..', '..');

const files = (dir: string, wanted: (name: string) => boolean): string[] =>
    !existsSync(dir)
        ? []
        : readdirSync(dir).flatMap(name => {
              const path = join(dir, name);
              return statSync(path).isDirectory() ? files(path, wanted) : wanted(name) ? [path] : [];
          });

const knownNpcKeys = (): Set<string> => {
    const known = new Set(Object.keys(JSON.parse(readFileSync(join(ROOT, 'data/config/npc-registry.json'), 'utf8')).ids));
    const configDirs = [
        join(ROOT, 'data/config/npcs'),
        ...readdirSync(join(ROOT, 'mods')).map(mod => join(ROOT, 'mods', mod, 'config', 'npcs')),
    ];
    for (const path of configDirs.flatMap(dir => files(dir, name => name.endsWith('.json')))) {
        const configs = JSON.parse(readFileSync(path, 'utf8'));
        if (configs && typeof configs === 'object' && !Array.isArray(configs)) {
            Object.keys(configs).forEach(key => known.add(key));
        }
    }
    return known;
};

/** An `npcs:` field of a hook declaration, with its quoted keys. */
const NPCS_FIELD = /\bnpcs\s*:\s*(\[[^\]]*\]|'[^']*'|"[^"]*")/g;
const QUOTED = /['"]([^'"]+)['"]/g;

const hookSources = (): string[] =>
    [join(ROOT, 'src/plugins'), ...readdirSync(join(ROOT, 'mods')).map(mod => join(ROOT, 'mods', mod, 'hooks'))].flatMap(dir =>
        files(dir, name => name.endsWith('.ts') && !name.endsWith('.test.ts')),
    );

describe('NPC keys named by hooks', () => {
    it('all exist', () => {
        const known = knownNpcKeys();
        const unknown: string[] = [];
        for (const path of hookSources()) {
            for (const field of readFileSync(path, 'utf8').matchAll(NPCS_FIELD)) {
                for (const [, key] of field[1].matchAll(QUOTED)) {
                    if (!known.has(key)) {
                        unknown.push(`${relative(ROOT, path)}: ${key}`);
                    }
                }
            }
        }
        expect(unknown).toEqual([]);
    });
});
