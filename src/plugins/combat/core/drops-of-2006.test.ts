import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

const NPCS = join(__dirname, '../../../../data/config/npcs/imported');
const npcs: Record<string, { drop_table?: { itemKey?: string; frequency: string }[] }> = Object.assign(
    {},
    ...readdirSync(NPCS).map(file => JSON.parse(readFileSync(join(NPCS, file), 'utf8'))),
);

/** Who once left ordinary bones alone, and what tip.it's page for their place had for certain on 12 October 2006. */
it.each([
    ['rs:monkey', ['rs:bones_monkey_normal']],
    ['rs:iban_disciple', ['rs:bones', 'rs:zamorak_robe', 'rs:zamorak_robe:1035']],
    ['rs:dungeon_rat', ['rs:bones', 'rs:raw_rat_meat']],
    ['rs:dungeon_rat:224', ['rs:bones', 'rs:raw_rat_meat']],
    ['rs:blessed_giant_rat', ['rs:bones', 'rs:raw_rat_meat']],
])('%s leaves what was theirs', (key, leaves) => {
    const certain = npcs[key].drop_table!.filter(({ frequency }) => frequency === 'always').map(({ itemKey }) => itemKey);
    expect(certain).toEqual(leaves);
});
