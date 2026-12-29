import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

/**
 * Every roll of the game goes through `random()` and its kin of rng.ts: a scene gives the world its seed, and what rolls by `Math.random` falls otherwise
 * each time all the same. Where a beaten boxer was set down did, and a scene that was green the second time held up a release. These alone may call it.
 *
 * The game is src/engine and src/plugins. The login server's own key (src/server/login) is drawn by Math.random too, and is no dice: a number for the handshake.
 */
const MAY: Record<string, string> = {
    'engine/util/rng.ts': 'It is what a world without a seed rolls with.',
    'engine/net/private-message-number.ts':
        'Its first number must be another after each start of the server, or clients that stayed open hide messages.',
};
const DICE = /\bMath\s*(\?\.|\.)\s*random\b|\bMath\s*\[|\brandom\b[^;=]*\}\s*=\s*Math\b/;

const withoutComments = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '');

it('nothing in the game rolls dice that no seed reaches', () => {
    const src = join(process.cwd(), 'src');
    const files = ['engine', 'plugins'].flatMap(part =>
        readdirSync(join(src, part), { recursive: true, encoding: 'utf8' })
            .map(file => `${part}/${file.replaceAll('\\', '/')}`)
            .filter(file => file.endsWith('.ts') && !file.endsWith('.test.ts')),
    );
    expect(files.length).toBeGreaterThan(1000);
    expect(files.filter(file => DICE.test(withoutComments(readFileSync(join(src, file), 'utf8')))).sort()).toEqual(Object.keys(MAY).sort());
});

it('knows every way to write it', () => {
    for (const roll of ['Math.random()', 'let random = Math.random;', 'Math\n.random()', "Math['random']()", 'const { random } = Math;']) {
        expect([roll, DICE.test(roll)]).toEqual([roll, true]);
    }
    expect(DICE.test(withoutComments('/** as `Math.random()` */ const a = random(); // not Math.random()'))).toBe(false);
});
