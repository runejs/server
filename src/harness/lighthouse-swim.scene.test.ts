import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { listen } from './util/listen';
import { type Moment, sinceDark, watchRide } from './util/ride';

/**
 * Out of Waterbirth Island's dungeon by the ladder at its far end: "you will find you swim a little and end up in the Lighthouse dungeon"
 * (Jagex's article 2595), by the tick as OSRS records it (1851 t20144 to t20150).
 */
describe('the swim to the lighthouse', () => {
    const LADDER = 10194;
    const HORROR_FROM_THE_DEEP = 'rs:horror_from_the_deep';
    const POOL_PLOP = 1658;
    /** human_swim_ready, at rest in the water. */
    const SWIMS = 773;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let ride: Moment[];
    let heard: ReturnType<typeof listen>;
    const self = () => scene.world.findPlayer(scene.username)!;
    const climb = async () => {
        const ladder = (await player.look(12)).entities.find(({ type, id }) => type === 'object' && id === LADDER)!;
        await clickInView(player, time, ladder.ref, 'Climb-up');
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1851 });
        scene.placePlayer({ at: { x: 1973, y: 4405, level: 3 } });
        ({ player, time } = await scene.begin());
        ride = watchRide(time);
        heard = listen(time);
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is not for one who has not done Horror from the Deep', async () => {
        await climb();
        await time.advance(8);
        expect(self().position.level).toBe(3);
        expect(sinceDark(ride)).toEqual([]);
    });

    it('goes dark, and swims four strokes to the shore', async () => {
        self().getQuest(HORROR_FROM_THE_DEEP).complete = true;
        await climb();
        await time.until({ observation: 'message.PlaySound', where: { soundId: POOL_PLOP }, maxTicks: 12 });
        const swims = self().stanceOverride?.[0];
        await time.advance(8);
        const moments = sinceDark(ride);
        expect(moments).toEqual([
            [0, 'dark'],
            [1, '2506,10018'],
            [1, 'light'],
            [3, '2507,10018'],
            [4, '2508,10018'],
            [5, '2509,10018'],
            [6, '2510,10018'],
        ]);
        const plop = heard.find(({ id }) => id === POOL_PLOP)!;
        const dark = ride.find(([, what]) => what === 'dark')!;
        expect(plop.tick - dark[0]).toBe(1);
        expect(swims).toBe(SWIMS);
        expect(self().stanceOverride).toBeNull();
    });

    it('lets them walk on from there', async () => {
        const { x, y } = self().position;
        await player.walkTo(x + 2, y);
        await time.advance(5);
        expect([self().position.x, self().position.y]).toEqual([x + 2, y]);
    });
});
