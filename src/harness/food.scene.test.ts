import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Foods a player could not eat: cooked meat (its heal sat on a second key the server never resolved), herring (its
 * heal sat on the raw fish), monkfish (not configured) and a banana (not configured). Eaten through the client by a
 * hurt player, each heals by its own amount and is gone from the pack.
 */
const INVENTORY_TAB = 3;
const EAT_TICKS = 3;
const FOODS = [
    { name: 'cooked meat', id: 2142, heals: 3 },
    { name: 'a herring', id: 347, heals: 5 },
    { name: 'a monkfish', id: 7946, heals: 16 },
    { name: 'a banana', id: 1963, heals: 2 },
];

describe('foods once uneatable', () => {
    const HURT_TO = 10;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const self = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 41 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { hitpoints: 60 }, inventory: FOODS.map(food => food.id) });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
        self().skills.setLevel('hitpoints', HURT_TO);
        await player.openTab(INVENTORY_TAB);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each(FOODS.map((food, slot) => ({ ...food, slot })))('eats $name, healing $heals', async ({ id, heals, slot }) => {
        const before = self().skills.hitpoints.level;
        await player.click(`item:${slot}`, 'Eat');
        await time.advance(EAT_TICKS);
        expect(self().skills.hitpoints.level).toBe(before + heals);
        expect(self().inventory.items[slot]?.itemId).not.toBe(id);
    });
});
