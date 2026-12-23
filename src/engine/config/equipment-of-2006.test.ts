import { resolve } from 'path';
import { type ItemDetails, loadItemConfigurations } from './item-config';
import { ItemRegistry } from './item-registry';

/**
 * Bonuses that OSRS changed between 2014 and 2024, held to what they were before: our equipment was read from the OSRS wiki of today, and
 * 475 values on 344 items were those of after the changes. The old values are the wiki's, in each item's dated changes; Lost City 377
 * has the same wherever it has the item.
 *
 * Jagex's own manual of 2 November 2006 prints the bonuses of 430 pieces, of every metal, hide and robe. Ours are the same but for its misprints
 * (listed in the review's manual-combat.md).
 */
type Stat = 'attack.magic' | 'attack.ranged' | 'defence.magic' | 'strength' | 'ranged_strength' | 'magic_damage' | 'prayer';

const statOf = ({ equipmentData }: ItemDetails, stat: Stat): number => {
    const [group, name] = stat.split('.') as [string, 'magic' | 'ranged' | undefined];
    if (name) {
        return (group === 'attack' ? equipmentData?.offensiveBonuses : equipmentData?.defensiveBonuses)?.[name] ?? 0;
    }
    return equipmentData?.skillBonuses?.[stat as 'strength' | 'ranged_strength' | 'magic_damage' | 'prayer'] ?? 0;
};

// Their names in the 435: "Adam platebody (t)", "Saradomin plate", "Rune heraldic helm", "Black shield(h1)", "Bronze jav'n(p++)"
const METAL = '(?:bronze|iron|steel|black|white|mithril|adam|adamant|rune|gilded|guthix|saradomin|zamorak|initiate|proselyte)';
const poisoned = (name: string): RegExp => new RegExp(`^${name}(?:\\(p\\+*\\))?$`, 'i');
const metal = (piece: string): RegExp => new RegExp(`^${METAL} ${piece}(?: ?\\([gt]\\))?$`, 'i');

const HELD: [string, RegExp, Partial<Record<Stat, number>>][] = [
    ['a metal platebody', metal('(?:platebody|plate|hauberk)'), { 'attack.ranged': -10 }],
    ['metal legs', metal('(?:platelegs|plateskirt|cuisse|tasset)'), { 'attack.ranged': -7 }],
    ["Saradomin's legs", /^saradomin (?:legs|skirt)$/i, { 'attack.ranged': -7 }],
    ['a full helm', metal('(?:full helm|full|sallet|heraldic helm)'), { 'attack.ranged': -2 }],
    ['a kiteshield', metal('(?:kiteshield|kite|shield\\(h\\d\\))'), { 'attack.ranged': -2 }],
    ['a medium helm', /^(?:bronze|iron|steel|black|white|mithril|adamant|rune|dragon) med helm$/i, { 'attack.ranged': -1 }],
    ['a square shield', /^(?:bronze|iron|steel|black|white|mithril|adamant|rune|dragon) sq shield$/i, { 'attack.ranged': -2 }],
    [
        'Barrows legs of metal',
        /^(?:dharoks (?:plate)?legs|torags (?:plate)?legs|guthans chainskirt|veracs (?:plate)?skirt)(?: [1-9]\d*)?$/i,
        { 'attack.ranged': -7 },
    ],
    ["Karil's coif", /^karils coif(?: [1-9]\d*)?$/i, { 'attack.ranged': 3 }],
    ["Ahrim's", /^ahrims (?!.* 0$)/i, { magic_damage: 0 }],
    ['armour of a god', /^(?:guthix|saradomin|zamorak) (?:full|kite|plate|legs|skirt)/i, { prayer: 0 }],
    ['proselyte legs', /^proselyte (?:cuisse|tasset)$/i, { prayer: 5 }],
    ['a battlestaff', /^(?:(?:air|water|earth|fire|lava|mud) )?battlestaff$/i, { 'attack.magic': 10, 'defence.magic': 10 }],
    ['a mystic staff', /^mystic (?:air|water|earth|fire|lava|mud) staff$/i, { 'attack.magic': 10, 'defence.magic': 10 }],
    ['the skull sceptre', /^skull sceptre$/i, { 'attack.magic': 4 }],
    ['the seers ring', /^seers ring$/i, { 'attack.magic': 4, 'defence.magic': 4 }],
    ['infinity robes', /^infinity (?:hat|top|bottoms)$/i, { magic_damage: 0 }],
    ["the mage's book", /^mage's book$/i, { magic_damage: 0 }],
    ['an iron warhammer', /^iron warhammer$/i, { strength: 9 }],
    ['a black or white warhammer', /^(?:black|white) warhammer$/i, { strength: 19 }],
    ['a mithril warhammer', /^mithril warhammer$/i, { strength: 20 }],
    ['an adamant warhammer', /^addy warhammer$/i, { strength: 31 }],
    ['a rune warhammer', /^rune warhammer$/i, { strength: 48 }],
    ['a bronze dart', poisoned('bronze dart'), { 'attack.ranged': 3, ranged_strength: 1 }],
    ['an iron dart', poisoned('iron dart'), { 'attack.ranged': 4, ranged_strength: 3 }],
    ['a steel dart', poisoned('steel dart'), { 'attack.ranged': 5, ranged_strength: 4 }],
    ['a black dart', poisoned('black dart'), { 'attack.ranged': 7, ranged_strength: 6 }],
    ['a mithril dart', poisoned('mithril dart'), { 'attack.ranged': 8, ranged_strength: 7 }],
    ['an adamant dart', poisoned('adamant dart'), { 'attack.ranged': 11, ranged_strength: 10 }],
    ['a rune dart', poisoned('rune dart'), { 'attack.ranged': 15, ranged_strength: 14 }],
    ['a bronze javelin', poisoned("bronze jav(?:elin|'n)"), { 'attack.ranged': 5, ranged_strength: 6 }],
    ['an iron javelin', poisoned('iron javelin'), { 'attack.ranged': 8, ranged_strength: 10 }],
    ['a steel javelin', poisoned('steel javelin'), { 'attack.ranged': 12, ranged_strength: 12 }],
    ['a mithril javelin', poisoned('mithril javelin'), { 'attack.ranged': 17, ranged_strength: 18 }],
    ['an adamant javelin', poisoned('(?:adamant|addy) javelin'), { 'attack.ranged': 24, ranged_strength: 28 }],
    ['a rune javelin', poisoned('rune javelin'), { 'attack.ranged': 38, ranged_strength: 42 }],
];

// Stab, slash, crush, magic, ranged
const DRAGONHIDE: [string, string, number[]][] = [
    ['green', 'body', [40, 32, 45, 20, 40]],
    ['green', 'chaps', [22, 16, 24, 8, 22]],
    ['green', 'vamb', [3, 2, 4, 2, 0]],
    ['blue', 'body', [45, 37, 50, 30, 45]],
    ['blue', 'chaps', [25, 19, 27, 14, 25]],
    ['blue', 'vamb', [4, 3, 5, 4, 0]],
    ['red', 'body', [50, 42, 55, 40, 50]],
    ['red', 'chaps', [28, 22, 30, 20, 28]],
    ['red', 'vamb', [5, 4, 6, 6, 0]],
    ['black', 'body', [55, 47, 60, 50, 55]],
    ['black', 'chaps', [31, 25, 33, 28, 31]],
    ['black', 'vamb', [6, 5, 7, 8, 0]],
];

describe('the bonuses of 2006', () => {
    let items: ItemDetails[];

    beforeAll(async () => {
        const registry = ItemRegistry.load(resolve('data/config/item-registry.json'), { readonly: true });
        items = Object.values((await loadItemConfigurations(resolve('data/config/items'), registry)).items).filter(
            ({ equipmentData }) => equipmentData?.equipmentSlot,
        );
    });

    it.each(HELD)('of %s', (_name, named, stats) => {
        const those = items.filter(({ name }) => named.test(name ?? ''));
        expect(those.length).toBeGreaterThan(0);
        const has = (item: ItemDetails) => Object.fromEntries(Object.keys(stats).map(stat => [stat, statOf(item, stat as Stat)]));
        expect(those.map(item => [item.key, has(item)])).toEqual(those.map(({ key }) => [key, stats]));
    });

    it.each(DRAGONHIDE)("of %s d'hide %s", (colour, piece, defences) => {
        const item = items.find(({ name }) => name?.toLowerCase() === `${colour} d'hide ${piece}`)!;
        const { stab, slash, crush, magic, ranged } = item.equipmentData!.defensiveBonuses!;
        expect([stab, slash, crush, magic, ranged]).toEqual(defences);
    });

    // Three where the manual and the RuneScape wiki of late 2007 agree against OSRS (articles 2157, 2250 and the metal ones)
    it('of an adamant warhammer, Khazard armour and the red decorative sword', () => {
        const named = (key: string) => items.find(item => item.key === key)!.equipmentData!;
        expect(named('rs:adamant_warhammer').offensiveBonuses?.crush).toBe(33);
        expect(named('rs:khazard_armour').defensiveBonuses?.stab).toBe(0);
        expect(named('rs:decorative_sword').offensiveBonuses).toMatchObject({ stab: 9, slash: 14 });
    });

    it('and what took both hands', () => {
        const staff = items.filter(({ name }) =>
            /^ahrims staff(?: [1-9]\d*)?$|^(?:cutthroat|guilded smile|bronze fist|lucky shot|treasure|phasmatys) flag$/i.test(name ?? ''),
        );
        expect(staff.length).toBe(11);
        expect(staff.filter(({ equipmentData }) => equipmentData?.equipmentType !== 'two_handed').map(({ key }) => key)).toEqual([]);
    });
});
