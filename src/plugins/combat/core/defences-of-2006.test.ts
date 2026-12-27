import { readFileSync } from 'fs';
import { join } from 'path';

const CONFIG = join(__dirname, '../../../../data/config');
const read = (file: string) => JSON.parse(readFileSync(join(CONFIG, file), 'utf8'));

/**
 * What Old School has changed since, by the day of each change on its wiki (rune-js-research, plans/server/review/changed-after-our-cache.md,
 * section 5): Dagannoth Supreme on 19 January 2017, the other two on 29 May 2024.
 */
it.each([
    ['rs:dagannoth_supreme', '2500-2999', { ranged: 255 }],
    ['rs:gargoyle', '1500-1999', { stab: 20, slash: 20, crush: 0 }],
    ['rs:gargoyle:1611', '1500-1999', { stab: 20, slash: 20, crush: 0 }],
    ['rs:baby_black_dragon', '3000-3499', { stab: 30 }],
])('%s wards off as much as it did in 2006', (key, file, defences) => {
    expect(read(`npcs/imported/${file}.json`)[key].defensive_stats).toMatchObject(defences);
});
