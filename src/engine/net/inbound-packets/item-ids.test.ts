import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

/**
 * Item ids run to 65535: the 435 client reads and writes them as unsigned shorts, and quest items take ids from
 * 30000. A signed read turns every id above 32767 negative, so no inbound packet may read an item id signed.
 */
describe('inbound item ids', () => {
    const dir = join(__dirname);
    const sources = readdirSync(dir)
        .filter(file => file.endsWith('.packet.ts'))
        .map(file => ({ file, text: readFileSync(join(dir, file), 'utf8') }));

    test('every item id is read unsigned', () => {
        const signed = sources.flatMap(({ file, text }) =>
            text
                .split('\n')
                .filter(line => /\b\w*[Ii]temId\s*=\s*buffer\.get\('short',\s*'s'/.test(line))
                .map(line => `${file}: ${line.trim()}`),
        );
        expect(signed).toEqual([]);
    });

    test('examine reads its id unsigned, since item 60000 is examined like any other', () => {
        const examine = sources.find(({ file }) => file === 'examine.packet.ts')!.text;
        expect(examine).toMatch(/const id = buffer\.get\('short', 'u', 'le'\)/);
    });
});
