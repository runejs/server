import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { dataPath } from './data-dir';

/** The world's import and a hand-written file may both know of an item: Fred's shears lay on his table twice. */
it('lays no item twice on one tile', () => {
    const folder = dataPath('config', 'item-spawns');
    const at = new Map<string, string[]>();
    for (const file of readdirSync(folder, { recursive: true, encoding: 'utf-8' }).filter(name => name.endsWith('.json'))) {
        for (const { item, spawn_x, spawn_y, spawn_level } of JSON.parse(readFileSync(join(folder, file), 'utf-8'))) {
            const tile = `${item} at ${spawn_x},${spawn_y},${spawn_level ?? 0}`;
            at.set(tile, [...(at.get(tile) ?? []), file]);
        }
    }
    expect(at.size).toBeGreaterThan(1000);
    expect([...at].filter(([, files]) => files.length > 1).map(([tile, files]) => `${tile}: ${files.join(', ')}`)).toEqual([]);
});
