import { fadeIn, fadeOut } from '@engine/interface/fade';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The skull and "Level: N" in the corner of the game view, in the Wilderness only. The client works the level out as it
 * draws, from the player's tile and the interface's own edge, so what counts here is which interface it has.
 */
describe('the Wilderness level on screen', () => {
    const SURFACE = 381;
    const UNDERGROUND = 380;
    /** What a fade is played in (fade.ts). */
    const FADE = 120;
    /** North of Edgeville: the last row outside the Wilderness, and the first in it. */
    const OUTSIDE = { x: 3090, y: 3519 };
    const INSIDE = { x: 3090, y: 3520 };
    const LUMBRIDGE = { x: 3222, y: 3218 };
    /** Edgeville dungeon, either side of the Wilderness's edge under the ground. */
    const DUNGEON_OUTSIDE = { x: 3132, y: 9916 };
    const DUNGEON_INSIDE = { x: 3132, y: 9930 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;

    /** The overlay the client has. */
    const shown = async (): Promise<number | null> => (await player.interfaces()).interfaces.walkable;
    const teleport = async ({ x, y }: { x: number; y: number }): Promise<void> => {
        self().teleport(new Position(x, y, 0));
        await time.advance(3);
    };
    const walk = async ({ x, y }: { x: number; y: number }): Promise<void> => {
        await player.walkTo(x, y);
        await time.advance(4);
        expect([self().position.x, self().position.y]).toEqual([x, y]);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 161 });
        scene.placePlayer({ at: OUTSIDE });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('comes and goes at the border', async () => {
        expect(await shown()).toBeNull();
        await walk(INSIDE);
        expect(await shown()).toBe(SURFACE);
        await walk(OUTSIDE);
        expect(await shown()).toBeNull();
    });

    it('stays through all of the Wilderness', async () => {
        for (const y of [3528, 3600, 3967]) {
            await teleport({ x: INSIDE.x, y });
            expect(await shown()).toBe(SURFACE);
        }
    });

    it('is there after logging in', async () => {
        await teleport({ x: INSIDE.x, y: 3530 });
        await scene.relog(time);
        expect(await shown()).toBe(SURFACE);
        await teleport(LUMBRIDGE);
        expect(await shown()).toBeNull();
        await scene.relog(time);
        expect(await shown()).toBeNull();
    }, 120_000);

    it('counts from its own edge under the ground', async () => {
        await teleport(DUNGEON_OUTSIDE);
        expect(await shown()).toBeNull();
        await teleport(DUNGEON_INSIDE);
        expect(await shown()).toBe(UNDERGROUND);
        // From one Wilderness straight to the other, and back
        await teleport(INSIDE);
        expect(await shown()).toBe(SURFACE);
        await teleport(DUNGEON_INSIDE);
        expect(await shown()).toBe(UNDERGROUND);
    });

    it('is back after a fade, and does not show through one', async () => {
        await teleport(LUMBRIDGE);
        void fadeOut(self());
        await time.advance(6);
        await teleport(INSIDE);
        expect(await shown()).toBe(FADE);
        void fadeIn(self());
        await time.advance(5);
        expect(await shown()).toBe(SURFACE);
    });

    it('is there after a teleport from the Barrows, which have an overlay of their own', async () => {
        await teleport({ x: 3552, y: 9694 });
        const crypt = await shown();
        expect(crypt).not.toBeNull();
        expect(crypt).not.toBe(SURFACE);
        await teleport(INSIDE);
        expect(await shown()).toBe(SURFACE);
    });
});
