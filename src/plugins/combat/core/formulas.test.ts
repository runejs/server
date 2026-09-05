import { effectiveLevel, hitChance, magicHitDelay, maxHit, npcEffectiveLevel, product, rangedHitDelay, roll } from './formulas';

/**
 * The worked example from COMBAT-PLAN.md, which is the OSRS wiki's: a new player with a bronze dagger (stab +4,
 * strength +3) on accurate, against a level-2 goblin (every level 1, defence bonuses −15, attack bonus −21).
 */
describe('a level-1 player with a bronze dagger against a goblin', () => {
    const playerAttackRoll = roll(effectiveLevel(1, 3), 4);
    const goblinDefenceRoll = roll(npcEffectiveLevel(1), -15);

    it('should have an attack roll of 816', () => {
        expect(playerAttackRoll).toBe(816);
    });

    it('should face a defence roll of 490', () => {
        expect(goblinDefenceRoll).toBe(490);
    });

    it('should hit about seven times in ten', () => {
        expect(hitChance(playerAttackRoll, goblinDefenceRoll)).toBeCloseTo(0.699, 3);
    });

    it('should hit at most 1 on accurate, where strength gets no stance bonus', () => {
        expect(maxHit(effectiveLevel(1, 0), 3)).toBe(1);
    });
});

describe('the goblin against that player', () => {
    const goblinAttackRoll = roll(npcEffectiveLevel(1), -21);
    const playerDefenceRoll = roll(effectiveLevel(1, 0), 0);

    it('should have an attack roll of 430 against a defence roll of 576', () => {
        expect(goblinAttackRoll).toBe(430);
        expect(playerDefenceRoll).toBe(576);
    });

    it('should hit about three times in eight', () => {
        expect(hitChance(goblinAttackRoll, playerDefenceRoll)).toBeCloseTo(0.373, 3);
    });

    it('should hit at most 1', () => {
        expect(maxHit(npcEffectiveLevel(1), -15)).toBe(1);
    });
});

describe('a prayer on the effective level', () => {
    it('should multiply the level before the stance bonus and the eight', () => {
        expect(effectiveLevel(60, 3, 1.15)).toBe(69 + 3 + 8);
    });
});

describe('hit delays', () => {
    it('should land an arrow a tick later up close and two ticks later at the edge of range', () => {
        expect(rangedHitDelay(1)).toBe(1);
        expect(rangedHitDelay(7)).toBe(2);
    });

    it('should land a spell a tick later up close and three ticks later at range', () => {
        expect(magicHitDelay(1)).toBe(1);
        expect(magicHitDelay(6)).toBe(3);
    });
});

describe('modifiers', () => {
    it('should multiply together, and an empty list should change nothing', () => {
        expect(product([])).toBe(1);
        expect(product([1.1, 1.5])).toBeCloseTo(1.65);
    });
});
