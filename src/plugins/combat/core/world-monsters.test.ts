import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import type { NpcServerConfig } from '@engine/config/npc-config';
import { combatLevelOf } from '@engine/world/actor/skills';

/**
 * The members' monsters the world's spawns brought that could not be fought ("You can't attack this npc."): each has a whole
 * fight, with the hitpoints the OSRS wiki gives it by its identity there (src/tools/npc-looks.ts).
 */
const IMPORTED = join(__dirname, '../../../../data/config/npcs/imported');
const all: Record<string, NpcServerConfig> = Object.assign(
    {},
    ...readdirSync(IMPORTED).map(name => JSON.parse(readFileSync(join(IMPORTED, name), 'utf8'))),
);
const configOf = (key: string): NpcServerConfig => all[key];

const MONSTERS: [key: string, level: number, hitpoints: number][] = [
    ['rs:bat', 6, 8],
    ['rs:fire_elemental', 35, 30],
    ['rs:earth_elemental', 35, 35],
    ['rs:air_elemental', 34, 30],
    ['rs:water_elemental', 34, 30],
    ['rs:rock', 111, 140],
    ['rs:pee_hat', 91, 120],
    ['rs:kraka', 91, 120],
    ['rs:mountain_troll:1108', 69, 90],
    ['rs:mountain_troll:1110', 69, 90],
    ['rs:troll_general', 113, 140],
    ['rs:troll_general:1116', 113, 140],
    ['rs:troll_general:1117', 113, 140],
    ['rs:troll_spectator:1120', 71, 90],
    ['rs:troll_spectator:1122', 71, 90],
    ['rs:dad', 101, 120],
    ['rs:twig:1128', 71, 90],
    ['rs:berry:1129', 71, 90],
    ['rs:the_shaikahan', 83, 100],
    ['rs:rabbit', 2, 5],
    ['rs:rabbit:1193', 2, 5],
    ['rs:rabbit:1194', 2, 5],
    ['rs:grizzly_bear:1195', 42, 35],
    ['rs:grizzly_bear_cub', 33, 35],
    ['rs:grizzly_bear_cub:1197', 36, 35],
    ['rs:ghoul', 42, 50],
    ['rs:leech', 52, 45],
    ['rs:bunny', 2, 5],
    ['rs:bunny:1321', 2, 5],
    ['rs:bear_cub', 15, 20],
    ['rs:bear_cub:1327', 15, 20],
    ['rs:dagannoth', 74, 70],
    ['rs:dagannoth:1339', 74, 70],
    ['rs:dagannoth:1340', 74, 70],
    ['rs:dagannoth:1341', 92, 120],
    ['rs:dagannoth:1342', 92, 120],
    ['rs:dagannoth:1343', 92, 120],
    ['rs:rabbit:1404', 2, 5],
    ['rs:monkey_guard:1459', 167, 130],
    ['rs:monkey_guard:1460', 167, 130],
    ['rs:monkey_zombie', 98, 60],
    ['rs:monkey_zombie:1466', 129, 90],
    ['rs:monkey_zombie:1467', 82, 60],
    ['rs:bird', 11, 10],
    ['rs:ice_troll:1562', 120, 100],
    ['rs:ice_troll:1564', 120, 120],
    ['rs:experiment', 51, 40],
    ['rs:experiment:1677', 25, 100],
    ['rs:experiment:1678', 25, 100],
    ['rs:undead_cow', 2, 8],
    ['rs:cave_goblin', 3, 10],
    ['rs:cave_goblin:1823', 3, 10],
    ['rs:cave_goblin:1824', 3, 10],
    ['rs:cave_goblin:1825', 3, 10],
    ['rs:giant_frog', 99, 100],
    ['rs:big_frog', 24, 25],
    ['rs:ice_troll:1938', 120, 100],
    ['rs:ice_troll:1940', 120, 120],
    ['rs:mummy:1961', 103, 90],
    ['rs:mummy:1962', 103, 90],
    ['rs:mummy:1963', 103, 90],
    ['rs:mummy:1964', 103, 90],
    ['rs:crocodile', 63, 62],
    ['rs:locust', 18, 27],
    ['rs:mummy:2015', 84, 90],
    ['rs:mummy:2016', 84, 90],
    ['rs:mummy:2017', 84, 90],
    ['rs:mummy:2018', 84, 90],
    ['rs:mummy:2019', 84, 90],
    ['rs:giant_crypt_rat', 76, 70],
    ['rs:zogre', 44, 71],
    ['rs:zogre:2045', 44, 71],
    ['rs:zogre:2046', 44, 71],
    ['rs:zogre:2047', 44, 71],
    ['rs:zogre:2048', 44, 71],
    ['rs:zogre:2049', 44, 71],
    ['rs:skogre', 44, 71],
    ['rs:zogre:2051', 44, 71],
    ['rs:zogre:2052', 44, 71],
    ['rs:zogre:2053', 44, 71],
    ['rs:zogre:2054', 44, 71],
    ['rs:zogre:2055', 44, 71],
    ['rs:skogre:2056', 44, 71],
    ['rs:cave_goblin_miner', 11, 10],
    ['rs:cave_goblin_miner:2070', 11, 10],
    ['rs:cave_goblin_miner:2071', 11, 10],
    ['rs:cave_goblin_miner:2072', 11, 10],
    ['rs:cave_goblin_guard', 26, 26],
    ['rs:cave_goblin_guard:2074', 24, 26],
    ['rs:cave_goblin_miner:2076', 11, 10],
    ['rs:cave_goblin_miner:2078', 11, 10],
    ['rs:dagannoth:2455', 90, 95],
    ['rs:pheasant', 3, 5],
    ['rs:pheasant:2460', 3, 5],
    ['rs:pheasant:2461', 3, 5],
    ['rs:pheasant:2462', 3, 5],
    ['rs:tzhaar_hur:2600', 74, 80],
    ['rs:tzhaar_hur:2601', 74, 80],
    ['rs:tzhaar_hur:2602', 74, 80],
    ['rs:tzhaar_hur:2603', 74, 80],
    ['rs:tzhaar_xil:2607', 133, 120],
    ['rs:tzhaar_xil:2608', 133, 120],
    ['rs:tzhaar_ket:2614', 149, 140],
    ['rs:tzhaar_ket:2615', 149, 140],
    ['rs:tzhaar_ket:2616', 149, 140],
    ['rs:shadow', 73, 15],
    ['rs:dagannoth_fledgeling', 70, 100],
    ['rs:giant_rock_crab:2885', 137, 180],
    ['rs:dagannoth:2888', 90, 95],
    ['rs:cow:3309', 2, 8],
    ['rs:baby_tanglefoot', 45, 40],
    ['rs:baby_tanglefoot:3320', 45, 40],
    ['rs:crab:3421', 23, 19],
    ['rs:mudskipper', 30, 20],
    ['rs:mudskipper:3423', 31, 20],
    ['rs:crab:3424', 21, 18],
    ['rs:big_snake', 84, 120],
    ['rs:angry_giant_rat:3662', 47, 50],
    ['rs:angry_bear:3664', 47, 50],
    ['rs:fear_reaper:3665', 55, 57],
    ['rs:confusion_beast:3666', 63, 64],
    ['rs:hopeless_creature:3667', 71, 71],
    ['rs:vulture:3675', 31, 10],
    ['rs:tortoise:3819', 79, 100],
    ['rs:temple_guardian', 30, 45],
    ['rs:vampire:1223', 61, 40],
    ['rs:blood_blamish_snail', 20, 13],
    ['rs:bruise_blamish_snail', 20, 12],
    ['rs:blood_blamish_snail:1233', 20, 10],
    ['rs:bruise_blamish_snail:1235', 20, 15],
    ['rs:scorpion:1477', 38, 15],
    ['rs:jungle_spider:1478', 37, 35],
    ['rs:snake:1479', 24, 35],
    ['rs:desert_snake', 5, 6],
    ['rs:crypt_spider', 56, 60],
    ['rs:wallasalki', 98, 120],
    ['rs:tzhaar_mej', 103, 100],
    ['rs:tzhaar_mej:2592', 103, 100],
    ['rs:tzhaar_mej:2595', 103, 100],
    ['rs:tzhaar_mej:2597', 103, 100],
    ['rs:tzhaar_xil:2606', 133, 120],
    ['rs:tzhaar_xil:2609', 133, 120],
    ['rs:wallasalki:2884', 98, 120],
    ['rs:man:1024', 24, 60],
    ['rs:man:1025', 24, 60],
    ['rs:man:1026', 24, 60],
    ['rs:woman:1027', 24, 60],
    ['rs:woman:1028', 24, 60],
    ['rs:woman:1029', 24, 60],
    ['rs:wolfman', 88, 100],
    ['rs:wolfman:1031', 88, 100],
    ['rs:wolfman:1032', 88, 100],
    ['rs:wolfwoman', 88, 100],
    ['rs:wolfwoman:1034', 88, 100],
    ['rs:wolfwoman:1035', 88, 100],
    ['rs:monk_of_zamorak:1046', 30, 25],
    ['rs:archer:1073', 42, 50],
    ['rs:archer:1074', 42, 50],
    ['rs:archer:1075', 42, 50],
    ['rs:elf_warrior', 90, 105],
    ['rs:elf_warrior:1184', 108, 105],
    ['rs:elf_warrior:2361', 90, 105],
    ['rs:elf_warrior:2362', 90, 105],
    ['rs:mourner:2373', 108, 105],
    ['rs:tyras_guard:1203', 110, 110],
    ['rs:tyras_guard:1204', 110, 110],
    ['rs:loar_shade', 40, 38],
    ['rs:phrin_shade', 60, 56],
    ['rs:riyl_shade', 80, 76],
    ['rs:asyn_shade', 100, 90],
    ['rs:fiyr_shade', 120, 110],
    ['rs:lanzig', 48, 50],
    ['rs:freygerd', 48, 50],
    ['rs:ragnvald', 2, 1],
    ['rs:bardur', 94, 99],
    ['rs:padulah', 149, 130],
    ['rs:monkey_archer', 86, 50],
    ['rs:monkey_archer:1457', 86, 50],
    ['rs:monkey_archer:1458', 86, 50],
    ['rs:moss_giant:1681', 84, 120],
    ['rs:unnamed_1879', 56, 30],
    ['rs:unnamed_1882', 41, 30],
    ['rs:unnamed_1903', 55, 60],
    ['rs:plague_frog', 11, 10],
    ['rs:skeleton:2036', 77, 51],
    ['rs:skeleton:2037', 77, 51],
    ['rs:skeleton_mage:3851', 83, 80],
    ['rs:dark_beast', 182, 220],
    ['rs:zombie_pirate', 57, 52],
    ['rs:zombie_pirate:2838', 57, 52],
    ['rs:zombie_pirate:2839', 57, 52],
    ['rs:zombie_pirate:2840', 57, 52],
    ['rs:zombie_pirate:2841', 57, 52],
    ['rs:zombie_pirate:2842', 57, 52],
    ['rs:tarik', 21, 22],
    ['rs:poltenip', 21, 22],
    ['rs:radat', 21, 22],
];
/** No block on their skeleton. */
const NO_BLOCK = /^rs:(monkey_zombie|plague_frog)/;
/** No sound of theirs has a name. */
const SILENT = /^rs:experiment:\d+$/;

describe("the members' monsters", () => {
    it.each(MONSTERS)('%s, level %i, has a whole fight', (key, level, hitpoints) => {
        const { cache, killable, skills, combat, offensive_stats, animations } = configOf(key);
        expect(cache?.combat_level).toBe(level);
        expect(skills?.hitpoints).toBe(hitpoints);
        expect([killable, !!combat?.type, !!combat?.attack_type, !!offensive_stats?.speed]).toEqual([true, true, true, true]);
        expect([animations?.attack ?? combat?.attacks?.[0].animation, animations?.death]).not.toContain(undefined);
        expect(animations?.defend === undefined).toBe(NO_BLOCK.test(key));
        expect(combat?.sounds?.death === undefined).toBe(SILENT.test(key));
    });

    it('are of their level by their stats', () => {
        const others = MONSTERS.filter(([key, level]) => {
            const {
                hitpoints = 1,
                attack = 1,
                strength = 1,
                defence = 1,
                ranged = 1,
                magic = 1,
            } = configOf(key).skills as Record<string, number>;
            return combatLevelOf({ hitpoints, attack, strength, defence, ranged, magic, prayer: 1 }) !== level;
        });
        // The wiki's own: 100 hitpoints and defence 30 at level 25; 45 and 20s, Lost City 377's too, at level 30; the monk's
        // magic 40, which he never uses; the Tyras guards one level over
        expect(others.map(([key]) => key)).toEqual([
            'rs:experiment:1677',
            'rs:experiment:1678',
            'rs:temple_guardian',
            'rs:monk_of_zamorak:1046',
            'rs:tyras_guard:1203',
            'rs:tyras_guard:1204',
        ]);
    });
});

/**
 * Today's wiki splits the ranged defence 2006 had into three, so an import without `--ranged` leaves it out, and the monster
 * defends at 0 without a word.
 */
it('has a ranged defence for every monster imported, or says that no source has one', () => {
    const silent = Object.keys(all).filter(key => {
        const { combat, extends: preset, defensive_stats, ___unverified: mark } = all[key] as NpcServerConfig & { ___unverified?: string };
        return combat && !preset && defensive_stats?.ranged === undefined && !mark?.includes('NS-62');
    });
    expect(silent).toEqual([]);
});

/** On recordings of OSRS: 3226 (the Confusion beast, 8 of 8) and 2972 (Tyras' guards: 13 blows, struck 12 times, one fall). */
it('strikes as recorded: the Confusion beast, the elves with a polearm, and the guards of Tyras with their halberds', () => {
    expect(configOf('rs:confusion_beast:3666').animations?.attack).toBe(3818);
    // Lletya's two guards carry the polearm of Isafdar's elf (model 4033), and one is recorded with it (1156, 4 of 4)
    for (const key of ['rs:elf_warrior:1184', 'rs:elf_warrior:2359', 'rs:elf_warrior:2360']) {
        const { animations, combat } = configOf(key);
        expect([animations?.attack, animations?.defend, combat?.sounds?.attack, combat?.attack_range]).toEqual([428, 430, 1353, 2]);
    }
    for (const key of ['rs:tyras_guard:1203', 'rs:tyras_guard:1204']) {
        const { animations, combat } = configOf(key);
        expect([animations?.attack, combat?.sounds]).toEqual([440, { attack: 2524, defend: 29, death: 512 }]);
    }
});

/** The OSRS wiki: "Dark beasts do not follow tolerance rules". */
it('has the dark beast never get used to a player, and cast only where it cannot bite', () => {
    const { combat } = configOf('rs:dark_beast');
    expect([combat?.aggressive, combat?.ignores_tolerance]).toEqual([true, true]);
    expect(combat?.attacks?.map(({ type, weight, max_hit }) => [type, weight, max_hit])).toEqual([
        ['melee', 1, 17],
        ['magic', 0, 8],
    ]);
});

/** tip.it, October 2006: "Can poison you"; the OSRS wiki: a poison that starts at 1. */
it.each(['rs:scorpion:1477', 'rs:jungle_spider:1478'])('has the %s of Ape Atoll poison', key => {
    expect(configOf(key).combat?.poison_severity).toBe(5);
});

/** Shadows turn into their shades to fight (shades.plugin.ts). */
describe("the shadows of Mort'ton", () => {
    it.each([
        ['loar', 40, 38],
        ['phrin', 60, 56],
        ['riyl', 80, 76],
        ['asyn', 100, 90],
        ['fiyr', 120, 110],
    ])("%s: has its shade's hitpoints, picks fights, and none of its sequences", (kind, level, hitpoints) => {
        const { cache, killable, skills, combat, animations, drop_table } = configOf(`rs:${kind}_shadow`);
        expect([cache?.combat_level, killable, skills?.hitpoints, combat?.aggressive]).toEqual([level, true, hitpoints, true]);
        expect(animations).toBeUndefined();
        expect(drop_table).toBeUndefined();
        expect(configOf(`rs:${kind}_shade`).drop_table?.map(({ itemKey }) => itemKey)).toEqual([`rs:${kind}_remains`]);
    });
});

/** tip.it, October 2006. */
describe('the Mourners', () => {
    it.each(['rs:mourner', 'rs:mourner:2349', 'rs:mourner:2350', 'rs:mourner:2351'])('%s leaves bones for certain, not its outfit', key => {
        const certain = configOf(key).drop_table?.filter(({ frequency }) => frequency === 'always');
        expect(certain?.map(({ itemKey }) => itemKey)).toEqual(['rs:bones']);
    });

    it("has the hideout's leave the whole outfit", () => {
        const left = configOf('rs:mourner:2373').drop_table?.map(({ itemKey }) => itemKey);
        expect(left).toEqual(
            expect.arrayContaining(
                ['gas_mask', 'mourner_top', 'mourner_trousers:6067', 'mourner_gloves', 'mourner_boots', 'mourner_cloak'].map(
                    name => `rs:${name}`,
                ),
            ),
        );
    });
});

/** The OSRS wiki's "Witch (monster)", whose page has her as she was from February to December 2006, and Port Sarim's jail. */
describe('the witches and the jail', () => {
    it.each(['rs:witch', 'rs:witch:177', 'rs:witch:3292'])('%s casts Weaken and Fire Strike', key => {
        const { skills, combat } = configOf(key);
        expect(skills).toMatchObject({ hitpoints: 10, attack: 25, strength: 25, defence: 25, magic: 30 });
        expect(combat?.attacks?.map(({ spell }) => spell)).toEqual(['rs:weaken', 'rs:fire_strike']);
    });

    it('has the jailed mugger pick fights, and him and the Black Knight leave bones only', () => {
        expect(configOf('rs:mugger:2697').combat?.aggressive).toBe(true);
        for (const key of ['rs:mugger:2697', 'rs:black_knight:2698']) {
            expect(configOf(key).drop_table?.map(({ itemKey }) => itemKey)).toEqual(['rs:bones']);
        }
    });
});

describe('the blamish snails', () => {
    it.each(['myre', 'blood', 'ochre', 'bruise'])('leave their shells, round or pointed: %s', colour => {
        const shells = Object.keys(all)
            .filter(key => key.startsWith(`rs:${colour}_blamish_snail`))
            .map(key => all[key].drop_table?.find(({ itemKey }) => itemKey?.includes('_shell'))?.itemKey);
        expect(new Set(shells).size).toBe(2);
        expect(shells).not.toContain(undefined);
    });
});

describe('every imported monster', () => {
    it('keeps the bones Rag and Bone Man wishes for until that quest asks for them', () => {
        const wished =
            /^rs:(wolf_bone|bat_wing|giant_bat_wing|troll_bone|ogre_ribs|bear_ribs|rabbit_bone|dagannoth_ribs|zogre_bone|goblin_skull|ram_skull|monkey_paw)$/;
        const entries = Object.values(all).flatMap(({ variations = [], ...parent }) => [parent, ...variations]);
        const dropped = entries.flatMap(({ drop_table = [] }) => (drop_table ?? []).map(({ itemKey }) => itemKey ?? ''));
        expect(dropped.length).toBeGreaterThan(1000);
        expect(dropped.filter(item => wished.test(item))).toEqual([]);
    });
});

/** Though Jagex named 397 to 399 black_demon_: every ordinary black demon recorded has the other three (OSRS 90, 91, 788, 1102, 3285, 4053). */
it.each([
    ['rs:black_demon', { attack: 400, defend: 404, death: 403 }],
    ['rs:black_demon:677', { attack: 400, defend: 404, death: 403 }],
    ['rs:greater_demon', { attack: 397, defend: 399, death: 398 }],
])('%s sounds like its kind', (key, sounds) => {
    expect(configOf(key).combat?.sounds).toEqual(sounds);
});
