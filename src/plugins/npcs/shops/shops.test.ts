import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const files = (dir: string, extension: string): string[] =>
    readdirSync(dir, { recursive: true, encoding: 'utf8' })
        .filter(file => file.endsWith(extension))
        .map(file => join(dir, file));

/** A shop that nothing opens is a copy left behind, or a keeper left out (shops.md F27). */
describe('the shops', () => {
    const shops = files('data/config/shops', '.json').flatMap(file => Object.keys(JSON.parse(readFileSync(file, 'utf8'))));
    const openers = [
        readFileSync('data/config/shopkeepers.json', 'utf8'),
        ...files('src/plugins', '.ts')
            .filter(file => !file.endsWith('.test.ts'))
            .map(file => readFileSync(file, 'utf8')),
    ].join('\n');

    it('are each opened by a keeper or a plugin', () => {
        expect(shops.length).toBeGreaterThan(0);
        expect(shops.filter(shop => !openers.includes(`"${shop}"`) && !openers.includes(`'${shop}'`))).toEqual([]);
    });

    it('are each written once', () => {
        expect(shops.filter((shop, k) => shops.indexOf(shop) !== k)).toEqual([]);
    });
});
