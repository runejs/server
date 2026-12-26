import { readFileSync } from 'fs';
import { join } from 'path';
import { type KnownDropless, leavesBonesAlone, stillDropless, unexplained, writtenDropless } from './dropless';

describe('the monsters that drop nothing', () => {
    const known: KnownDropless = { 'comes with its quest': ['rs:imp', 'rs:rat'], 'comes with its table': ['rs:bat'] };

    it('need a reason each, a twice-named one once', () => {
        expect(unexplained(['rs:rat', 'rs:wolf', 'rs:bear', 'rs:wolf'], known)).toEqual(['rs:bear', 'rs:wolf']);
        expect(unexplained(['rs:rat', 'rs:bat'], known)).toEqual([]);
    });

    it('go from the list, and their reason with the last of them, once they leave something', () => {
        expect(stillDropless(known, key => key === 'rs:rat')).toEqual({ 'comes with its quest': ['rs:rat'] });
        expect(stillDropless(known, () => true)).toEqual(known);
    });

    it('are written a reason a line, as the file is', () => {
        const text = writtenDropless(known);
        expect(text.split('\n')).toHaveLength(5);
        expect(JSON.parse(text)).toEqual(known);
        expect(JSON.parse(writtenDropless({}))).toEqual({});
        for (const name of ['known-dropless.json', 'known-bones-only.json', 'known-levels.json']) {
            const file = readFileSync(join(__dirname, name), 'utf8');
            expect(writtenDropless(JSON.parse(file))).toBe(file);
        }
    });

    it('are not those that leave their bones, who need a reason of their own if that is all', () => {
        const drops = (...keys: string[]) => keys.map(itemKey => ({ itemKey, frequency: 'always' }));
        expect(leavesBonesAlone(drops('rs:bones'))).toBe(true);
        expect(leavesBonesAlone(drops('rs:bones_monkey_normal', 'rs:ashes'))).toBe(true);
        expect(leavesBonesAlone(drops('rs:bones', 'rs:raw_rat_meat'))).toBe(false);
        expect(leavesBonesAlone([...drops('rs:bones'), { table: 'rs:herb_drop_table', frequency: '1/128' }])).toBe(false);
        expect(leavesBonesAlone([])).toBe(false);
    });
});
