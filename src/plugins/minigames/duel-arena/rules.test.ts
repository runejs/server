import type { ItemDetails } from '@engine/config/item-config';
import {
    type DuelRule,
    RULES,
    hasRule,
    linesOf,
    mayWear,
    meansRefusal,
    ruleOfButton,
    slotForbidden,
    toggleRule,
    toggleSlot,
} from './rules';

const withRules = (...rules: DuelRule[]): number => rules.reduce((all, rule) => all | (1 << RULES[rule].bit), 0);

const worn = (equipmentSlot: string, equipmentType?: string): ItemDetails =>
    ({ equipmentData: { equipmentSlot, equipmentType } }) as unknown as ItemDetails;

describe('the rules of a duel, as the 435 holds them in varp 286', () => {
    it('gives every rule a bit and two buttons of its own', () => {
        const all = Object.values(RULES);
        expect(new Set(all.map(({ bit }) => bit)).size).toBe(all.length);
        expect(new Set(all.flatMap(({ buttons }) => buttons)).size).toBe(all.length * 2);
        for (const [rule, { buttons }] of Object.entries(RULES)) {
            expect(buttons.map(ruleOfButton)).toEqual([rule, rule]);
        }
    });

    it('turns a rule on and off again', () => {
        const on = toggleRule(0, 'noFood') as { rules: number };
        expect(on.rules).toBe(1 << 8);
        expect(toggleRule(on.rules, 'noFood')).toEqual({ rules: 0 });
    });

    it.each<[DuelRule[], DuelRule]>([
        [['noRanged', 'noMagic'], 'noMelee'],
        [['noRanged', 'noMelee'], 'noMagic'],
        [['noMelee'], 'noForfeit'],
        [['noForfeit'], 'noMelee'],
        [['noMelee'], 'noMovement'],
        [['noMelee'], 'funWeapons'],
    ])('with %j refuses %s, and lets it be turned off were it there', (rules, rule) => {
        expect(toggleRule(withRules(...rules), rule)).toHaveProperty('refusal');
        expect(toggleRule(withRules(...rules, rule), rule)).toEqual({ rules: withRules(...rules) });
    });

    it('forbids a place its things, and either hand every two-handed weapon', () => {
        const noShield = toggleSlot(0, 'off_hand');
        expect(noShield).toBe(1 << 19);
        expect(slotForbidden(noShield, 'off_hand')).toBe(true);
        expect(mayWear(noShield, worn('off_hand'))).toBe(false);
        expect(mayWear(noShield, worn('main_hand', 'one_handed'))).toBe(true);
        expect(mayWear(noShield, worn('main_hand', 'two_handed'))).toBe(false);
        expect(mayWear(toggleSlot(0, 'main_hand'), worn('main_hand', 'two_handed'))).toBe(false);
        expect(mayWear(toggleSlot(0, 'head'), worn('main_hand', 'two_handed'))).toBe(true);
    });

    it('refuses an attack by the means that is off, with its line', () => {
        expect(meansRefusal(withRules('noMelee'), 'melee')).toBe('Melee has been turned off for this duel.');
        expect(meansRefusal(withRules('noMelee'), 'ranged')).toBeUndefined();
        expect(hasRule(withRules('noMelee'), 'noRanged')).toBe(false);
    });
});

/** Jagex's own picture of the second screen (dueling_interface2.gif, archived 30 April 2006), and the films in the checklist. */
describe('what the second screen says', () => {
    it('of a duel with no rules', () => {
        expect(linesOf(0)).toEqual({ before: ['Nothing will be changed.'], during: ['You will fight using normal combat.'] });
    });

    it('of what is taken off, restored and stopped, and of each rule in its order', () => {
        expect(linesOf(toggleSlot(withRules('noDrinks', 'noPrayer', 'noSpecials', 'noMagic', 'noForfeit'), 'head'))).toEqual({
            before: ['Some worn items will be taken off.', 'Boosted stats will be restored.', 'Existing prayers will be stopped.'],
            during: [
                'You can not forfeit the duel.',
                'You can not use magic attacks.',
                'You can not use special attacks.',
                'You can not use drinks.',
                'You can not use prayer.',
            ],
        });
    });
});
