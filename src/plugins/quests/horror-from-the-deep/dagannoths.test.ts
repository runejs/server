import { MOTHER, afterColour, harms } from './dagannoths';

describe('the dagannoth mother', () => {
    const SPELLS = ['wind', 'water', 'earth', 'fire'].flatMap(element =>
        ['strike', 'bolt', 'blast', 'wave'].map(each => `rs:${element}_${each}`),
    );
    const BLOWS = [{ combatType: 'melee' }, { combatType: 'ranged' }, ...SPELLS.map(spell => ({ combatType: 'magic', spell }))];

    it('goes through six colours and begins anew', () => {
        const seen = [MOTHER[0]];
        for (let next = afterColour(MOTHER[0]); next !== MOTHER[0]; next = afterColour(next)) {
            seen.push(next);
        }
        expect(seen).toEqual([1351, 1352, 1356, 1354, 1353, 1355].map(id => `rs:dagannoth_mother:${id}`));
    });

    it('takes harm in each from one thing alone, and from everything in one of them', () => {
        const by = (key: string) => BLOWS.filter(blow => harms(key, blow)).map(blow => ('spell' in blow ? blow.spell : blow.combatType));
        expect(MOTHER.map(by)).toEqual([
            SPELLS.slice(0, 4),
            SPELLS.slice(4, 8),
            ['melee'],
            SPELLS.slice(8, 12),
            SPELLS.slice(12),
            ['ranged'],
        ]);
        expect(harms(MOTHER[0], { combatType: 'magic', spell: 'rs:iban_blast' })).toBe(false);
    });
});
