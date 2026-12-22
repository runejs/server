import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A double door or gate plays one sound for the pair, as Lost City 377's open_double_doors does, and the wrought-iron
 * gates grate (doubledoors.loc: open_sound grate_open 69, close_sound grate_close 68). Camelot's main gate, 1557 and
 * 1558, opened from the south and shut again from the north.
 */
const LEFT = { id: 1557, x: 2757, y: 3482 };
const RIGHT_OPEN = { id: 1561, x: 2758, y: 3483 };
const GRATE_OPEN = 69;
const GRATE_CLOSE = 68;

describe("Camelot's main gate", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let opening: number[] = [];
    let closing: number[] = [];

    /** Clicks the leaf and keeps the sounds the client is sent while it swings. */
    const swing = async (leaf: { id: number; x: number; y: number }, option: string): Promise<number[]> => {
        const object = (await player.look(8)).entities.find(
            e => e.type === 'object' && e.id === leaf.id && e.at.x === leaf.x && e.at.y === leaf.y,
        );
        if (!object) {
            throw new Error(`No gate leaf ${leaf.id} at ${leaf.x},${leaf.y} in view.`);
        }
        await player.click(object.ref, option);
        const sounds: number[] = [];
        for (let tick = 0; tick < 8; tick++) {
            for (const o of (await time.advance(1)).observations) {
                if (o.type === 'message.PlaySound') {
                    sounds.push((o as { soundId?: number }).soundId ?? -1);
                }
            }
        }
        return sounds;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 71 });
        scene.placePlayer({ at: { x: 2755, y: 3478 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        opening = await swing(LEFT, 'Open');
        // Through, and round to face the open leaves from the north: the camera shows few tiles south of the player
        await player.walkTo(2758, 3486);
        await time.advance(8);
        closing = await swing(RIGHT_OPEN, 'Close');
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('grates open with one sound for both leaves', () => {
        expect(opening).toEqual([GRATE_OPEN]);
    });

    it('grates shut with one sound for both leaves', () => {
        expect(closing).toEqual([GRATE_CLOSE]);
    });
});
