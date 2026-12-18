import { existsSync, readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';
import { itemNumbers, objectNumbers } from './hook-refs';

jest.mock('@engine/config/config-handler', () => ({
    findItem: (key: string) => (key === 'rs:bucket' ? { gameId: 1925 } : null),
    objectId: (key: string) => (key.startsWith('rs:object/') ? Number(key.slice(10)) : key === 'gwd:big_door_3' ? 19200 : undefined),
}));

/**
 * Hook declarations name items and objects by key (docs/MODS.md#numbering): a number spelled out in one is the number
 * the registry gave something once, which nothing may depend on. The game's own objects are `rs:object/<number>`.
 */
const ROOT = join(__dirname, '..', '..', '..', '..');

const sources = (dir: string): string[] =>
    !existsSync(dir)
        ? []
        : readdirSync(dir).flatMap(name => {
              const path = join(dir, name);
              if (statSync(path).isDirectory()) {
                  return walkable(path) ? sources(path) : [];
              }
              return name.endsWith('.ts') && !name.endsWith('.test.ts') ? [path] : [];
          });

/** A mod's hooks, not its cache or configs. */
const walkable = (dir: string): boolean => !relative(join(ROOT, 'mods'), dir).match(/^[^/\\]+[/\\](cache|config)\b/);

/** A field of a hook declaration that names items or objects, and the value written for it (not a variable's type). */
const ID_FIELD = /(?<!\b(?:const|let|var)\s+)\b(objectIds|itemIds|item1|item2|item|worldItem)\s*:\s*(\[[^\]]*\]|[^,\n}]+)/g;

/** A number in a value, once its quoted text is gone. */
const NUMBER = /(?<![\w.])\d+(?![\w.])/;

describe('hook declarations', () => {
    it('name items and objects by key, never by a number spelled out', () => {
        const files = [...sources(join(ROOT, 'src', 'plugins')), ...sources(join(ROOT, 'mods'))];
        expect(files.length).toBeGreaterThan(50);
        const numbered = files.flatMap(path => {
            const text = readFileSync(path, 'utf8');
            return [...text.matchAll(ID_FIELD)]
                .filter(([, , value]) => NUMBER.test(value.replace(/'[^']*'|"[^"]*"|`[^`]*`/g, '')))
                .map(match => `${relative(ROOT, path)}:${text.slice(0, match.index).split('\n').length}: ${match[0].trim().slice(0, 80)}`);
        });
        expect(numbered).toEqual([]);
    });
});

describe('hook references', () => {
    it("resolve a key to its number now, the game's objects by rs:object/<number>, and drop a key nothing has", () => {
        expect(itemNumbers(['rs:bucket', 'rs:nothing'])).toEqual([1925]);
        expect(itemNumbers('rs:bucket')).toEqual([1925]);
        expect(objectNumbers(['rs:object/1530', 'gwd:big_door_3'])).toEqual([1530, 19200]);
        expect(objectNumbers(undefined)).toEqual([]);
    });
});
