import { rollAlways } from '@engine/util/rng';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

const INVENTORY_TAB = 3;
const LEATHER_BOOTS = 1061;
const STEEL_BATTLEAXE = 1365;

/**
 * Items another config entry once claimed by id: the Agility skill guide's icons named game ids 1061 and 1365, so
 * the server took leather boots and the steel battleaxe for icons with no equipment data and would not let them
 * be worn. The guide now names the items themselves.
 */
describe('items the skill guide once claimed by id', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const self = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 29 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { attack: 10 }, inventory: [LEATHER_BOOTS, STEEL_BATTLEAXE] });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
        await player.openTab(INVENTORY_TAB);
        await time.advance(2);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('wears leather boots', async () => {
        await player.click('item:0', 'Wear');
        await time.advance(3);
        expect(self().getEquippedItem('feet')?.itemId).toBe(LEATHER_BOOTS);
    });

    it('wields the steel battleaxe', async () => {
        await player.click('item:1', 'Wield');
        await time.advance(3);
        expect(self().getEquippedItem('main_hand')?.itemId).toBe(STEEL_BATTLEAXE);
    });
});

/**
 * Items configured for a skill without equipment data, so the server would not let them be worn either: the machete
 * Obli sells, the opal bolts the fletching guide lists, and the unlit bug lantern of the firemaking guide.
 */
describe('items once configured without equipment data', () => {
    const MACHETE = 975;
    const OPAL_BOLTS = 879;
    const UNLIT_BUG_LANTERN = 7051;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const self = () => scene.world.findPlayer(scene.username)!;

    /** Wears the item in the slot with whichever of Wear and Wield its menu offers. */
    const putOn = async (slot: number): Promise<void> => {
        const option = (await player.menuFor(`item:${slot}`)).menu.find(row => /^(Wear|Wield)$/.test(row.option))!.option;
        await player.click(`item:${slot}`, option);
        await time.advance(3);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 30 });
        scene.placePlayer({
            at: { x: 3222, y: 3218 },
            skills: { slayer: 33 },
            inventory: [MACHETE, { itemId: OPAL_BOLTS, amount: 20 }, UNLIT_BUG_LANTERN],
        });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
        await player.openTab(INVENTORY_TAB);
        await time.advance(2);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('wields the machete', async () => {
        await putOn(0);
        expect(self().getEquippedItem('main_hand')?.itemId).toBe(MACHETE);
    });

    it('puts the opal bolts in the quiver', async () => {
        await putOn(1);
        expect(self().getEquippedItem('quiver')).toMatchObject({ itemId: OPAL_BOLTS, amount: 20 });
    });

    it('carries the unlit bug lantern in the off hand', async () => {
        await putOn(2);
        expect(self().getEquippedItem('off_hand')?.itemId).toBe(UNLIT_BUG_LANTERN);
    });
});

/**
 * A stack of opal bolts, one of the items above, fired from a crossbow: the bolts the player is given take a single
 * slot, go to the quiver whole, are spent one a shot, and the ones that land under the goblin come back up as a
 * stack. One bolt in five breaks, so the dice are fixed: every roll half-way, at which each bolt hits and none breaks.
 */
describe('a stack of opal bolts fired from a crossbow', () => {
    const OPAL_BOLTS = 879;
    const BRONZE_CROSSBOW = 9174;
    const GIVEN = 20;
    const GOBLIN_TILE = { x: 3225, y: 3218 };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let slotsBefore: number;
    let quivered: number | undefined;
    let left: number | undefined;
    let struck: boolean;

    const self = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 31 });
        scene.placePlayer({
            at: { x: 3222, y: 3218 },
            skills: { ranged: 40, hitpoints: 40, defence: 40 },
            equipment: { main_hand: BRONZE_CROSSBOW },
            inventory: [{ itemId: OPAL_BOLTS, amount: GIVEN }],
            settings: { autoRetaliateEnabled: false },
        });
        const goblin = await scene.spawnNpc('rs:goblin', GOBLIN_TILE, 'WEST', { respawn: false });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
        await player.openTab(INVENTORY_TAB);
        await time.advance(2);
        slotsBefore = self().inventory.items.filter(item => item).length;
        await player.click('item:0', 'Wield');
        await time.advance(2);
        quivered = self().getEquippedItem('quiver')?.amount;
        const target = (await player.look(5)).entities.find(entity => entity.type === 'npc' && entity.index === goblin.worldIndex)!;
        rollAlways(0.5);
        await player.click(target.ref, 'Attack');
        const { observations } = await time.advance(16);
        struck = observations.some(observation => observation.type === 'npc.hit' && observation.index === goblin.worldIndex);
        left = self().getEquippedItem('quiver')?.amount;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('takes one slot when given, and goes to the quiver whole', () => {
        expect(slotsBefore).toBe(1);
        expect(quivered).toBe(GIVEN);
    });

    it('is spent a bolt a shot at the goblin', () => {
        expect(struck).toBe(true);
        expect(left).toBeLessThan(GIVEN);
        expect(left).toBeGreaterThan(0);
    });

    it('comes back up from the ground as one stack', async () => {
        const dropped = (await player.look(6)).groundItems.filter(item => item.id === OPAL_BOLTS);
        expect(dropped.reduce((sum, pile) => sum + pile.amount, 0)).toBe(GIVEN - left!);
        for (const pile of dropped) {
            await player.click(pile.ref, 'Take');
            await time.advance(6);
        }
        const carried = self().inventory.items.filter(item => item?.itemId === OPAL_BOLTS);
        expect(carried).toHaveLength(1);
        expect(carried[0]!.amount).toBe(dropped.reduce((sum, pile) => sum + pile.amount, 0));
    });
});
