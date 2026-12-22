import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import type { NpcServerConfig } from '@engine/config/npc-config';
import { combatLevelOf } from '@engine/world/actor/skills';

/**
 * The members' monsters the world's spawns brought that could not be fought ("You can't attack that."): each has a whole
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
    ['rs:ice_troll:1564', 120, 100],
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
    ['rs:ice_troll:1940', 120, 100],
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
    ['rs:snake:1479', 24, 36],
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
];
/** No block on their skeleton. */
const NO_BLOCK = /^rs:monkey_zombie/;
/** No sound of theirs has a name. */
const SILENT = /^rs:(experiment:\d+|the_shaikahan|temple_guardian|fear_reaper:\d+|confusion_beast:\d+)$/;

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
        // The wiki's own: 100 hitpoints and defence 30 at level 25; 45 and 20s, Lost City 377's too, at level 30
        expect(others.map(([key]) => key)).toEqual(['rs:experiment:1677', 'rs:experiment:1678', 'rs:temple_guardian']);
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
