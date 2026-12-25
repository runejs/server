import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import type { DropTable, NpcServerConfig } from '@engine/config/npc-config';

/**
 * What the bosses of the boss branch and the Kalphites leave: the items tip.it's bestiary lists on its pages of September and
 * October 2006 (rune-js-research's MONSTERS-2006.md), and nothing OSRS put in later.
 */
const CONFIG = join(__dirname, '../../../../data/config');
const read = <T>(...path: string[]): T => JSON.parse(readFileSync(join(CONFIG, ...path), 'utf8'));
const npcs: Record<string, NpcServerConfig> = Object.assign(
    {},
    ...readdirSync(join(CONFIG, 'npcs', 'imported')).map(name => read<Record<string, NpcServerConfig>>('npcs', 'imported', name)),
);
const items = read<{ ids: Record<string, number> }>('item-registry.json').ids;
const drops = (key: string): DropTable[] => npcs[key].drop_table ?? [];
const names = (key: string): string[] => drops(key).map(({ itemKey, table, maker }) => (itemKey ?? table ?? maker)!.replace('rs:', ''));
const share = (frequency: string): number => {
    const [over, under] = frequency.split('/').map(Number);
    return over / under;
};

const BOSSES: [key: string, leaves: string[], later: string[]][] = [
    [
        'rs:kalphite_queen:1160',
        ['dragon_chainbody:3140', 'dragon_2h_sword', 'kq_head', 'lava_battlestaff', 'rune_chainbody', 'wine_of_zamorak:noted'],
        ['grapes:noted', 'battlestaff:noted', 'red_d_hide_body', 'potato_cactus:noted'],
    ],
    [
        'rs:chaos_elemental',
        ['dragon_2h_sword', 'mithril_dart', 'strange_fruit', 'weapon_poison', 'tuna'],
        ['dragon_dagger', 'dragon_platelegs'],
    ],
    ['rs:dagannoth_rex', ['bones_dagannoth', 'dagannoth_hide', 'berserker_ring', 'warrior_ring', 'dragon_axe'], []],
    ['rs:giant_mole', ['bones_big', 'mole_claw', 'mole_skin', 'amulet_of_strength', 'oyster_pearls'], []],
    ['rs:kalphite_guardian', ['rune_chainbody', 'mithril_sword', 'lobster'], []],
    ['rs:kalphite_soldier', ['steel_full_helm', 'mithril_chainbody', 'waterskin_4'], []],
    ['rs:kalphite_worker', ['iron_sword', 'hardleather_body', 'waterskin_4'], []],
];

describe('the bosses and the Kalphites', () => {
    it.each(BOSSES)('%s leaves what it did in October 2006', (key, leaves, later) => {
        expect(names(key)).toEqual(expect.arrayContaining(leaves));
        expect(names(key).filter(name => later.includes(name) || /dragon_pickaxe|energy_potion|_ribs$/.test(name))).toEqual([]);
        expect(drops(key).filter(({ itemKey }) => itemKey && items[itemKey] === undefined)).toEqual([]);
    });

    it.each(BOSSES)('%s rolls no list past one', key => {
        const lists = new Map<string, number>();
        for (const { group, frequency } of drops(key)) {
            if (group) lists.set(group, (lists.get(group) ?? 0) + share(frequency));
        }
        for (const total of lists.values()) expect(total).toBeLessThanOrEqual(1.000_1);
        // Only the Chaos Elemental has two (the RuneScape wiki, January 2008)
        expect(lists.size).toBe(key === 'rs:chaos_elemental' ? 2 : 1);
    });

    it('come back', () => {
        for (const [key] of BOSSES) expect(npcs[key].respawn_time).toBeGreaterThan(0);
    });
});
