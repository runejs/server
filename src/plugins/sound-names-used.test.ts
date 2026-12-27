import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import * as names from '../../data/config/registry/sound-names.json';

/** A sound by a name the 435 has not got is found out only when somebody is to hear it: what was to follow it then does not happen. */
describe('the sounds plugins play by name', () => {
    const NAMED = /['"`]rs:sound\/([a-z][a-z0-9_]*)['"`]/g;
    const known = JSON.stringify(names);
    const files = readdirSync(__dirname, { recursive: true, encoding: 'utf-8' }).filter(
        file => file.endsWith('.ts') && !file.endsWith('.test.ts'),
    );
    const used = files.flatMap(file =>
        [...readFileSync(join(__dirname, file), 'utf8').matchAll(NAMED)].map(([, name]) => ({ file, name })),
    );

    it('are found in the plugins at all', () => {
        expect(used.length).toBeGreaterThan(100);
    });

    it('are all in the cache', () => {
        expect(used.filter(({ name }) => !known.includes(`"${name}"`))).toEqual([]);
    });
});
