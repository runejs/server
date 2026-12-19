import type { CombatModifierAction } from '@engine/action/pipe/combat-modifier.action';
import { GARLIC_WEAKENS, STAKE_MESSAGES, garlicEffect, garlicMaxHit, stakeOutcome } from './count-draynor';

jest.mock('@engine/world', () => ({ activeWorld: {} }));

/**
 * Count Draynor's rules as 2004scape's count_draynor.rs2 has them: the stake and hammer at no hitpoints, and the
 * garlic that weakens him from full health.
 */
describe('Count Draynor at no hitpoints', () => {
    it('regenerates without a stake, hammer or not', () => {
        expect(stakeOutcome(false, false)).toBe('regenerates');
        expect(stakeOutcome(false, true)).toBe('regenerates');
        expect(STAKE_MESSAGES.regenerates).toEqual(['The vampire seems to regenerate!']);
    });

    it('regenerates when the stake cannot be pushed in without a hammer', () => {
        expect(stakeOutcome(true, false)).toBe('cannotPush');
        expect(STAKE_MESSAGES.cannotPush).toEqual(["You're unable to push the stake far enough in!", 'The vampire seems to regenerate!']);
    });

    it('is staked with both', () => {
        expect(stakeOutcome(true, true)).toBe('staked');
        expect(STAKE_MESSAGES.staked).toEqual(["You hammer the stake into the vampire's chest!"]);
    });
});

describe('garlic against Count Draynor', () => {
    it('weakens him at full health, whatever the roll', () => {
        expect(garlicEffect(true, 35, 35, 17)).toBe('weakens');
        expect(garlicEffect(true, 35, 35, 0)).toBe('weakens');
    });

    it('takes ten hitpoints, attack and strength and forty defence', () => {
        expect(GARLIC_WEAKENS).toEqual([
            ['hitpoints', 10],
            ['attack', 10],
            ['strength', 10],
            ['defence', 40],
        ]);
    });

    it('only seems to weaken him, one roll in 64, once he is hurt', () => {
        expect(garlicEffect(true, 25, 35, 0)).toBe('message');
        expect(garlicEffect(true, 25, 35, 1)).toBe('none');
        expect(garlicEffect(true, 25, 35, 63)).toBe('none');
    });

    it('does nothing when not carried', () => {
        expect(garlicEffect(false, 35, 35, 0)).toBe('none');
        expect(garlicEffect(false, 25, 35, 0)).toBe('none');
    });
});

describe('garlic against the Count', () => {
    const player = (garlic: boolean) => ({ type: 'player', inventory: { has: (key: string) => garlic && key === 'rs:garlic' } });
    const count = { type: 'npc', key: 'rs:count_draynor' };
    const bonuses = (attacker: unknown, defender: unknown): number[] => {
        const action = { stage: 'maxHit', attacker, defender, multipliers: [], bonuses: [] } as unknown as CombatModifierAction;
        garlicMaxHit(action);
        return action.bonuses;
    };

    it('adds 1 to the max hit of a player carrying it, whatever the style', () => {
        expect(bonuses(player(true), count)).toEqual([1]);
    });

    it('adds nothing without garlic, or against anyone else', () => {
        expect(bonuses(player(false), count)).toEqual([]);
        expect(bonuses(player(true), { type: 'npc', key: 'rs:man' })).toEqual([]);
    });
});
