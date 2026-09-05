import { findItem } from '@engine/config/config-handler';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Item loss on death: a player killed with a pack and a weapon comes back with the three priciest units, and
 * the rest lies where they fell with a set of bones, for anyone to take.
 */
describe('dying with a full pack', () => {
    const SEED = 35;
    const DEATH_TILE = { x: 3225, y: 3221 };
    const BRONZE_DAGGER = 1205;
    const IRON_DAGGER = 1203;
    const STEEL_DAGGER = 1207;
    const COINS = 995;
    const BRONZE_ARROW = 882;
    const BONES = 526;
    const DEATH = 836;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({
            at: DEATH_TILE,
            rights: 'admin',
            inventory: [BRONZE_DAGGER, IRON_DAGGER, { itemId: COINS, amount: 50 }, { itemId: BRONZE_ARROW, amount: 30 }],
            equipment: { main_hand: STEEL_DAGGER },
        });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
        await time.advance(1);
        await player.say('::kill');
        await time.until({ observation: 'self.animation', where: { id: DEATH }, maxTicks: 10 });
        await time.advance(8);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const value = (itemId: number): number => findItem(itemId)?.value ?? 0;

    it('keeps the three priciest units, in the pack', () => {
        const truth = scene.truth().player;
        const kept = truth.inventory.map(item => item.itemId).sort((a, b) => value(b) - value(a));
        const all = [STEEL_DAGGER, IRON_DAGGER, BRONZE_DAGGER, COINS, BRONZE_ARROW].sort((a, b) => value(b) - value(a));
        expect(kept).toHaveLength(3);
        expect(kept).toEqual(all.slice(0, 3));
        expect(scene.world.findPlayer(scene.username)?.getEquippedItem('main_hand')).toBeNull();
    });

    it('leaves the rest and a set of bones where it died', async () => {
        const dropped = (await player.look(8)).groundItems.filter(item => item.at.x === DEATH_TILE.x && item.at.y === DEATH_TILE.y);
        const ids = dropped.map(item => item.id);
        expect(ids).toContain(BONES);
        const all = [STEEL_DAGGER, IRON_DAGGER, BRONZE_DAGGER, COINS, BRONZE_ARROW].sort((a, b) => value(b) - value(a));
        for (const lost of all.slice(3)) {
            expect(ids).toContain(lost);
        }
        for (const kept of all.slice(0, 3)) {
            expect(ids).not.toContain(kept);
        }
    });
});
