import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

const NPCS = join(__dirname, '../../../../data/config/npcs/imported');
const npcs: Record<string, { drop_table?: { itemKey?: string; frequency: string }[] }> = Object.assign(
    {},
    ...readdirSync(NPCS).map(file => JSON.parse(readFileSync(join(NPCS, file), 'utf8'))),
);

/** Who once left ordinary bones alone, and what the sources of their time have for certain; each is in the drop_source of its config. */
it.each([
    // Its corpse while Tai Bwo Wannai Trio runs
    ['rs:monkey', ['rs:bones_monkey_normal', 'rs:monkey_corpse']],
    ['rs:iban_disciple', ['rs:bones', 'rs:zamorak_robe', 'rs:zamorak_robe:1035']],
    ['rs:dungeon_rat', ['rs:bones', 'rs:raw_rat_meat']],
    ['rs:dungeon_rat:224', ['rs:bones', 'rs:raw_rat_meat']],
    ['rs:blessed_giant_rat', ['rs:bones', 'rs:raw_rat_meat']],
    ['rs:giant_rat:748', ['rs:bones', 'rs:raw_rat_meat']],
    ['rs:ogre_merchant', ['rs:bones_big']],
    ['rs:ogre_shaman', ['rs:bones_big']],
    ['rs:lucien', []],
])('%s leaves what was theirs', (key, leaves) => {
    const certain = (npcs[key].drop_table ?? []).filter(({ frequency }) => frequency === 'always').map(({ itemKey }) => itemKey);
    expect(certain).toEqual(leaves);
});

it.each(['rs:ogre_trader', 'rs:ogre_trader:875', 'rs:ogre_trader:876', 'rs:ogre_merchant'])("%s has the ogre's seeds", key => {
    expect(npcs[key].drop_table).toEqual(npcs['rs:ogre'].drop_table);
});

it("has the guard bandit share the table of his camp's bandit", () => {
    expect(npcs['rs:guard_bandit'].drop_table).toEqual(npcs['rs:bandit'].drop_table);
});
