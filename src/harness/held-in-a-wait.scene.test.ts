import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { waitsThere } from '@plugins/quests/waits-there';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Whether a player whom a script holds for a moment (`waitsThere`) may come to stand a tile further on by what is left of their walk: some eighty
 * quests fall silent if so. They may not. While they are held their feet take no step, and in the tick the hold ends the script goes on before the
 * walk does. Only what takes them elsewhere ends it.
 */
describe('a player on their way whom a script holds', () => {
    // The cows' field north-east of Lumbridge, open to the north
    const START = { x: 3252, y: 3280 };
    const GOAL = { x: 3252, y: 3292 };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const me = (): Player => scene.world.findPlayer(scene.username)!;
    const at = (): [number, number] => [me().position.x, me().position.y];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 80 });
        scene.placePlayer({ at: START });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    const setsOut = async (isRunning: boolean): Promise<void> => {
        me().settings.runEnabled = isRunning;
        me().teleport(new Position(START.x, START.y, 0));
        await time.advance(3);
        await player.walkTo(GOAL.x, GOAL.y);
        for (let tick = 0; tick < 6 && at()[1] === START.y; tick++) {
            await time.advance(1);
        }
        expect(at()[1]).toBeGreaterThan(START.y);
        expect(me().walkingQueue.moving()).toBe(true);
    };

    /** Held as a click between two ticks begins it, or as something in their own turn does. */
    const begins: Record<string, (script: () => void) => void> = {
        'between two ticks': script => script(),
        'in their turn': script => void me().tickQueue.requestTicks({ ticks: 1 }).then(script),
    };
    const cases = Object.keys(begins).flatMap(when =>
        [false, true].flatMap(isRunning => [0, 1, 2, 3].map(n => [when, isRunning, n] as const)),
    );

    it.each(cases)(
        'begun %s, running %s, p_delay(%i): stands where it began when the script goes on, and walks on after it',
        async (when, isRunning, n) => {
            await setsOut(isRunning);
            let began: [number, number] | undefined;
            let wentOn: { stays: boolean; at: [number, number] } | undefined;
            begins[when](() => {
                began = at();
                void waitsThere(me(), n).then(stays => {
                    wentOn = { stays, at: at() };
                });
            });
            for (let tick = 0; tick < n + 6 && !wentOn; tick++) {
                await time.advance(1);
            }
            expect(wentOn).toEqual({ stays: true, at: began });
            // The walk was not over: there was a step that could have come between
            await time.advance(2);
            expect(at()[1]).toBeGreaterThan(began![1]);
        },
        120_000,
    );

    it('is not where it began who is taken elsewhere meanwhile', async () => {
        await setsOut(false);
        const waits = waitsThere(me(), 2);
        await time.advance(1);
        me().teleport(new Position(START.x - 3, START.y, 0));
        await time.advance(4);
        expect(await waits).toBe(false);
    }, 120_000);
});
