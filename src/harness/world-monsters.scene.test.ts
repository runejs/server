import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { hitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { QUEST_ID as PRIEST_IN_PERIL, Stage } from '@plugins/quests/priest-in-peril/stages';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * One of each family of the members' monsters that said "You can't attack this npc.", fought to the death through the client: it
 * strikes with its own blow, dies its own death and leaves what its kind always does. Their looks are Jagex's by name
 * (src/tools/npc-looks.ts), their levels and drops the OSRS wiki's.
 */
const AT = { x: 3222, y: 3218 };
const FAMILIES: [name: string, key: string, hitpoints: number, attack: number, death: number, leaves: string[]][] = [
    ['Bat 6', 'rs:bat', 8, 4915, 4918, ['rs:bones_bat']],
    ['Fire elemental 35', 'rs:fire_elemental', 30, 1029, 1031, ['rs:ashes']],
    ['Earth elemental 35', 'rs:earth_elemental', 35, 4868, 4870, []],
    ['Air elemental 34', 'rs:air_elemental', 30, 1040, 1041, []],
    ['Water elemental 34', 'rs:water_elemental', 30, 1044, 1048, ['rs:vial:water']],
    ['Rock 111', 'rs:rock', 140, 284, 287, ['rs:bones_big']],
    ['The Shaikahan 83', 'rs:the_shaikahan', 100, 1199, 1201, []],
    ['Rabbit 2', 'rs:rabbit', 5, 1245, 1246, ['rs:bones', 'rs:raw_rabbit']],
    ['Grizzly bear 42', 'rs:grizzly_bear:1195', 35, 4925, 4929, ['rs:bones', 'rs:bear_fur', 'rs:raw_bear_meat']],
    ['Grizzly bear cub 33', 'rs:grizzly_bear_cub', 35, 4926, 4930, ['rs:bones', 'rs:bear_fur', 'rs:raw_bear_meat']],
    ['Ghoul 42', 'rs:ghoul', 50, 422, 836, ['rs:bones']],
    ['Leech 52', 'rs:leech', 45, 1273, 1272, []],
    ['Dagannoth 74', 'rs:dagannoth', 70, 1343, 1342, ['rs:bones']],
    ['Dagannoth 92', 'rs:dagannoth:1341', 120, 1341, 1342, ['rs:bones']],
    ['Monkey Guard 167', 'rs:monkey_guard:1459', 130, 1402, 1404, ['rs:bones_monkey_gorilla']],
    ['Monkey Zombie 98', 'rs:monkey_zombie', 60, 1383, 1384, ['rs:bones_monkey_large_zombie']],
    ['Bird 11', 'rs:bird', 10, 344, 343, ['rs:bones']],
    ['Experiment 51', 'rs:experiment', 40, 1626, 1628, ['rs:bones']],
    ['Experiment 25', 'rs:experiment:1677', 100, 1616, 1618, ['rs:bones']],
    ['Experiment 25', 'rs:experiment:1678', 100, 1612, 1611, ['rs:bones']],
    ['Undead Cow 2', 'rs:undead_cow', 8, 59, 62, ['rs:cowhide', 'rs:bones']],
    ['Cave goblin 3', 'rs:cave_goblin', 10, 1785, 1787, ['rs:bones']],
    ['Giant frog 99', 'rs:giant_frog', 100, 1793, 1795, ['rs:bones_big']],
    ['Mummy 103', 'rs:mummy:1961', 90, 1926, 1929, ['rs:ashes']],
    ['Crocodile 63', 'rs:crocodile', 62, 2039, 2038, ['rs:bones']],
    ['Locust 18', 'rs:locust', 27, 2015, 2013, ['rs:locust_meat']],
    ['Giant crypt rat 76', 'rs:giant_crypt_rat', 70, 4933, 4935, ['rs:bones']],
    ['Zogre 44', 'rs:zogre', 71, 359, 361, ['rs:ogre_coffin_key', 'rs:bones_zogre']],
    ['Cave goblin guard 26', 'rs:cave_goblin_guard', 26, 2120, 1787, ['rs:bones']],
    ['Pheasant 3', 'rs:pheasant', 5, 2371, 2373, ['rs:raw_pheasant']],
    ['TzHaar-Hur 74', 'rs:tzhaar_hur:2600', 80, 2609, 2607, []],
    ['TzHaar-Xil 133', 'rs:tzhaar_xil:2607', 120, 2610, 2607, []],
    ['Shadow 73', 'rs:shadow', 15, 2738, 2739, []],
    ['Dagannoth fledgeling 70', 'rs:dagannoth_fledgeling', 100, 2776, 2778, ['rs:bones']],
    ['Giant Rock Crab 137', 'rs:giant_rock_crab:2885', 180, 2368, 1314, ['rs:bones']],
    ['Baby Tanglefoot 45', 'rs:baby_tanglefoot', 40, 3262, 3263, ['rs:leaves']],
    ['Crab 23', 'rs:crab:3421', 19, 3428, 3430, ['rs:crab_meat']],
    ['Mudskipper 30', 'rs:mudskipper', 20, 3433, 3435, ['rs:mudskipper_hide']],
    ['Big Snake 84', 'rs:big_snake', 120, 3538, 3540, ['rs:bones']],
    ['Fear reaper 55', 'rs:fear_reaper:3665', 57, 3812, 3813, []],
    ['Confusion beast 63', 'rs:confusion_beast:3666', 64, 3818, 3821, []],
    ['Hopeless creature 71', 'rs:hopeless_creature:3667', 71, 3823, 3827, []],
    ['Vulture 31', 'rs:vulture:3675', 10, 2019, 2021, ['rs:bones']],
    ['Tortoise 79', 'rs:tortoise:3819', 100, 3960, 3962, ['rs:bones_big']],
    ['Temple guardian 30', 'rs:temple_guardian', 45, 18, 20, ['rs:bones']],
    ['Vampire 61', 'rs:vampire:1223', 40, 1264, 836, ['rs:vampire_dust']],
    ['Blood Blamish Snail 20', 'rs:blood_blamish_snail', 13, 1277, 1279, ['rs:blamish_red_shell', 'rs:fat_snail']],
    ['Scorpion 38', 'rs:scorpion:1477', 15, 246, 248, []],
    ['Jungle spider 37', 'rs:jungle_spider:1478', 35, 143, 146, []],
    ['Snake 24', 'rs:snake:1479', 35, 275, 278, ['rs:bones']],
    ['Crypt spider 56', 'rs:crypt_spider', 60, 280, 282, ['rs:bones']],
    ['Wallasalki 98', 'rs:wallasalki', 120, 2365, 2367, ['rs:bones']],
    ['TzHaar-Mej 103', 'rs:tzhaar_mej', 100, 2613, 2608, []],
    ['TzHaar-Xil 133', 'rs:tzhaar_xil:2606', 120, 2611, 2607, []],
    ['Monk of Zamorak 30', 'rs:monk_of_zamorak:1046', 25, 422, 836, ['rs:bones']],
    ['Archer 42', 'rs:archer:1073', 50, 426, 836, ['rs:bones']],
    ['Elf warrior 90', 'rs:elf_warrior', 105, 426, 836, ['rs:bones']],
    ['Elf warrior 108', 'rs:elf_warrior:1184', 105, 428, 836, ['rs:bones']],
    ['Mourner 108', 'rs:mourner:2373', 105, 428, 836, ['rs:bones', 'rs:gas_mask', 'rs:mourner_top', 'rs:mourner_cloak']],
    ['Tyras guard 110', 'rs:tyras_guard:1204', 110, 440, 836, ['rs:bones']],
    ['Lanzig 48', 'rs:lanzig', 50, 422, 836, ['rs:bones']],
    ['Freygerd 48', 'rs:freygerd', 50, 422, 836, ['rs:bones']],
    ['Bardur 94', 'rs:bardur', 99, 390, 836, ['rs:bones']],
    ['Padulah 149', 'rs:padulah', 130, 1392, 1384, ['rs:bones_monkey_medium_ninja']],
    ['Monkey Archer 86', 'rs:monkey_archer', 50, 1394, 1384, ['rs:bones_monkey_small_ninja']],
    ['Bandit 56, by his shell', 'rs:unnamed_1879', 30, 390, 836, ['rs:bones']],
    ['Menaphite Thug 55, by his shell', 'rs:unnamed_1903', 60, 395, 836, ['rs:bones']],
    ['Plague Frog 11', 'rs:plague_frog', 10, 1019, 1022, []],
    ['Skeleton 77', 'rs:skeleton:2037', 51, 422, 836, ['rs:bones']],
    ['Skeleton Mage 83', 'rs:skeleton_mage:3851', 80, 711, 836, ['rs:ashes']],
    // It fell as a man does until 27 December 2026
    ['Spinolyp 76', 'rs:spinolyp', 100, 2868, 2866, ['rs:bones']],
    ['Dark beast 182', 'rs:dark_beast', 220, 2733, 2732, ['rs:bones_big']],
    ['Zombie Pirate 57', 'rs:zombie_pirate', 52, 422, 836, ['rs:bones']],
    ['Tarik 21', 'rs:tarik', 22, 412, 836, ['rs:bones']],
];

describe("the members' monsters", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;

    const until = async (ticks: number, animation: number, npc: Npc): Promise<boolean> => {
        for (let tick = 0; tick < ticks; tick++) {
            const seen = (await time.advance(1)).observations as Observation[];
            // The hardest hitters would end it first
            setHitpoints(self(), 99);
            if (seen.some(o => o.type === 'npc.animation' && o.index === npc.worldIndex && Number(o.animation) === animation)) return true;
        }
        return false;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 769 });
        // Fists and no strength: the monster has time to swing back. Slayer for the dark beast
        scene.placePlayer({ at: AT, skills: { attack: 99, hitpoints: 99, defence: 1, slayer: 99 } });
        scene.removeNpcsInView(AT);
        ({ player, time } = await scene.begin());
        // The Temple guardian fights only somebody the voices behind the temple's doors have sent
        self().setQuestProgress(PRIEST_IN_PERIL, Stage.agreedToKillDog);
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each(FAMILIES)(
        'fights %s',
        async (_, key, hitpoints, attack, death, leaves) => {
            self().teleport(new Position(AT.x, AT.y, 0));
            setHitpoints(self(), 99);
            const npc = await scene.world.spawnNpc(key, new Position(AT.x + 1, AT.y, 0), 'WEST', 0, null, { respawn: false });
            expect(hitpointsOf(npc)).toBe(hitpoints);
            await time.advance(1);
            const seen = (await player.look(5)).entities.find(({ type, index }) => type === 'npc' && index === npc.worldIndex)!;
            await player.click(seen.ref, 'Attack');
            expect(await until(30, attack, npc)).toBe(true);
            const drops = jest.spyOn(npc.instance, 'spawnWorldItem');
            // The last blow, sure to land: fists seldom get past the toughest
            setHitpoints(npc, 1);
            dealDamage(npc, { source: self(), damage: 1 });
            expect(await until(6, death, npc)).toBe(true);
            await time.advance(8);
            const left = drops.mock.calls.map(([item]) => (typeof item === 'number' ? item : item.itemId));
            drops.mockRestore();
            expect(left).toEqual(expect.arrayContaining(leaves.map(gameId)));
            expect(npc.exists).toBe(false);
        },
        120_000,
    );
});
