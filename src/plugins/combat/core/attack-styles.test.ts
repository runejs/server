import type { WeaponStyle } from '@engine/config/item-config';
import { attackStyleTables, stanceBonus } from './attack-styles';

jest.mock('@engine/config/config-handler', () => ({ findItem: jest.fn() }));

const WEAPON_STYLES: WeaponStyle[] = [
    'axe',
    'hammer',
    'bow',
    'claws',
    'crossbow',
    'gun',
    'slash_sword',
    '2h_sword',
    'pickaxe',
    'halberd',
    'polestaff',
    'scythe',
    'spear',
    'banner',
    'mace',
    'dagger',
    'magical_staff',
    'darts',
    'unarmed',
    'whip',
];

describe('the attack style tables', () => {
    it.each(WEAPON_STYLES)('%s has a table', weaponStyle => {
        expect(attackStyleTables[weaponStyle]).toBeDefined();
        expect(attackStyleTables[weaponStyle].styles.length).toBeGreaterThan(0);
    });

    it.each(WEAPON_STYLES)("%s lists its styles in varp order, so a style's index is its varp value", weaponStyle => {
        attackStyleTables[weaponStyle].styles.forEach((style, index) => {
            // The staff's defensive casting shares its varp with the other, and a varbit tells them apart
            expect(style.varp).toBe(style.defensive ? index - 1 : index);
        });
    });

    it.each(WEAPON_STYLES)('%s has one button per style, none of them the auto-retaliate toggle', weaponStyle => {
        const table = attackStyleTables[weaponStyle];
        const buttons = table.styles.map(style => style.button);
        expect(new Set(buttons).size).toBe(buttons.length);
        expect(buttons).not.toContain(table.retaliateButton);
    });

    // The banner fights from the spear's tab: the same four buttons, with stances of its own
    const SHARED_TABS: Partial<Record<WeaponStyle, WeaponStyle>> = { banner: 'spear' };

    it('uses a different widget for every weapon style but those sharing a tab', () => {
        const widgets = WEAPON_STYLES.filter(weaponStyle => !SHARED_TABS[weaponStyle]).map(
            weaponStyle => attackStyleTables[weaponStyle].widget,
        );
        expect(new Set(widgets).size).toBe(widgets.length);
    });

    it.each(Object.entries(SHARED_TABS))("%s shares %s's tab, button for button", (weaponStyle, shared) => {
        const table = attackStyleTables[weaponStyle as WeaponStyle];
        const other = attackStyleTables[shared as WeaponStyle];
        expect(table.widget).toBe(other.widget);
        expect(table.retaliateButton).toBe(other.retaliateButton);
        expect(table.special).toEqual(other.special);
        expect(table.styles.map(style => [style.name, style.button, style.varp])).toEqual(
            other.styles.map(style => [style.name, style.button, style.varp]),
        );
    });

    it('carries animations for the unarmed table, which no item can', () => {
        expect(attackStyleTables.unarmed.animations?.attack.punch).toBe(422);
        expect(attackStyleTables.unarmed.animations?.block).toBe(424);
    });
});

describe('stance bonuses', () => {
    it('should give three to one skill, or one to each on controlled', () => {
        expect(stanceBonus('accurate')).toEqual({ attack: 3, strength: 0, defence: 0 });
        expect(stanceBonus('aggressive')).toEqual({ attack: 0, strength: 3, defence: 0 });
        expect(stanceBonus('defensive')).toEqual({ attack: 0, strength: 0, defence: 3 });
        expect(stanceBonus('controlled')).toEqual({ attack: 1, strength: 1, defence: 1 });
        expect(stanceBonus('rapid')).toEqual({ attack: 0, strength: 0, defence: 0 });
    });
});
