import { Position } from '@engine/world/position';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Traveller } from './util/waterbirth';

/**
 * The three doors under Waterbirth Island (world/fremennik/waterbirth-doors.plugin.ts), each with two players: shut to one alone, open
 * to two on the pads for 49 ticks, and a way out for whoever is within.
 */
const OPEN = 8963;
const DOOR_X = 2491;
const PADS_X = 2490;

describe.each([
    ['the northern door', 8958, 10162],
    ['the middle door', 8959, 10146],
    ['the southern door', 8960, 10130],
])('%s', (_name, id, south) => {
    const middle = south + 1;
    const north = south + 2;
    let scene: Scene;
    let time: Lockstep;
    let one: Traveller;
    let two: Traveller;

    const stands = (objectId: number): boolean =>
        !!scene.world.findObjectAtLocation(one.me, objectId, new Position(DOOR_X, south, 0)).object;
    const isWithin = ({ at }: Traveller): boolean => at[0] > DOOR_X;
    const stayedOpen = (): Promise<number> => one.until('the door to shut', () => stands(id) && !stands(OPEN));

    beforeAll(async () => {
        scene = await Scene.create({ seed: id });
        scene.placePlayer({ at: { x: 2488, y: south }, settings: { runEnabled: true } });
        scene.placeSecondPlayer({ at: { x: 2488, y: middle }, settings: { runEnabled: true } });
        const begun = await scene.begin();
        time = begun.time;
        one = new Traveller(scene.world.findPlayer(scene.username)!, begun.player, time);
        two = new Traveller(scene.world.findPlayer(scene.secondUsername)!, begun.second!, time);
        await time.advanceAll(2);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('does not open for one, nor for two on the same pad', async () => {
        await one.walk([PADS_X, south]);
        for (const [x, y] of [
            [2488, middle],
            [PADS_X, south],
        ] as const) {
            await two.walk([x, y]);
            one.heard.length = 0;
            await one.use(id, 'Open');
            await time.advanceAll(4);
            expect(one.heard).toEqual(['You cannot see a way to open this door...']);
            expect([stands(id), stands(OPEN)]).toEqual([true, false]);
        }
    });

    it('opens for two on its pads, for 49 ticks, and lets them both in', async () => {
        await two.walk([PADS_X, north]);
        await two.use(id, 'Open');
        await one.until('the door to open', () => stands(OPEN), 5);
        const opened = scene.world.currentTick;
        await one.walk([DOOR_X + 2, middle]);
        await two.walk([DOOR_X + 1, middle]);
        expect([one, two].map(isWithin)).toEqual([true, true]);
        await stayedOpen();
        expect(scene.world.currentTick - opened).toBe(49);
    });

    it('lets one out alone, and nobody in meanwhile', async () => {
        await one.use(id, 'Open');
        await one.until('the door to open', () => stands(OPEN), 12);
        const opened = scene.world.currentTick;
        expect(one.at).toEqual([PADS_X, middle, 0]);
        // For the clients to see it open
        await time.advanceAll(1);
        await two.client.walkTo(DOOR_X, middle);
        // The one who is out turns round at once
        await one.client.walkTo(DOOR_X + 1, middle);
        await stayedOpen();
        expect(scene.world.currentTick - opened).toBe(4);
        await time.advanceAll(2);
        expect(isWithin(one)).toBe(false);
    });

    it('holds nobody it shut upon', async () => {
        two.me.teleport(new Position(DOOR_X, middle, 0));
        await time.advanceAll(2);
        await two.use(id, 'Open');
        await two.until('the way out', () => two.isAt(PADS_X, middle), 12);
        await stayedOpen();
        await two.walk([2488, middle]);
    });
});
