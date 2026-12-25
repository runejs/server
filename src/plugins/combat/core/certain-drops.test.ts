import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

const NPCS = join(__dirname, '../../../../data/config/npcs');

/** What only somebody on a quest, or without one of their own, is left: OSRS's wiki lists each as certain, and its import once did. */
const NOT_FOR_ALL =
    /^rs:(orbs?_of_protection|amulet_of_(holthion|othanian|doomion)|(chunk|hunk|lump)_of_crystal|rashiliyia_corpse|metal_key|cell_key_[12]|slave_(shirt|robe|boots))$/;

it('keeps the things of quests out of the tables every killer rolls on', () => {
    const drops = readdirSync(NPCS, { recursive: true, encoding: 'utf8' })
        .filter(file => file.endsWith('.json'))
        .flatMap(file => [...readFileSync(join(NPCS, file), 'utf8').matchAll(/"itemKey": "([^"]+)"/g)].map(([, itemKey]) => itemKey));
    expect(drops.length).toBeGreaterThan(1000);
    expect(drops.filter(itemKey => NOT_FOR_ALL.test(itemKey))).toEqual([]);
});
