import { findItem } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import { npcDetailsOf } from '@plugins/combat/core/npc-details';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The Abyss's creatures drop essence pouches, the next size the killer has none of (RuneScape wiki, 2007), one kill in
 * 42 (Mod John C, 20 July 2014). A worn or banked pouch counts as had, and a player with all four gets none.
 */
const id = (key: string): number => findItem(key)!.gameId;
const AT = { x: 3222, y: 3218 };

describe("the Abyss's creatures' pouches", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let leech: Npc;
    let walker: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;
    const pouches = () => ['rs:small_pouch', 'rs:medium_pouch', 'rs:large_pouch', 'rs:giant_pouch'].map(id);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 73 });
        scene.placePlayer({ at: AT });
        leech = (await scene.spawnNpc('rs:abyssal_leech', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false })) as Npc;
        walker = (await scene.spawnNpc('rs:abyssal_walker', { x: AT.x + 9, y: AT.y }, 'WEST', { respawn: false })) as Npc;
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const onTheGround = async () => {
        await time.advance(2);
        return (await player.look(3)).groundItems.filter(item => pouches().includes(item.id));
    };
    /** What the world does as the creature has died, as many times as asked or until a pouch falls. */
    const kill = async (times: number, untilOneFalls: boolean): Promise<number> => {
        const fallen: number[] = [];
        const { instance } = self();
        const spawn = instance.spawnWorldItem.bind(instance);
        instance.spawnWorldItem = (item, ...rest) => {
            const itemId = typeof item === 'number' ? item : item.itemId;
            if (pouches().includes(itemId)) {
                fallen.push(itemId);
            }
            // While counting, nothing is put down: thousands of drops would bury the tile
            return untilOneFalls ? spawn(item, ...rest) : (undefined as never);
        };
        try {
            for (let kills = 0; kills < times && !(untilOneFalls && fallen.length); kills++) {
                await leech.actionPipeline.call('npc_death', { npc: leech, killer: self(), damageLog: new Map() });
            }
        } finally {
            instance.spawnWorldItem = spawn;
        }
        return fallen.length;
    };

    it('drop the small one first, which the player can pick up', async () => {
        await kill(2000, true);
        const [pouch, ...others] = await onTheGround();
        expect(others).toEqual([]);
        expect(pouch.id).toBe(id('rs:small_pouch'));
        await player.click(pouch.ref, 'Take');
        await time.advance(4);
        expect(self().inventory.has('rs:small_pouch')).toBe(true);
    });

    it('drop the medium one next, empty and unworn, and count a worn one and a banked one as had', async () => {
        self().savedMetadata.essencePouches = { medium: { count: 3, essence: 'pure', wear: 500 } };
        await kill(2000, true);
        const [medium] = await onTheGround();
        expect(medium.id).toBe(id('rs:medium_pouch'));
        expect(self().savedMetadata.essencePouches.medium).toEqual({ count: 0, essence: null, wear: 0 });
        await player.click(medium.ref, 'Take');
        await time.advance(4);

        self().bank.add({ itemId: id('rs:large_pouch:5513'), amount: 1 });
        await kill(2000, true);
        const [giant] = await onTheGround();
        expect(giant.id).toBe(id('rs:giant_pouch'));
    });

    it('leave the walker its other drops', async () => {
        const drops = (npcDetailsOf(walker)?.dropTable ?? []).map(drop => drop.itemKey);
        expect(drops).toEqual(expect.arrayContaining(['rs:ashes', 'rs:pure_essence', 'rs:elemental_talisman', 'rs:binding_necklace']));
        expect(drops.filter(key => key?.includes('pouch'))).toEqual([]);
    });

    it('come about once in 42 kills, and never to a player who has all four', async () => {
        const inOrder = await kill(15_000, false);
        // 357 expected of 15,000: within four standard deviations
        expect(inOrder).toBeGreaterThan(282);
        expect(inOrder).toBeLessThan(432);
        self().bank.add({ itemId: id('rs:giant_pouch'), amount: 1 });
        expect(await kill(3000, false)).toBe(0);
    });
});
