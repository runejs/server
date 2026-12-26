import { readFileSync, readdirSync } from 'fs';
import { join, relative } from 'path';

/**
 * A monster at no hitpoints does not begin to die before every `npc_defeat` handler is through (hits.ts, `spared`). One that waits, for a box
 * to be read or for ticks, leaves it standing there to be struck again: Treus Dayth stood until his last words were clicked away. What
 * comes of a defeat in its own time is begun and not waited for: `void tellsLater()`. One that has spared the monster may wait: no death does.
 */
const PLUGINS = join(__dirname, '../..');

const sourcesIn = (folder: string): string[] =>
    readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
        const path = join(folder, entry.name);
        if (entry.isDirectory()) {
            return sourcesIn(path);
        }
        return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') ? [path] : [];
    });

/** From `const name` to the end of its arrow function: its closing brace stands at the line's beginning. */
const bodyOf = (source: string, name: string): string | undefined =>
    new RegExp(`^(?:export )?const ${name}\\b[^]*?^(?:\\}|\\)|\\]);$`, 'm').exec(source)?.[0];

const handlerNames = (source: string): string[] => [...source.matchAll(/type: 'npc_defeat'[^}]*?handler: (\w+)/g)].map(([, name]) => name);

describe('what is done as a monster is beaten', () => {
    const sources = sourcesIn(PLUGINS).map(path => ({ path, source: readFileSync(path, 'utf8') }));
    const hooks = sources.flatMap(({ path, source }) => handlerNames(source).map(name => ({ plugin: path, name })));

    /** In the plugin itself, or in what it imports it from: a file beside it, or below it. */
    const definitionOf = ({ plugin, name }: { plugin: string; name: string }): string | undefined => {
        const folder = join(plugin, '..');
        return sources
            .filter(({ path }) => path === plugin || path.startsWith(folder))
            .sort((one, other) => Number(other.path === plugin) - Number(one.path === plugin))
            .map(({ source }) => bodyOf(source, name))
            .find(Boolean);
    };

    it('is found for every hook', () => {
        expect(hooks.length).toBeGreaterThan(5);
        expect(hooks.filter(hook => !definitionOf(hook)).map(({ plugin, name }) => `${relative(PLUGINS, plugin)}: ${name}`)).toEqual([]);
    });

    it('is never waited for, unless the monster has been spared', () => {
        const beforeSparing = (body: string): string => body.split(/\bspare\(\)/)[0];
        const waiting = hooks.filter(hook => /\bawait\b|\breturn dialogue\(/.test(beforeSparing(definitionOf(hook) ?? '')));
        expect(waiting.map(({ plugin, name }) => `${relative(PLUGINS, plugin)}: ${name}`)).toEqual([]);
    });
});
