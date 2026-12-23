import { findItem } from '@engine/config/config-handler';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { describeNeeding } from './scene-needs';
import type { Lockstep } from './time';

/**
 * A right-click menu too wide for the side panel opens over the whole fixed frame (client 98c67e3d). Each blit of the
 * frame must carry its part of the menu: when only the menu's own blit, last in the frame, drew it, the game view's
 * blit before it showed the scene without the menu every frame, and a player saw the menu flicker. The client's blit
 * trace keeps the window as the blits leave it and counts the frames that happened in.
 *
 * Needs a client with the trace (the harness command `blit_trace`): RUNEJS_BLIT_TRACE_CLIENT_DIR.
 */
const describeWithTrace = describeNeeding('RUNEJS_BLIT_TRACE_CLIENT_DIR');

describeWithTrace('a menu opened over the whole frame', () => {
    const SEED = 47;
    const AT = { x: 3222, y: 3218 };
    /** A long name: with a development client's item ids, its menu is wider than the 190-pixel side panel. */
    const LONG_NAME = 'rs:uncut_dragonstone';
    const FRAMES = 6;

    const clientDir = process.env.RUNEJS_CLIENT_DIR;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        process.env.RUNEJS_CLIENT_DIR = process.env.RUNEJS_BLIT_TRACE_CLIENT_DIR;
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: AT, inventory: [findItem(LONG_NAME)!.gameId] });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
        process.env.RUNEJS_CLIENT_DIR = clientDir;
    });

    it('is on screen in every frame, never only after the rest of the frame was drawn', async () => {
        // The trace learns the whole window first, from frames drawn before the menu opens.
        await player.blitTrace(2);
        await player.openMenu('item:0');
        await time.advance(1);
        const trace = await player.blitTrace(FRAMES);
        // The menu was open over the whole frame for these frames: its own buffer was blitted in each.
        expect(trace.menuBlits).toBe(FRAMES);
        expect(trace).toMatchObject({ menuDrops: 0, droppedPixels: 0 });
    });
});
