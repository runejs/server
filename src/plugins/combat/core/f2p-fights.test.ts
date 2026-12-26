import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { type DropTable, type NpcPresetConfiguration, type NpcServerConfig, mergeRaw, resolveNpcExtends } from '@engine/config/npc-config';
import { combatLevelOf } from '@engine/world/actor/skills';
import { maxHit, npcEffectiveLevel } from './formulas';

/**
 * The free players' monsters that could not be fought ("You can't attack this npc."), and those that fought as another kind:
 * goblins above level 2 and the dwarf guard. Hitpoints and max hits are OSRS's, by the level the 435 cache gives each.
 */
const NPCS = join(__dirname, '../../../../data/config/npcs');
const files = [NPCS, join(NPCS, 'imported')].flatMap(folder =>
    readdirSync(folder)
        .filter(name => name.endsWith('.json'))
        .map(name => JSON.parse(readFileSync(join(folder, name), 'utf8')) as Record<string, NpcServerConfig>),
);
const presets: NpcPresetConfiguration = Object.assign(
    {},
    ...files.map(file => (file as { presets?: NpcPresetConfiguration }).presets ?? {}),
);
const all: Record<string, NpcServerConfig> = Object.assign({}, ...files);

const configOf = (key: string): NpcServerConfig => {
    const [, base, suffix] = /^(rs:[^:]+)(?::(\d+))?$/.exec(key)!;
    if (all[key]) {
        return resolveNpcExtends(all[key], presets);
    }
    const { variations, ...parent } = all[base];
    return mergeRaw(
        parent as NpcServerConfig,
        variations!.find(variation => String(variation.suffix) === suffix),
    );
};

const barbarians = (level: number, hitpoints: number, hit: number, ...ids: number[]): [string, number, number, number][] =>
    ids.map(id => [`rs:barbarian:${id}`, level, hitpoints, hit]);

const FIGHTERS: [key: string, level: number, hitpoints: number, maxHit: number][] = [
    ...[1086, 2675, 3223, 3224, 3225].map((id): [string, number, number, number] => [`rs:man:${id}`, 2, 7, 1]),
    ['rs:drunken_man', 3, 7, 1],
    ['rs:cuffs', 3, 7, 1],
    ['rs:cow:1767', 2, 8, 1],
    ['rs:cow_calf', 2, 6, 1],
    ['rs:cow_calf:1768', 2, 6, 1],
    ['rs:cow_calf:2310', 2, 6, 1],
    ['rs:giant_rat:446', 3, 5, 1],
    ['rs:giant_rat:2722', 3, 5, 1],
    ['rs:giant_rat:2723', 3, 5, 1],
    ...barbarians(17, 24, 3, 3246, 3248, 3249, 3253, 3260),
    ...barbarians(10, 18, 2, 3247, 3250, 3251, 3252, 3255, 3256, 3257, 3258, 3261, 3262),
    ...barbarians(9, 20, 2, 3263),
    ['rs:dwarf:3219', 11, 16, 2],
    ['rs:dwarf:3268', 11, 16, 2],
    ['rs:dwarf:3269', 11, 16, 2],
    ['rs:dwarf:3270', 11, 16, 2],
    ['rs:dwarf:3271', 11, 16, 2],
    ['rs:dwarf:3273', 11, 18, 2],
    ['rs:dwarf:3274', 11, 13, 2],
    ['rs:white_knight:3348', 38, 52, 6],
    ['rs:white_knight:3349', 39, 52, 6],
    ['rs:white_knight:3350', 42, 55, 7],
    ['rs:guard:3230', 19, 22, 3],
    ['rs:guard:3241', 19, 22, 3],
    ['rs:pirate:2695', 23, 20, 3],
    ['rs:thief:2696', 16, 17, 2],
    ['rs:mugger:2697', 6, 8, 1],
    ['rs:black_knight:2698', 33, 42, 4],
    ['rs:ice_warrior:3073', 57, 59, 6],
    ['rs:guard:3', 10, 16, 2],
    ...['with_spear', 'green_with_sprear', 'red_with_sprear', 'red_with_shield', 'green_with_shield'].map(
        (name): [string, number, number, number] => [`rs:goblin_${name}`, 5, 12, 1],
    ),
    ...[3264, 3265, 3266, 3267, ...Array.from({ length: 14 }, (_, i) => 4479 + i), 4499].map((id): [string, number, number, number] => [
        `rs:goblin:${id}`,
        5,
        12,
        1,
    ]),
    // The Vault of War's own, with fewer hitpoints than a village goblin
    ['rs:goblin:4407', 5, 5, 1],
    ['rs:goblin_with_helmet', 13, 16, 2],
    ['rs:goblin:4408', 13, 16, 2],
    ['rs:goblin_guard', 42, 43, 5],
];
/** Not melee, or not of its own level (operator-rulings MF-59). */
const OTHERS: [key: string, level: number, hitpoints: number][] = [
    ['rs:barbarian:3259', 15, 24],
    ['rs:witch:3292', 25, 10],
    ['rs:dwarf:3220', 11, 16],
];

const always = (table: DropTable[] = []) => table.filter(({ frequency }) => frequency === 'always').map(({ itemKey }) => itemKey);

describe("the free players' monsters", () => {
    it.each([...FIGHTERS, ...OTHERS])('%s, level %i, has a whole fight', (key, level, hitpoints) => {
        const { cache, killable, skills, combat, offensive_stats, animations, drop_table, respawn_time } = configOf(key);
        expect(cache?.combat_level).toBe(level);
        expect(skills?.hitpoints).toBe(hitpoints);
        expect([killable, !!combat?.type, !!combat?.attack_type, !!offensive_stats?.speed, !!respawn_time]).toEqual(Array(5).fill(true));
        expect([combat?.sounds?.attack, combat?.sounds?.defend, combat?.sounds?.death]).not.toContain(undefined);
        expect([animations?.attack ?? combat?.attacks?.[0].animation, animations?.defend, animations?.death]).not.toContain(undefined);
        // An ice warrior leaves nothing certain (tip.it and the RuneScape wiki, October 2006)
        expect(always(drop_table)).toEqual(key.startsWith('rs:ice_warrior') ? [] : expect.arrayContaining(['rs:bones']));
    });

    it.each(FIGHTERS)('%s is of level %i by its stats, and hits as high as in OSRS', (key, level, _hitpoints, hit) => {
        const { skills, offensive_stats } = configOf(key);
        const { hitpoints = 1, attack = 1, strength = 1, defence = 1, ranged = 1, magic = 1 } = skills as Record<string, number>;
        expect(combatLevelOf({ hitpoints, attack, strength, defence, ranged, magic, prayer: 1 })).toBe(level);
        expect(maxHit(npcEffectiveLevel(strength), offensive_stats?.strength ?? 0)).toBe(hit);
    });

    /** Lists checked against tip.it's bestiary of October 2006 (rune-js-research's MONSTERS-2006.md). */
    it.each([
        ['rs:white_knight', ['rs:nature_rune', 'rs:law_rune', 'rs:adamant_arrow', 'rs:iron_bar']],
        ['rs:white_knight:1092', ['rs:nature_rune', 'rs:law_rune', 'rs:adamant_arrow', 'rs:iron_bar']],
        ...['rs:man', 'rs:man:0', 'rs:man:1', 'rs:narf', 'rs:rusty', 'rs:jeff'].map((key): [string, string[]] => [
            key,
            ['rs:bronze_med_helm', 'rs:earth_talisman', 'rs:fishing_bait', 'rs:cabbage'],
        ]),
        ...FIGHTERS.filter(([key, level]) => level === 5 && key !== 'rs:goblin_with_spear').map(([key]): [string, string[]] => [
            key,
            ['rs:goblin_mail', 'rs:bronze_spear', 'rs:grapes'],
        ]),
        ...['rs:guard:3', 'rs:guard:4257', 'rs:guard:4258', 'rs:guard:4259', 'rs:guard:4260'].map((key): [string, string[]] => [
            key,
            ['rs:bronze_pickaxe', 'rs:hammer', 'rs:iron_battleaxe', 'rs:coal'],
        ]),
    ])('%s drops what it did in 2006, and nothing of later years', (key, items) => {
        const { drop_table } = configOf(key);
        const dropped = drop_table!.map(({ itemKey }) => itemKey ?? '');
        expect(dropped).toEqual(expect.arrayContaining(items));
        expect(dropped.filter(item => /energy_potion|goblin_skull/.test(item))).toEqual([]);
        expect(always(drop_table)).toEqual(['rs:bones']);
    });

    it('has the ice warriors leave nothing certain, and a duckling mind its own business', () => {
        for (const key of ['rs:ice_warrior', 'rs:ice_warrior:145', 'rs:ice_warrior:3073']) {
            expect(always(configOf(key).drop_table)).toEqual([]);
        }
        expect(configOf('rs:duckling').combat?.aggressive).toBeFalsy();
    });

    it.each(['rs:witch', 'rs:witch:177', 'rs:witch:3292'])('%s casts Weaken and Fire Strike, for up to 8', key => {
        const { combat, skills } = configOf(key);
        expect(combat?.type).toBe('magic');
        expect(combat?.aggressive).toBeFalsy();
        expect(combat?.attacks?.map(attack => (attack as { spell?: string }).spell)).toEqual(['rs:weaken', 'rs:fire_strike']);
        expect(skills?.magic).toBe(30);
    });

    it("has Port Sarim's jailed mugger and Black Knight drop bones alone, and the mugger attack first", () => {
        for (const key of ['rs:mugger:2697', 'rs:black_knight:2698']) {
            expect(configOf(key).drop_table).toEqual([{ itemKey: 'rs:bones', frequency: 'always', amount: 1 }]);
        }
        expect(configOf('rs:mugger:2697').combat?.aggressive).toBe(true);
        expect(configOf('rs:black_knight:2698').combat?.aggressive).toBeFalsy();
    });
});
