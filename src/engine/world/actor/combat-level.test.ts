import { combatLevelOf } from './skills';

const start = { attack: 1, strength: 1, defence: 1, hitpoints: 10, prayer: 1, ranged: 1, magic: 1 };

describe('the combat level', () => {
    it('is 3 for a new player', () => {
        expect(combatLevelOf(start)).toBe(3);
    });

    it('is 126 with every combat skill at 99', () => {
        expect(combatLevelOf({ attack: 99, strength: 99, defence: 99, hitpoints: 99, prayer: 99, ranged: 99, magic: 99 })).toBe(126);
    });

    it('rounds one and a half times an odd Ranged down before the 0.325: Ranged 99 alone is 50, not 51', () => {
        expect(combatLevelOf({ ...start, ranged: 99 })).toBe(50);
    });

    it('treats Magic the same way', () => {
        expect(combatLevelOf({ ...start, magic: 99 })).toBe(50);
    });
});
