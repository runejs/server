import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** Two objects with a trick of their own: the altar over a trap door under Yanille, and the counter of rock cakes in Gu'Tanoth. */
describe('an altar over a trap door, and a counter of rock cakes', () => {
    const ALTAR = 412;
    const BY_THE_ALTAR = { x: 2572, y: 9500 };
    const SPIDER_PIT = { x: 2588, y: 9573 };
    const COUNTER = 2793;
    const BARE_COUNTER = 2792;
    const BY_THE_COUNTER = { x: 2513, y: 3034 };
    const PARKED = { x: 2513, y: 3024 };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let trader: Npc;
    let said: jest.SpyInstance;
    const self = () => scene.world.findPlayer(scene.username)!;
    const lines = () => said.mock.calls.map(([line]) => String(line)).filter(line => !line.includes('music track'));
    const counters = async () => (await player.look(6)).entities.map(({ id }) => id).filter(id => id === COUNTER || id === BARE_COUNTER);
    const use = async (id: number, option: string) => {
        const seen = (await player.look(6)).entities.find(entity => entity.type === 'object' && entity.id === id)!;
        await clickInView(player, time, seen.ref, option);
    };
    const stand = async ({ x, y }: { x: number; y: number }) => {
        self().teleport(new Position(x, y, 0));
        await time.advance(4);
        said.mockClear();
    };
    const ticksUntil = async (there: () => boolean, most: number) => {
        let ticks = 0;
        for (; !there() && ticks < most; ticks++) {
            await time.advance(1);
        }
        return ticks;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 151 });
        trader = await scene.spawnNpc('rs:ogre_trader:875', PARKED, 'NORTH', { respawn: false });
        scene.placePlayer({ at: BY_THE_ALTAR, skills: { prayer: 43, thieving: 14, hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        said = jest.spyOn(self().outgoingPackets, 'chatboxMessage');
    }, 180_000);

    afterAll(async () => {
        said.mockRestore();
        await scene.destroy();
    });

    it('drops whoever prays at the altar among the spiders four ticks on, for a sixth of their health', async () => {
        self().skills.setLevel('prayer', 1);
        await use(ALTAR, 'Pray-at');
        await ticksUntil(() => lines().length > 0, 10);
        expect(lines()).toEqual(['You recharge your prayer points.']);
        expect(self().skills.prayer.level).toBe(43);

        expect(await ticksUntil(() => self().position.x === SPIDER_PIT.x, 10)).toBe(4);
        expect([self().position.y, self().position.level]).toEqual([SPIDER_PIT.y, 0]);
        expect(lines()).toEqual(['You recharge your prayer points.', 'Suddenly a trap door opens beneath you...']);
        expect(self().skills.hitpoints.level).toBe(99 - 15);
    });

    it('is asked 15 Thieving at the counter, and then takes a cake that is gone for eleven ticks', async () => {
        await stand(BY_THE_COUNTER);
        await use(COUNTER, 'Steal-From');
        await time.advance(3);
        expect(JSON.stringify(await player.interfaces())).toContain('You need a Thieving level of 15 to steal from this stall.');
        self().interfaceState.closeAllSlots();

        self().skills.setLevel('thieving', 15);
        const before = self().skills.thieving.exp;
        await use(COUNTER, 'Steal-From');
        await ticksUntil(() => self().inventory.has('rs:rock_cake'), 6);
        expect(lines()).toContain('You cautiously grab a cake from the stall.');
        expect(self().skills.thieving.exp - before).toBeCloseTo(6.5);
        await time.advance(1);
        expect(await counters()).toEqual([BARE_COUNTER]);
        await time.advance(11);
        expect(await counters()).toEqual([COUNTER]);
    });

    it('is told off by the ogre whose cakes they are, who then strikes', async () => {
        self().inventory.remove(self().inventory.findIndex(gameId('rs:rock_cake')));
        trader.teleport(new Position(BY_THE_COUNTER.x - 2, BY_THE_COUNTER.y - 1, 0));
        await time.advance(2);
        await use(COUNTER, 'Steal-From');
        expect(await talkThrough(player, time)).toContain('Grr! Get your hands off those cakes!');
        expect(self().inventory.has('rs:rock_cake')).toBe(false);
        expect(combatStateOf(trader).target).toBe(self());
    });
});
