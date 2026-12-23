import { findItem } from '@engine/config/config-handler';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Essence pouches: Fill, Empty and Check (their options in the 435 cache). A small pouch holds 3, a giant one 12 from
 * Runecraft 75 (OSRS wiki: Essence pouch); a pouch holds one kind of essence at a time; a medium, large or giant
 * pouch wears as it is filled and, past OSRS's thresholds, holds less and takes on its degraded look, then crumbles.
 * The lines are the ones OSRS recordings have, but for those the plugin marks.
 */
const id = (key: string): number => findItem(key)!.gameId;
const said = (observations: Observation[]) =>
    observations.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));

describe('essence pouches', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const count = (key: string) => self().inventory.items.filter(item => item?.itemId === id(key)).length;
    const slotOf = (key: string) => self().inventory.items.findIndex(item => item?.itemId === id(key));

    beforeAll(async () => {
        scene = await Scene.create({ seed: 53 });
        scene.placePlayer({
            at: { x: 3222, y: 3218 },
            skills: { runecrafting: 74 },
            inventory: [id('rs:small_pouch'), id('rs:giant_pouch'), ...Array(5).fill(id('rs:pure_essence')), ...Array(2).fill(id('rs:rune_essence'))],
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const op = async (pouch: string, option: string): Promise<string[]> => {
        await player.click(`item:${slotOf(pouch)}`, option);
        return said([...(await time.advance(1)).observations, ...(await time.advance(1)).observations]);
    };

    it('fills a small pouch with three pure essence, says it is full, and checks them', async () => {
        expect(await op('rs:small_pouch', 'Check')).toContain('There is no essence in this pouch.');
        expect(await op('rs:small_pouch', 'Fill')).toContain('Your pouch is full.');
        expect(count('rs:pure_essence')).toBe(2);
        expect(await op('rs:small_pouch', 'Check')).toContain('There are three pure essences in this pouch.');
        expect(await op('rs:small_pouch', 'Fill')).toContain('You cannot add any more essence to the pouch.');
    });

    it('needs Runecraft 75 to fill a giant pouch', async () => {
        // Nothing is said: what 2006 said is not known
        expect(await op('rs:giant_pouch', 'Fill')).toEqual([]);
        expect(count('rs:pure_essence')).toBe(2);
    });

    it('empties the small pouch back into the inventory', async () => {
        expect(await op('rs:small_pouch', 'Empty')).toContain('Your pouch has no essence left in it.');
        expect(count('rs:pure_essence')).toBe(5);
        expect(await op('rs:small_pouch', 'Empty')).toContain('There is no essence in this pouch.');
    });

    it('keeps one kind of essence in a pouch', async () => {
        self().inventory.items.forEach((item, slot) => item?.itemId === id('rs:pure_essence') && self().inventory.remove(slot));
        await op('rs:small_pouch', 'Fill');
        expect(await op('rs:small_pouch', 'Check')).toContain('There are two normal essences in this pouch.');
        self().inventory.add({ itemId: id('rs:pure_essence'), amount: 1 });
        await time.advance(1);
        expect(await op('rs:small_pouch', 'Fill')).toContain('The pouch contains normal essence, so you can fill it only with more normal essence.');
    });

    it('wears a giant pouch as it is filled: it holds less and looks degraded, then crumbles', async () => {
        self().skills.setLevel('runecrafting', 75);
        self().savedMetadata.essencePouches.giant = { count: 0, essence: null, wear: 199 };
        self().inventory.clear();
        self().inventory.add({ itemId: id('rs:giant_pouch'), amount: 1 });
        for (let i = 0; i < 12; i++) {
            self().inventory.add({ itemId: id('rs:pure_essence'), amount: 1 });
        }
        await time.advance(1);
        // Past 200 a giant pouch holds 9, and is shown worn; unless every roll was 0, which the seed does not give
        const lines = await op('rs:giant_pouch', 'Fill');
        expect(lines).toContain('Your pouch has decayed through use.');
        expect(count('rs:giant_pouch:5515')).toBe(1);
        expect(count('rs:giant_pouch')).toBe(0);
        expect(self().savedMetadata.essencePouches.giant.count).toBeLessThanOrEqual(9);

        self().savedMetadata.essencePouches.giant = { count: 0, essence: null, wear: 1199 };
        for (let i = 0; i < 12; i++) {
            self().inventory.add({ itemId: id('rs:pure_essence'), amount: 1 });
        }
        await time.advance(1);
        expect(await op('rs:giant_pouch:5515', 'Fill')).toContain('Your pouch has decayed beyond any further use.');
        expect(count('rs:giant_pouch:5515')).toBe(0);
    });
});
