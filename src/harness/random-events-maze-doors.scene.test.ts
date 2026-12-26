import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { bringEvent } from '@plugins/random-events/core/events';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';

/**
 * The old man's maze: the four doors by which its paths come together open one way only. From the wrong side the player is told so in a box and
 * stays where they are (OSRS recording 1764, t9095 and t9096: the click, and the box a tick on); from the right one they are through.
 */
type Tile = [x: number, y: number];
const DOORS: [door: number, at: Tile, wrong: Tile, right: Tile][] = [
    [3629, [2902, 4575], [2903, 4575], [2902, 4575]],
    [3630, [2904, 4573], [2904, 4573], [2905, 4573]],
    [3631, [2906, 4586], [2906, 4586], [2906, 4585]],
    [3632, [2924, 4583], [2923, 4583], [2924, 4583]],
];
const WRONG_WAY = "I don't think that's the right way.";

describe("the maze's one-way doors", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let talk: Conversation;
    const me = (): Player => scene.world.findPlayer(scene.username)!;
    const at = (): Tile => [me().position.x, me().position.y];
    const standsOn = async ([x, y]: Tile): Promise<void> => {
        me().jumpTo(new Position(x, y, 0));
        await time.advance(2);
        expect(at()).toEqual([x, y]);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 3629 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { hitpoints: 50 } });
        ({ player, time } = await scene.begin());
        talk = new Conversation(player, time);
        await time.advance(2);
        expect(bringEvent(me(), 'maze')).toBe(true);
        await talk.until('You need to reach the maze centre', 25);
        await talk.answer('Click here to continue');
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each(DOORS)(
        '%i lets nobody through from the wrong side, and says so',
        async (door, tile, wrong, right) => {
            await standsOn(wrong);
            await clickInView(player, time, `object:${door}@${tile.join()}`, 'Open');
            await talk.until(WRONG_WAY, 8);
            expect(at()).toEqual(wrong);
            await talk.answer('Click here to continue');
            await standsOn(right);
            await clickInView(player, time, `object:${door}@${tile.join()}`, 'Open');
            for (let tick = 0; tick < 8 && at().join() !== wrong.join(); tick++) {
                await time.advance(1);
            }
            expect(at()).toEqual(wrong);
            expect(await talk.text()).toEqual([]);
        },
        120_000,
    );
});
