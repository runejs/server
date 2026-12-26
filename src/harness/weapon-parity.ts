import type { Npc } from '@engine/world/actor/npc';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The weapon parity matrix: one weapon of every category, wielded at login and fought with through the client
 * in its first style. Each must show its own combat tab, swing with its own animation at its own speed, make its
 * swing sound on the swing's tick, and land hits. The expectations are the 2006 game's, from 2004scape's objs
 * (speeds, animations, tabs) and the weapon styles' sound table.
 *
 * The rows are spread over three scene files (`weapon-parity-*.scene.test.ts`), each its own process: every row is
 * a world of its own, and a destroyed scene's world is not released, so one file of every row ran out of heap.
 */
const PLAYER = { x: 3222, y: 3218 };
const GOBLIN_TILE = { x: 3223, y: 3218 };
const SWINGS = 3;

export interface WeaponCase {
    weapon: number | null;
    ammunition?: { itemId: number; amount: number };
    tab: number;
    animation: number;
    speed: number;
    sound: number;
}

const BRONZE_ARROWS = { itemId: 882, amount: 50 };

export const weaponCases: Array<[string, WeaponCase]> = [
    ['fists', { weapon: null, tab: 92, animation: 422, speed: 4, sound: 2566 }],
    ['bronze dagger', { weapon: 1205, tab: 89, animation: 386, speed: 4, sound: 2549 }],
    ['dragon dagger', { weapon: 1215, tab: 89, animation: 376, speed: 4, sound: 2549 }],
    ['rune sword', { weapon: 1289, tab: 89, animation: 386, speed: 4, sound: 2549 }],
    ['rune scimitar', { weapon: 1333, tab: 81, animation: 390, speed: 4, sound: 2500 }],
    ['rune longsword', { weapon: 1303, tab: 81, animation: 390, speed: 5, sound: 2500 }],
    ['Excalibur', { weapon: 35, tab: 81, animation: 390, speed: 5, sound: 2500 }],
    ['dragon scimitar', { weapon: 4587, tab: 81, animation: 390, speed: 4, sound: 2500 }],
    ['rune mace', { weapon: 1432, tab: 88, animation: 401, speed: 5, sound: 2508 }],
    ['dragon mace', { weapon: 1434, tab: 88, animation: 401, speed: 5, sound: 2508 }],
    ['rune battleaxe', { weapon: 1373, tab: 75, animation: 395, speed: 6, sound: 2498 }],
    ['dragon battleaxe', { weapon: 1377, tab: 75, animation: 395, speed: 6, sound: 2498 }],
    ['rune hatchet', { weapon: 1359, tab: 75, animation: 395, speed: 5, sound: 2498 }],
    ['rune warhammer', { weapon: 1347, tab: 76, animation: 401, speed: 6, sound: 2567 }],
    ['granite maul', { weapon: 4153, tab: 76, animation: 1665, speed: 7, sound: 2567 }],
    ['rune 2h sword', { weapon: 1319, tab: 82, animation: 407, speed: 7, sound: 2503 }],
    ['dragon 2h sword', { weapon: 7158, tab: 82, animation: 407, speed: 7, sound: 2503 }],
    ['rune halberd', { weapon: 3202, tab: 84, animation: 428, speed: 7, sound: 2562 }],
    ['rune pickaxe', { weapon: 1275, tab: 83, animation: 401, speed: 5, sound: 2498 }],
    // Recorded (OSRS 90, 26 stabs); 2080 is the Barrows spear's
    ['leaf-bladed spear', { weapon: 4158, tab: 87, animation: 428, speed: 5, sound: 2562 }],
    // Spears: five ticks from 9 May 2005 to 21 April 2021 (the OSRS wiki)
    ['rune spear', { weapon: 1247, tab: 87, animation: 428, speed: 5, sound: 2562 }],
    ['dragon spear', { weapon: 1249, tab: 87, animation: 381, speed: 5, sound: 2562 }],
    ['rune claws', { weapon: 3101, tab: 78, animation: 393, speed: 4, sound: 2548 }],
    ['abyssal whip', { weapon: 4151, tab: 93, animation: 1658, speed: 4, sound: 2720 }],
    ['fire battlestaff', { weapon: 1393, tab: 90, animation: 419, speed: 5, sound: 2555 }],
    ['shortbow', { weapon: 841, ammunition: BRONZE_ARROWS, tab: 77, animation: 426, speed: 4, sound: 2693 }],
    ['longbow', { weapon: 839, ammunition: BRONZE_ARROWS, tab: 77, animation: 426, speed: 6, sound: 2700 }],
    // Eight ticks in Jagex's manual of 2 November 2006 (article 2010), as in OSRS
    ['ogre bow, ogre arrows', { weapon: 2883, ammunition: { itemId: 2866, amount: 50 }, tab: 77, animation: 426, speed: 8, sound: 2693 }],
    ['Seercull, bronze arrows', { weapon: 6724, ammunition: BRONZE_ARROWS, tab: 77, animation: 426, speed: 5, sound: 2693 }],
    ['crossbow', { weapon: 837, ammunition: { itemId: 877, amount: 50 }, tab: 79, animation: 427, speed: 6, sound: 2695 }],
    [
        'rune crossbow, runite bolts',
        { weapon: 9185, ammunition: { itemId: 9144, amount: 50 }, tab: 79, animation: 4230, speed: 6, sound: 2695 },
    ],
    ['mystic fire staff', { weapon: 1401, tab: 90, animation: 419, speed: 5, sound: 2555 }],
    ['rune knives', { weapon: 868, tab: 91, animation: 929, speed: 3, sound: 2707 }],
    ['rune thrownaxes', { weapon: 805, tab: 91, animation: 929, speed: 5, sound: 2706 }],
    ['bronze darts', { weapon: 806, tab: 91, animation: 929, speed: 3, sound: 2696 }],
    ['bronze javelins', { weapon: 825, tab: 91, animation: 929, speed: 6, sound: 2699 }],
];

const COMBAT_TAB = 0;

export const describeWeaponParity = (cases: Array<[string, WeaponCase]>): void => {
    describe.each(cases)('%s', (_name, expected) => {
        let scene: Scene;
        let player: PlayerChannel;
        let time: Lockstep;
        let goblin: Npc;
        let tab: number | null;
        const seen: Observation[] = [];
        const swings: number[] = [];

        beforeAll(async () => {
            scene = await Scene.create({ seed: 81 });
            const equipment: Parameters<Scene['placePlayer']>[0]['equipment'] = {};
            if (expected.weapon !== null) {
                // Thrown weapons are their own ammunition, so they come as a stack
                equipment.main_hand = expected.ammunition ? expected.weapon : { itemId: expected.weapon, amount: 50 };
            }
            if (expected.ammunition) {
                equipment.quiver = expected.ammunition;
            }
            scene.placePlayer({
                at: PLAYER,
                skills: { attack: 99, strength: 99, defence: 99, ranged: 99, magic: 99, hitpoints: 99 },
                equipment,
            });
            goblin = await scene.spawnNpc('rs:goblin', GOBLIN_TILE);
            ({ player, time } = await scene.begin());
            // Enough to outlast every swing the case watches
            setHitpoints(goblin, 500);
            tab = (await player.interfaces()).interfaces.tabs[COMBAT_TAB] ?? null;

            const target = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Goblin')!;
            await player.click(target.ref, 'Attack');
            for (let i = 0; i < SWINGS; i++) {
                const until = await time.until({ observation: 'self.animation', where: { id: expected.animation }, maxTicks: 15 });
                seen.push(...until.observations);
                const swing = until.observations.find(
                    observation => observation.type === 'self.animation' && observation.id === expected.animation,
                );
                if (!swing) {
                    break;
                }
                swings.push(Number(swing.tick));
            }
            seen.push(...(await time.advance(4)).observations);
        }, 180_000);

        afterAll(async () => {
            await scene.destroy();
        });

        it('swings with an animation the client knows', async () => {
            expect((await player.animation(expected.animation)).exists).toBe(true);
        });

        it('shows its own combat tab', () => {
            expect(tab).toBe(expected.tab);
        });

        it(`swings every ${expected.speed} ticks`, () => {
            expect(swings).toHaveLength(SWINGS);
            expect(swings.slice(1).map((tick, i) => tick - swings[i])).toEqual(Array(SWINGS - 1).fill(expected.speed));
        });

        it('makes its swing sound as it swings', () => {
            const sound = seen.find(observation => observation.type === 'message.PlaySound' && observation.soundId === expected.sound);
            expect(sound).toBeDefined();
            expect(swings).toContain(Number(sound!.tick));
        });

        it('lands hits on the goblin', () => {
            expect(seen.some(observation => observation.type === 'npc.hit' && observation.index === goblin.worldIndex)).toBe(true);
        });
    });
};

/**
 * Staves are one-handed in 2006 (2004scape's staff objs have no second wear position), so a mage keeps a shield.
 */
export const describeStaffAndShield = (): void => {
    describe('a fire battlestaff and a shield', () => {
        const FIRE_BATTLESTAFF = 1393;
        const RUNE_KITESHIELD = 1201;
        let scene: Scene;
        let player: PlayerChannel;

        beforeAll(async () => {
            scene = await Scene.create({ seed: 82 });
            scene.placePlayer({
                at: PLAYER,
                skills: { attack: 40, defence: 40, magic: 40 },
                equipment: { main_hand: FIRE_BATTLESTAFF },
                inventory: [RUNE_KITESHIELD],
            });
            let time: Lockstep;
            ({ player, time } = await scene.begin());
            await player.click('item:0', 'Wear');
            await time.advance(2);
        }, 180_000);

        afterAll(async () => {
            await scene.destroy();
        });

        it("stand ready with the staff's stance, an animation the client knows", async () => {
            // human_staffready for staves and spears, human_ds_ready for the dragon longsword
            for (const id of [813, 809]) {
                expect((await player.animation(id)).exists).toBe(true);
            }
        });

        it('are worn together', () => {
            const { equipment } = scene.truth().player;
            expect(equipment.main_hand).toBe(FIRE_BATTLESTAFF);
            expect(equipment.off_hand).toBe(RUNE_KITESHIELD);
        });
    });
};
