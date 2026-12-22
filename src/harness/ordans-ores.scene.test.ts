import { findShop } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Ordan's ore store at the Blast Furnace, played where it stands: miners bring him ore by the recorded clock, and he sends
 * what he has no room for to storage.
 */
describe("Ordan's ore store", () => {
    const ORDAN = { x: 1936, y: 4966 };
    const SHOP = 'rs:shop/smithing_guild_ore_seller';
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let ordan: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;
    const ores = () =>
        findShop(SHOP)!
            .container.items.filter(Boolean)
            .map(item => ({ ...item! }));
    const total = () => ores().reduce((sum, { amount }) => sum + amount, 0);
    const miner = () => scene.world.npcList.find(npc => npc?.exists && npc.name === 'Dwarven Miner');

    /** Watches one visit from its first tick: what is said and where, by the ticks since the miner came in. */
    const visit = async () => {
        for (let tick = 0; tick < 40 && miner(); tick++) {
            await time.advance(1);
        }
        for (let tick = 0; tick < 40 && !miner(); tick++) {
            await time.advance(1);
        }
        const dwarf = miner()!;
        const said: { tick: number; by: string; line: string; at: number[] }[] = [];
        const spies = [dwarf, ordan].map(npc => {
            const say = npc.say.bind(npc);
            return jest.spyOn(npc, 'say').mockImplementation(line => {
                said.push({ tick, by: npc.name ?? '', line, at: [npc.position.x, npc.position.y] });
                say(line);
            });
        });
        const looks = new Set<number>();
        let tick = 0;
        while (dwarf.exists && tick < 40) {
            looks.add(dwarf.id);
            await time.advance(1);
            tick++;
        }
        spies.forEach(spy => spy.mockRestore());
        return { said, looks, lasted: tick, left: [dwarf.position.x, dwarf.position.y] };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 149 });
        ordan = await scene.spawnNpc('rs:ordan', ORDAN, 'SOUTH', { respawn: false });
        scene.placePlayer({ at: { x: 1938, y: 4966 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('sells every ore up to mithril, 100 of each, at half as much again as its value', async () => {
        await clickInView(player, time, `npc:${ordan.worldIndex}`, 'Trade');
        await time.advance(3);
        expect(((await player.interfaces()).widgets.screen ?? []).map(({ text }) => text)).toContain('Ore seller.');
        expect(ores().map(({ amount }) => amount)).toEqual(Array(7).fill(100));
        expect(findShop(SHOP)!.getBuyFromShopPrice({ key: 'rs:coal', value: 45, gameId: gameId('rs:coal') } as never)).toBe(67);
        self().interfaceState.closeAllSlots();
    });

    it('has a miner bring ore he has no room for, who hands it over at the counter and goes', async () => {
        const { said, looks, lasted, left } = await visit();
        expect(said.map(({ by }) => by)).toEqual(['Dwarven Miner', 'Ordan']);
        expect(said[0].line).toMatch(/^Here, (2\d|3\d) (ores of (copper|tin|iron|mithril|silver|gold)|pieces of coal)\.$/);
        expect(said[0].at).toEqual([1936, 4965]);
        expect(said[1].line).toBe("Thanks, I'll send them to storage.");
        expect(said[1].tick - said[0].tick).toBe(3);
        expect(looks.size).toBe(2);
        expect(lasted).toBeGreaterThanOrEqual(30);
        expect(lasted).toBeLessThanOrEqual(32);
        expect(left).toEqual([1939, 4959]);
        expect(total()).toBe(700);
    });

    it('takes in what he has room for, up to 100', async () => {
        const { container } = findShop(SHOP)!;
        container.items.forEach((item, slot) => item && container.set(slot, { ...item, amount: 95 }));
        const { said } = await visit();
        expect(said[1].line).toBe('Thanks.');
        expect(total()).toBe(7 * 95 + 5);
        findShop(SHOP)!.resetShopStock();
    });
});
