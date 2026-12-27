import { gameId } from '@engine/config/item-keys';
import { rollAlways } from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Weapon poison through the client: used on a stack of darts it poisons five and leaves an empty vial, used on a
 * dagger it poisons the dagger, each with the game's line; poisoned darts thrown at a black knight poison it.
 */
const PLAYER = { x: 3222, y: 3218 };
const INVENTORY_TAB = 3;
const WEAPON_POISON = 187;
const VIAL = 229;
const BRONZE_DART = 806;
const BRONZE_DART_P = 812;
const BRONZE_DAGGER = 1205;
const BRONZE_DAGGER_P = 1221;
const DRAGON_DAGGER = 1215;
const DRAGON_DAGGER_P_PLUS_PLUS = 5698;
const KARAMJAN_RUM = 431;
const SILK = 950;
const CLEANING_CLOTH = 3188;

const messages = (observations: Observation[]): string[] =>
    observations
        .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
        .map(observation => String(observation.message));

/**
 * Uses the item in one slot on the item in another, as a player does: Use, then the second item's Use row.
 */
const useOn = async (player: PlayerChannel, time: Lockstep, from: number, to: number): Promise<Observation[]> => {
    await player.openTab(INVENTORY_TAB);
    await time.advance(1);
    await player.click(`item:${from}`, 'Use');
    await time.advance(1);
    const row = (await player.menuFor(`item:${to}`)).menu.find(entry => entry.option.startsWith('Use'))!;
    await player.click(`item:${to}`, row.option);
    return (await time.advance(2)).observations;
};

describe('weapon poison', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 191 });
        scene.placePlayer({
            at: PLAYER,
            inventory: [{ itemId: BRONZE_DART, amount: 12 }, WEAPON_POISON, BRONZE_DAGGER, WEAPON_POISON],
        });
        ({ player, time } = await scene.begin());
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('poisons five darts of a stack and leaves an empty vial', async () => {
        const seen = await useOn(player, time, 1, 0);
        expect(messages(seen)).toContain('You poison some darts.');
        const inventory = scene.truth().player.inventory;
        expect(inventory.find(item => item.itemId === BRONZE_DART)?.amount).toBe(7);
        expect(inventory.find(item => item.itemId === BRONZE_DART_P)?.amount).toBe(5);
        expect(inventory.find(item => item.slot === 1)?.itemId).toBe(VIAL);
    });

    it('poisons a dagger in its place', async () => {
        const seen = await useOn(player, time, 3, 2);
        expect(messages(seen)).toContain('You poison the dagger.');
        const inventory = scene.truth().player.inventory;
        expect(inventory.find(item => item.slot === 2)?.itemId).toBe(BRONZE_DAGGER_P);
        expect(inventory.find(item => item.slot === 3)?.itemId).toBe(VIAL);
    });
});

describe('weapon poison on part of a stack, with no room for the poisoned ones', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 193 });
        scene.placePlayer({
            at: PLAYER,
            inventory: [{ itemId: BRONZE_DART, amount: 12 }, WEAPON_POISON, ...Array(26).fill(BRONZE_DAGGER)],
        });
        ({ player, time } = await scene.begin());
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('says so and keeps the darts and the poison', async () => {
        const seen = await useOn(player, time, 1, 0);
        expect(messages(seen)).toContain("You don't have enough inventory space.");
        const inventory = scene.truth().player.inventory;
        expect(inventory.find(item => item.slot === 0)).toMatchObject({ itemId: BRONZE_DART, amount: 12 });
        expect(inventory.find(item => item.slot === 1)?.itemId).toBe(WEAPON_POISON);
    });
});

describe('each weapon poison on each kind of weapon', () => {
    const PLAIN = 'rs:weapon_poison';
    const EXTRA = 'rs:weapon_poison_plus';
    const SUPER = 'rs:weapon_poison_plus_plus';
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 194 });
        scene.placePlayer({ at: PLAYER });
        ({ player, time } = await scene.begin());
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    // The plain kind on those whose poisoned form is not named after the clean one as the others' are: none of them took any until 27 December 2026
    it.each([
        [PLAIN, 'rs:black_dart', 'rs:black_dart_p', 'You poison some darts.'],
        [PLAIN, 'rs:black_spear', 'rs:black_spear_p', 'You poison a spear.'],
        [PLAIN, 'rs:white_dagger', 'rs:white_dagger_p', 'You poison the dagger.'],
        [PLAIN, 'rs:bone_dagger', 'rs:bone_dagger_p', 'You poison the dagger.'],
        [PLAIN, 'rs:blurite_bolt', 'rs:blurite_bolts_p', 'You poison some bolts.'],
        [PLAIN, 'rs:iron_bolt', 'rs:iron_bolts_p', 'You poison some bolts.'],
        [PLAIN, 'rs:steel_bolt', 'rs:steel_bolts_p', 'You poison some bolts.'],
        [PLAIN, 'rs:mithril_bolt', 'rs:mithril_bolts_p', 'You poison some bolts.'],
        [PLAIN, 'rs:adamant_bolt', 'rs:addy_bolts_p', 'You poison some bolts.'],
        [PLAIN, 'rs:runite_bolt', 'rs:runite_bolts_p', 'You poison some bolts.'],
        [PLAIN, 'rs:silver_bolt', 'rs:silver_bolts_p', 'You poison some bolts.'],
        [EXTRA, 'rs:bronze_dart', 'rs:bronze_dart_p_plus', 'You poison some darts.'],
        [EXTRA, 'rs:rune_arrow', 'rs:rune_arrow_p_plus', 'You poison some arrows.'],
        [SUPER, 'rs:rune_javelin', 'rs:rune_javelin_p_plus_plus', 'You poison the javelins.'],
        [SUPER, 'rs:dragon_dagger', 'rs:dragon_dagger:p++', 'You poison the dagger.'],
    ])('%s on %s', async (poison, weapon, poisoned, line) => {
        const { inventory } = scene.world.findPlayer(scene.username)!;
        const amount = /_(arrow|bolt|dart|javelin)$/.test(weapon) ? 5 : 1;
        inventory.clear();
        inventory.add({ itemId: gameId(weapon), amount });
        inventory.add({ itemId: gameId(poison), amount: 1 });
        await time.advance(1);
        expect(messages(await useOn(player, time, 1, 0))).toContain(line);
        expect(inventory.items.filter(Boolean)).toEqual([
            expect.objectContaining({ itemId: gameId(poisoned), amount }),
            expect.objectContaining({ itemId: VIAL, amount: 1 }),
        ]);
    });

    it.each([PLAIN, EXTRA, SUPER])('%s does nothing to one that is poisoned already', async poison => {
        const { inventory } = scene.world.findPlayer(scene.username)!;
        inventory.clear();
        inventory.add({ itemId: BRONZE_DAGGER_P, amount: 1 });
        inventory.add({ itemId: gameId(poison), amount: 1 });
        await time.advance(1);
        expect(messages(await useOn(player, time, 1, 0))).toContain('Nothing interesting happens.');
        expect(inventory.items.filter(Boolean).map(item => item!.itemId)).toEqual([BRONZE_DAGGER_P, gameId(poison)]);
    });
});

/** Jagex's manual (article 1946, 2 November 2006), and a film of January 2010 (xDL1yNg8by8) for the line and what is left. */
describe('a cleaning cloth', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const held = () => scene.truth().player.inventory.map(({ slot, itemId, amount }) => [slot, itemId, amount]);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 194 });
        scene.placePlayer({ at: PLAYER });
        ({ player, time } = await scene.begin());
    }, 180_000);
    afterAll(() => scene.destroy());

    /** Fills the pack, in order, and waits for the client to see it. */
    const carry = async (...items: [itemId: number, amount: number][]) => {
        const { inventory } = scene.world.findPlayer(scene.username)!;
        inventory.clear();
        items.forEach(([itemId, amount], slot) => inventory.set(slot, { itemId, amount }));
        await time.advance(1);
    };

    it('is made of silk and rum, one at a time, and the rum lasts', async () => {
        await carry([SILK, 1], [KARAMJAN_RUM, 1], [SILK, 1]);
        expect(messages(await useOn(player, time, 1, 2))).toEqual(['You pour some of the Karamjan rum over the silk.']);
        expect(held()).toEqual([
            [0, SILK, 1],
            [1, KARAMJAN_RUM, 1],
            [2, CLEANING_CLOTH, 1],
        ]);
        await useOn(player, time, 0, 1);
        expect(held()[0]).toEqual([0, CLEANING_CLOTH, 1]);
    });

    it('takes the poison off a dagger where it lies, of whatever strength, and stays', async () => {
        await carry([CLEANING_CLOTH, 1], [BRONZE_DAGGER_P, 1], [DRAGON_DAGGER_P_PLUS_PLUS, 1]);
        await useOn(player, time, 0, 1);
        await useOn(player, time, 2, 0);
        expect(held()).toEqual([
            [0, CLEANING_CLOTH, 1],
            [1, BRONZE_DAGGER, 1],
            [2, DRAGON_DAGGER, 1],
        ]);
    });

    it('cleans a whole stack, which joins those already clean', async () => {
        await carry([CLEANING_CLOTH, 1], [BRONZE_DART_P, 12]);
        await useOn(player, time, 0, 1);
        expect(held()).toEqual([
            [0, CLEANING_CLOTH, 1],
            [1, BRONZE_DART, 12],
        ]);
        await carry([CLEANING_CLOTH, 1], [BRONZE_DART_P, 12], [BRONZE_DART, 3]);
        await useOn(player, time, 0, 1);
        expect(held()).toEqual([
            [0, CLEANING_CLOTH, 1],
            [2, BRONZE_DART, 15],
        ]);
    });

    it('does nothing to a clean dagger', async () => {
        await carry([CLEANING_CLOTH, 1], [BRONZE_DAGGER, 1]);
        expect(messages(await useOn(player, time, 0, 1))).toEqual(['Nothing interesting happens.']);
        expect(held()).toEqual([
            [0, CLEANING_CLOTH, 1],
            [1, BRONZE_DAGGER, 1],
        ]);
    });
});

/**
 * Ranged poison takes one blow in eight, so the dice are fixed: every roll the same, low enough for the poison or not, and
 * either way the archer's attack roll beats the knight's defence.
 */
describe.each([
    ['poison it when the roll is under one in eight', 0.1, true],
    ['do not when it is over', 0.2, false],
])('poisoned darts thrown at a black knight', (outcome, roll, poisons) => {
    let scene: Scene;
    let knight: Npc;
    let struck: boolean;
    let poisoned: boolean;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 192 });
        scene.placePlayer({
            at: PLAYER,
            skills: { ranged: 99, hitpoints: 99, defence: 99 },
            equipment: { main_hand: { itemId: BRONZE_DART_P, amount: 100 } },
            settings: { autoRetaliateEnabled: false },
        });
        knight = await scene.spawnNpc('rs:black_knight', { x: PLAYER.x + 3, y: PLAYER.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        const target = (await player.look(4)).entities.find(entity => entity.type === 'npc' && entity.index === knight.worldIndex)!;
        rollAlways(roll);
        await player.click(target.ref, 'Attack');
        // The first dart that lands
        struck = (await time.until({ observation: 'npc.hit', where: { index: knight.worldIndex }, maxTicks: 20 })).matched;
        poisoned = combatStateOf(knight).poison > 0;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(outcome, () => {
        expect(struck).toBe(true);
        expect(poisoned).toBe(poisons);
    });
});
