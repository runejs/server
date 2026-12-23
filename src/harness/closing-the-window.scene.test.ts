import { once } from 'events';
import { findItem } from '@engine/config/config-handler';
import { dealDamage } from '@plugins/combat/core/hits';
import { activatePrayer, prayerByKey } from '@plugins/combat/prayer/prayers';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Closing the client in a fight is no way out: the player stays in the world for as long as the logout button would refuse them, and
 * whoever is dying until they have died. Lost City 377's engine, World.ts, processLogouts.
 */
describe('a player whose client is closed', () => {
    const AT = { x: 3222, y: 3218 };
    const IN_THE_FIGHT = 16;
    const THINGS = ['rs:rune_platebody', 'rs:rune_platelegs', 'rs:rune_full_helm', 'rs:rune_kiteshield', 'rs:bucket', 'rs:pot'];
    const id = (key: string): number => findItem(key)!.gameId;

    let scene: Scene;
    let time: Lockstep;
    const me = () => scene.world.findPlayer(scene.username);
    /** The world's clock alone: the client is gone. */
    const ticks = async (count: number) => {
        const driver = (scene as unknown as { harness: { tickDriver: { advance(n: number): Promise<void> } } }).harness.tickDriver;
        for (let tick = 0; tick < count; tick++) {
            await driver.advance(1);
        }
    };
    const close = async () => {
        const { socket } = me()!;
        socket.destroy();
        await once(socket, 'close');
    };
    const begin = async (seed: number, prayer = 1) => {
        scene = await Scene.create({ seed });
        scene.placePlayer({
            at: AT,
            skills: { hitpoints: 20, prayer },
            inventory: THINGS.map(key => ({ itemId: id(key), amount: 1 })),
            settings: { autoRetaliateEnabled: false },
        });
        scene.removeNpcsInView(AT);
        ({ time } = await scene.begin());
        return me()!;
    };
    afterEach(async () => {
        await scene?.destroy();
    });

    it('is gone at once when nobody has hit them', async () => {
        await begin(601);
        await close();
        expect(me()).toBeNull();
    }, 120_000);

    it('stays while the fight lasts, and ten seconds after its last blow', async () => {
        const player = await begin(602);
        const { world } = scene;
        const goblin = await world.spawnNpc('rs:goblin', player.position.copy(), 'SOUTH', 0);
        dealDamage(player, { damage: 1, source: goblin });
        await ticks(1);
        goblin.despawn();
        await close();
        expect(player.linkDead).toBe(true);
        await ticks(IN_THE_FIGHT - 4);
        expect(me()).toBe(player);
        await ticks(6);
        expect(me()).toBeNull();
    }, 120_000);

    it.each([
        ['three', false, 3],
        ['four with Protect Item', true, 4],
    ])(
        'dies all the same, and keeps %s of their things',
        async (_name, praying, kept) => {
            const player = await begin(603, 43);
            if (praying) {
                activatePrayer(player, prayerByKey('protect_item')!);
            }
            const from = player.position.copy();
            dealDamage(player, { damage: 20 });
            await ticks(1);
            expect(player.metadata.combat?.dying).toBe(true);
            await close();
            expect(me()).toBe(player);
            await ticks(8);
            expect(me()).toBeNull();
            const held = player.inventory.items.filter(Boolean).map(item => item!.itemId);
            expect(held).toHaveLength(kept);
            expect(player.skills.hitpoints.level).toBe(20);
            const lying = scene.world.globalInstance.getTileModifications(from).mods.worldItems.map(({ itemId }) => itemId);
            expect(THINGS.filter(key => lying.includes(id(key)))).toHaveLength(THINGS.length - kept);
        },
        120_000,
    );

    it('dies at the next login of what they were saved dying of, as the server stopped', async () => {
        const player = await begin(604);
        player.skills.setLevel('hitpoints', 0);
        await scene.relog(time);
        await time.advance(2);
        expect(me()!.metadata.combat?.dying).toBe(true);
        await time.advance(8);
        expect(me()!.skills.hitpoints.level).toBe(20);
        expect(me()!.inventory.items.filter(Boolean)).toHaveLength(3);
    }, 120_000);
});
