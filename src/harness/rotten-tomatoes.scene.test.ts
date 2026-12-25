import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { quester } from './util/quester';
import { SentToPlayer } from './util/sent';

/**
 * A rotten tomato thrown at another player, by Jagex's manual (1875) and one that is recorded in OSRS (91): it lands beside them, hurts nobody, and is
 * seen by both. The next can be thrown five ticks on.
 */
describe('a rotten tomato', () => {
    const TOMATO = 'rs:rotten_tomato';
    const AT = { x: 3222, y: 3218 };
    const APART = 5;
    const CLICKS = 8;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;
    const target = () => scene.world.findPlayer(scene.secondUsername)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1875 });
        scene.placePlayer({ at: AT });
        scene.placeSecondPlayer({ at: { x: AT.x + APART, y: AT.y } });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        q.give({ [TOMATO]: 3 });
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const throwsOne = async (): Promise<void> => {
        const { ref } = (await player.look(10)).entities.find(
            ({ type, name }) => type === 'player' && name?.toLowerCase() === scene.secondUsername,
        )!;
        await q.uses(TOMATO, ref);
    };

    it('is thrown from where one stands, lands beside them, and does them no harm', async () => {
        const seen = [q.me(), target()].map(each => new SentToPlayer(each, scene.world));
        const stood = q.me().position.copy();
        const hitpoints = target().skills.hitpoints.level;
        await throwsOne();
        const observed = await q.until(() => q.held(TOMATO) === 2, 8);
        observed.push(...(await time.advance(1)).observations);
        expect(q.held(TOMATO)).toBe(2);
        expect(observed.some(({ type, id }) => type === 'self.animation' && Number(id) === 385)).toBe(true);
        for (const { projectiles, graphics } of seen) {
            const [flight] = projectiles.filter(({ id }) => id === 29);
            const [splash] = graphics.filter(({ id }) => id === 31);
            expect(flight).toMatchObject({ from: AT, startHeight: 40, endHeight: 0, slope: 15, offset: 32 });
            expect(flight.to).toEqual({ x: splash.x, y: splash.y });
            // Recorded: 76 cycles over six tiles
            const tiles = Math.max(Math.abs(splash.x - AT.x), Math.abs(splash.y - AT.y));
            expect(flight.flight).toBe(46 + 5 * tiles);
            const off = Math.max(Math.abs(splash.x - target().position.x), Math.abs(splash.y - target().position.y));
            expect([1, 2]).toContain(off);
        }
        await time.advance(5);
        expect(q.me().position.equals(stood)).toBe(true);
        expect(target().skills.hitpoints.level).toBe(hitpoints);
    }, 180_000);

    it('is kept by one who throws again too soon', async () => {
        const threw: number[] = [];
        // More than they can throw: one with none left has nothing to click
        q.give({ [TOMATO]: CLICKS });
        const had = q.held(TOMATO);
        const gesture = jest.spyOn(q.me(), 'playAnimation').mockImplementation(() => void threw.push(q.me().tickQueue.currentTick));
        for (let clicks = 0; clicks < CLICKS; clicks++) {
            await throwsOne();
            await time.advance(1);
            // As many are gone as were thrown, however often they click
            expect(q.held(TOMATO)).toBe(had - threw.length);
        }
        gesture.mockRestore();
        expect(threw.length).toBeGreaterThan(1);
        expect(threw.length).toBeLessThan(CLICKS);
        expect(Math.min(...threw.slice(1).map((tick, index) => tick - threw[index]))).toBeGreaterThanOrEqual(5);
    }, 180_000);
});
