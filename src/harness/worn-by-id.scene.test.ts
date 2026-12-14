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
