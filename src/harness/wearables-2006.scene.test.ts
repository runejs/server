import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Item } from '@engine/world/items/item';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/** The items of 2006 that offered Wield and could not be: gem and poisoned bolts, and the Pharaoh's sceptre. */
describe('wielding', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const worn = (slot: 'quiver' | 'main_hand' | 'off_hand') => self().getEquippedItem(slot)?.itemId;
    const wield = async (key: string): Promise<void> => {
        const item = findItem(key)!;
        const option = item.inventoryOptions.find(each => /^(wear|wield)$/i.test(each ?? ''))!;
        await player.click(`item:${self().inventory.findIndex(item.gameId)}`, option);
        await time.advance(2);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 112 });
        const inventory: Item[] = [
            'dragon_bolts',
            'dragon_bolts_e',
            'addy_bolts_p',
            'addy_bolts_p_plus',
            'addy_bolts_p_plus_plus',
            'iron_kiteshield',
            'pharoah_s_sceptre',
            'pharoah_s_sceptre:9050',
        ].map(name => ({ itemId: gameId(`rs:${name}`), amount: name.includes('bolts') ? 20 : 1 }));
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { attack: 30, magic: 30, ranged: 61, defence: 10 }, inventory });
        ({ player, time } = await scene.begin());
        await time.advance(3);
        await player.openTab(3);
        await time.advance(1);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([
        ['rs:dragon_bolts', 117],
        ['rs:dragon_bolts_e', 117],
        ['rs:addy_bolts_p', 100],
        ['rs:addy_bolts_p_plus', 100],
        ['rs:addy_bolts_p_plus_plus', 100],
    ])('%s goes in the quiver, all of them', async (key, strength) => {
        await wield(key);
        expect(self().getEquippedItem('quiver')).toMatchObject({ itemId: gameId(key), amount: 20 });
        expect(findItem(key)!.equipmentData.skillBonuses?.ranged_strength).toBe(strength);
    });

    it("the Pharaoh's sceptre takes both hands, charged or not", async () => {
        await wield('rs:iron_kiteshield');
        const crush = () => self().bonuses.offensive.crush ?? 0;
        const without = crush();
        await wield('rs:pharoah_s_sceptre');
        expect(worn('main_hand')).toBe(gameId('rs:pharoah_s_sceptre'));
        expect(worn('off_hand')).toBeUndefined();
        expect(crush() - without).toBe(25);
        await wield('rs:pharoah_s_sceptre:9050');
        expect(worn('main_hand')).toBe(gameId('rs:pharoah_s_sceptre:9050'));
    });
});
