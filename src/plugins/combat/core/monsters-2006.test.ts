import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import type { NpcServerConfig } from '@engine/config/npc-config';
import { combatLevelOf } from '@engine/world/actor/skills';

/**
 * Imported monsters against tip.it's bestiary of October 2006 (rune-js-research's MONSTERS-2006.md) and the OSRS wiki's
 * entry of the same creature.
 */
const IMPORTED = join(__dirname, '../../../../data/config/npcs/imported');
const all: Record<string, NpcServerConfig> = {};
for (const name of readdirSync(IMPORTED)) {
    for (const [key, { variations = [], ...entry }] of Object.entries<NpcServerConfig>(
        JSON.parse(readFileSync(join(IMPORTED, name), 'utf8')),
    )) {
        all[key] = entry as NpcServerConfig;
        for (const variation of variations) all[`${key}:${variation.suffix}`] = variation as NpcServerConfig;
    }
}
const drops = (key: string): string[] => (all[key].drop_table ?? []).map(({ itemKey }) => itemKey ?? '');

describe('the imported monsters', () => {
    it.each([
        ['rs:skeleton:91', 21, 24],
        ...['', ':750', ':2724', ':2725', ':3291', ':3581'].map((suffix): [string, number, number] => [`rs:skeleton${suffix}`, 22, 29]),
        // The Warriors' Guild's; Ardougne Zoo's (rs:cyclops) has 55
        ['rs:cyclops:4291', 56, 75],
    ])('%s, level %i, has %i hitpoints and is of its level', (key, level, hitpoints) => {
        const { cache, skills } = all[key];
        expect(cache?.combat_level).toBe(level);
        const stats = skills as Record<string, number>;
        expect(stats.hitpoints).toBe(hitpoints);
        expect(combatLevelOf({ ranged: 1, magic: 1, prayer: 1, ...stats } as never)).toBe(level);
    });

    // Jagex's manual (2594, 2 November 2006): they attack "if you wander past, and they think they can kill you"; the RuneScape wiki of 27 November 2006
    // warns those of lower levels. In OSRS two of them (4276, the quest's, and 4279) passed a player of level 126 a tile away and did not turn
    // (capture 1858). Lost City 377 has the quest's go for any level
    it.each(['rs:jail_guard', 'rs:jail_guard:448', 'rs:jail_guard:449', 'rs:jail_guard:917'])(
        '%s sets upon a passer-by, but not one of more than twice its level',
        key => {
            expect(all[key].combat).toMatchObject({ aggressive: true, aggression_radius: 5 });
            expect(all[key].combat?.hunts_any_level).toBeUndefined();
        },
    );

    it('leave Elvarg 80 hitpoints, which with her 70s make her level 83 (tip.it, 8 November 2006; OSRS)', () => {
        const { skills, cache } = JSON.parse(readFileSync(join(IMPORTED, '..', 'dragons.json'), 'utf8'))['rs:elvarg'] as NpcServerConfig;
        const { hitpoints, attack, strength, defence } = skills as Record<string, number>;
        expect(hitpoints).toBe(80);
        // Her Magic is not counted: by these three she is a fighter
        expect(combatLevelOf({ hitpoints, attack, strength, defence, ranged: 1, magic: 1, prayer: 1 } as never)).toBe(cache?.combat_level);
    });

    it.each([
        'rs:nechryael',
        'rs:death_spawn',
        'rs:abyssal_demon',
        'rs:pyrefiend',
        'rs:pyrefiend:1634',
        'rs:pyrefiend:1635',
        'rs:pyrefiend:1636',
        'rs:chronozon',
        'rs:holthion',
        'rs:othainian',
        'rs:doomion',
    ])('%s leaves ashes each time, as before 16 June 2021', key => {
        expect(all[key].drop_table?.filter(({ itemKey }) => itemKey === 'rs:ashes')).toEqual([
            { itemKey: 'rs:ashes', frequency: 'always', amount: 1 },
        ]);
    });

    it('leave bones where that is all they left in October 2006', () => {
        for (const [key, bones] of [
            ['rs:bouncer', 'rs:bones'],
            ['rs:halla', 'rs:bones'],
            ['rs:giant_crypt_spider', 'rs:bones'],
            ['rs:death_wing', 'rs:bones_bat'],
            ['rs:thrower_troll:1132', 'rs:bones_big'],
            ['rs:skeleton:1471', 'rs:bones_monkey_skeleton_gorilla'],
        ]) {
            expect(all[key].drop_table).toEqual([{ itemKey: bones, frequency: 'always', amount: 1 }]);
        }
    });

    it("leave the pieces Jagex's manual names for bloodvelds and desert lizards (article 2159, 14 July 2006)", () => {
        for (const key of ['rs:bloodveld', 'rs:bloodveld:1619']) expect(drops(key)).toContain('rs:black_boots');
        for (const key of ['rs:desert_lizard', 'rs:desert_lizard:2805', 'rs:desert_lizard:2806']) {
            expect(drops(key)).toEqual(expect.arrayContaining(['rs:mystic_gloves:4115', 'rs:mystic_boots:4117']));
        }
    });

    it.each(['rs:ghost:104', 'rs:salarin_the_twisted'])('%s attacks first', key => {
        expect(all[key].combat?.aggressive).toBe(true);
    });

    it.each([
        'rs:dark_wizard:3242',
        'rs:dark_wizard:3245',
        'rs:banshee',
        'rs:cockatrice',
        'rs:crawling_hand',
        'rs:cave_crawler',
        'rs:afflicted',
    ])('%s drops no energy potion, as none did in October 2006', key => {
        expect(drops(key).length).toBeGreaterThan(5);
        expect(drops(key).filter(item => item.includes('energy_potion'))).toEqual([]);
    });

    it('keep the bones Rag and Bone Man wishes for until that quest asks for them', () => {
        const wished =
            /^rs:(wolf|jackal|troll|zogre|rat|giant_rat|basilisk|mogre)_bone$|^rs:(ogre|dagannoth|bear)_ribs$|^rs:(giant_bat|bat|seagull|terrorbird|vulture)_wing$|^rs:ram_skull$/;
        expect(
            Object.keys(all)
                .flatMap(drops)
                .filter(item => wished.test(item)),
        ).toEqual([]);
    });

    it("have the cave bug's herbs and runes, and the skeleton mage's bones", () => {
        expect(drops('rs:cave_bug')).toEqual(expect.arrayContaining(['rs:grimy_guam', 'rs:nature_rune', 'rs:water_rune']));
        expect(drops('rs:skeleton_mage')).toContain('rs:bones');
    });
});
