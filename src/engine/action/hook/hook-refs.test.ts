import { existsSync, readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';
import { advancedNumberHookFilter } from '@engine/action/hook/hook-filters';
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

/**
 * A field of a hook declaration that names items or objects, and the value written for it (not a variable's type, nor the `item:` within a
 * key: the cache calls some things no more than "Item", `rs:item:7603`).
 */
const ID_FIELD = /(?<!\b(?:const|let|var)\s+)(?<!:)\b(objectIds|itemIds|item1|item2|item|worldItem)\s*:\s*(\[[^\]]*\]|[^,\n}]+)/g;

/** A number in a value, once its quoted text is gone. */
const NUMBER = /(?<![\w.])\d+(?![\w.])/;

/** A constant whose value is nothing but numbers spelled out: `const DOOR = 1530;` or `const DOORS = [1530, 1531];`. */
const NUMBER_CONSTANT = /\bconst\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(\d+|\[[\s\d,]*\d[\s\d,]*\])\s*;/g;

/** A function that builds hooks, with its parameters: `const hook = (objectIds: number, ...) =>`. */
const BUILDER = /\bconst\s+([A-Za-z_$][\w$]*)\s*=\s*\(([^)]*)\)\s*(?::\s*[^=]+)?=>/g;

const ID_PARAMETER = /^(objectIds|itemIds|item1|item2|item|worldItem)\b/;

const withoutQuotes = (text: string): string => text.replace(/'[^']*'|"[^"]*"|`[^`]*`/g, '');

/** The first `count` arguments of each call to `name`, as written, split at the commas that are not nested. */
const callArguments = (text: string, name: string, count: number): { at: number; args: string[] }[] =>
    [...text.matchAll(new RegExp(`(?<![\\w$.])${name}\\(`, 'g'))].map(match => {
        const args: string[] = [];
        let depth = 0;
        let current = '';
        for (let i = (match.index ?? 0) + match[0].length; i < text.length && args.length < count; i++) {
            const char = text[i];
            if ('([{'.includes(char)) {
                depth++;
            } else if (')]}'.includes(char)) {
                if (depth === 0) {
                    args.push(current.trim());
                    break;
                }
                depth--;
            } else if (char === ',' && depth === 0) {
                args.push(current.trim());
                current = '';
                continue;
            }
            current += char;
        }
        return { at: match.index ?? 0, args };
    });

/**
 * Where a file names an item or object by a number: spelled out in a hook field, held in a constant a hook field
 * names, or handed to a function that builds hooks as its objectIds or itemIds.
 */
const numberedRefs = (path: string): string[] => {
    const text = readFileSync(path, 'utf8');
    const line = (index: number) => text.slice(0, index).split('\n').length;
    const where = (index: number, what: string) => `${relative(ROOT, path)}:${line(index)}: ${what.trim().slice(0, 80)}`;
    const constants = new Set([...text.matchAll(NUMBER_CONSTANT)].map(([, name]) => name));
    const numbered = (value: string): boolean => {
        const bare = withoutQuotes(value);
        return NUMBER.test(bare) || [...bare.matchAll(/[A-Za-z_$][\w$]*/g)].some(([name]) => constants.has(name));
    };

    const fields = [...text.matchAll(ID_FIELD)].filter(([, , value]) => numbered(value)).map(match => where(match.index ?? 0, match[0]));
    const built = [...text.matchAll(BUILDER)].flatMap(([, name, parameters]) => {
        const positions = parameters
            .split(',')
            .map((parameter, index) => (ID_PARAMETER.test(parameter.trim()) ? index : -1))
            .filter(index => index >= 0);
        if (positions.length === 0) {
            return [];
        }
        return callArguments(text, name, Math.max(...positions) + 1).flatMap(({ at, args }) =>
            positions
                .filter(index => args[index] !== undefined && numbered(args[index]))
                .map(index => where(at, `${name}(… ${args[index]} …)`)),
        );
    });
    return [...fields, ...built];
};

describe('hook declarations', () => {
    it('name items and objects by key, never by a number spelled out, held in a constant or handed to a hook builder', () => {
        const files = [...sources(join(ROOT, 'src', 'plugins')), ...sources(join(ROOT, 'mods'))];
        expect(files.length).toBeGreaterThan(50);
        expect(files.flatMap(numberedRefs)).toEqual([]);
    });
});

describe('hook references', () => {
    it("resolve a key to its number now, the game's objects by rs:object/<number>, and drop a key nothing has", () => {
        expect(itemNumbers(['rs:bucket', 'rs:nothing'])).toEqual([1925]);
        expect(itemNumbers('rs:bucket')).toEqual([1925]);
        expect(objectNumbers(['rs:object/1530', 'gwd:big_door_3'])).toEqual([1530, 19200]);
        // A hook that names none applies to any: undefined, which the hook filters let through
        expect(objectNumbers(undefined)).toBeUndefined();
        expect(itemNumbers(undefined)).toBeUndefined();
    });

    it('let a hook that names no items or objects match any', () => {
        expect(advancedNumberHookFilter(itemNumbers(undefined), 1925)).toBe(true);
        expect(advancedNumberHookFilter(objectNumbers(undefined), 1530)).toBe(true);
        expect(advancedNumberHookFilter(itemNumbers('rs:bucket'), 1925)).toBe(true);
        expect(advancedNumberHookFilter(itemNumbers('rs:bucket'), 1926)).toBe(false);
    });
});
