import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import * as items from '../../../data/config/item-registry.json';

/**
 * The keys of the locked chests that clue scrolls send one to. They drop only for who carries the clue that asks for one, so no creature's
 * own drops hold any: the import of OSRS's tables once had 21 kinds, chickens and monks among them, leave one at every death.
 */
const CLUE_KEYS = [2832, 2834, 2836, 2838, 2840, 3606, 3608, 7297, 7299, 7302];

it("leaves the clue scrolls' keys out of every creature's drops", () => {
    const names = Object.entries(items.ids).flatMap(([name, id]) => (CLUE_KEYS.includes(id) ? [name] : []));
    expect(names).toHaveLength(CLUE_KEYS.length);

    const config = join(__dirname, '../../../data/config');
    const npcs = readdirSync(join(config, 'npcs'), { recursive: true })
        .map(String)
        .filter(file => file.endsWith('.json'))
        .map(file => join('npcs', file));
    const drops = [...npcs, 'drop-tables.json'].map(file => readFileSync(join(config, file), 'utf8')).join('\n');
    expect(names.filter(name => drops.includes(`"itemKey": "${name}"`))).toEqual([]);
});
