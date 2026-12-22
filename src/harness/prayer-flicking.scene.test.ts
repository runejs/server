import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * What a prayer costs when it is clicked on and off (combat/prayer/prayers.ts; recordings 83 and 4059): nothing for the
 * tick it goes on in, its drain effect for each tick after that, and what it has run up is kept while it is off.
 */
const PRAYER_TAB = 5;
const PRAYER_WIDGET = 271;
const PROTECT_FROM_MELEE = 14;
const LEVEL = 60;

describe('Protect from Melee clicked on and off', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const points = () => scene.world.findPlayer(scene.username)!.skills.prayer.level;
    /** On for so many ticks, off for so many, so many times over; returns the points it took. */
    const flick = async (on: number, off: number, times: number): Promise<number> => {
        const before = points();
        for (let i = 0; i < times; i++) {
            await player.click(`widget:${(PRAYER_WIDGET << 16) | PROTECT_FROM_MELEE}`);
            await time.advance(on);
            await player.click(`widget:${(PRAYER_WIDGET << 16) | PROTECT_FROM_MELEE}`);
            await time.advance(off);
        }
        return before - points();
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 641 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { prayer: LEVEL } });
        ({ player, time } = await scene.begin());
        await player.openTab(PRAYER_TAB);
        await time.advance(1);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('costs nothing for a tick at a time', async () => {
        expect(await flick(1, 1, 20)).toBe(0);
    });

    it('is paid for when held a few ticks, however short of a point each time falls', async () => {
        // Four ticks on, three of them paid for: 36 of the 60 a point takes, ten times over
        expect(await flick(4, 2, 10)).toBe(5);
    });
});
