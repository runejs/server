import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LETS_GO_TICKS, darken, lighten } from '@engine/interface/fade';
import { Position } from '@engine/world/position';
import { queueHit } from '@plugins/combat/core/hits';
import { PNG } from 'pngjs';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The game's own fade as the client draws it, measured on its pictures: how evenly it falls, that it covers the whole game view and
 * nothing beside it, and that it lifts, whatever takes the player out of the dark. A black screen that stays is the worst it can do.
 */
describe('the fade on the screen', () => {
    const START = { x: 2758, y: 3494 };
    const AWAY = new Position(2757, 3478, 0);
    /** The game view on the client's 765 by 503, and the side panel beside it. */
    const VIEW = { x: 4, y: 4, width: 512, height: 334 };
    const PANEL = { x: 553, y: 205, width: 190, height: 261 };
    const PATCH = 40;
    const MAGIC_TAB = 6;
    /** A tick in slices of a tenth of a second, which is a frame of the fade. */
    const SLICES = 6;
    const FRAMES = 16;
    /** The model's own black is 9, 7, 7. */
    const BLACK = (9 + 7 + 7) / 3;
    const DARK = BLACK + 0.1;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let pictures = 0;
    const self = () => scene.world.findPlayer(scene.username)!;

    const picture = async (): Promise<PNG> =>
        PNG.sync.read(readFileSync(await player.screenshot(join(tmpdir(), `fade-${pictures++}.png`))));
    const brightness = ({ data, width }: PNG, at: { x: number; y: number; width: number; height: number }): number => {
        let sum = 0;
        for (let y = at.y; y < at.y + at.height; y++) {
            for (let x = at.x; x < at.x + at.width; x++) {
                const pixel = (y * width + x) * 4;
                sum += data[pixel] + data[pixel + 1] + data[pixel + 2];
            }
        }
        return sum / (3 * at.width * at.height);
    };
    /** The view's middle and its four corners, where a model held up too small would leave the world showing. */
    const patches = (shot: PNG): number[] =>
        [
            [VIEW.x, VIEW.y],
            [VIEW.x + VIEW.width - PATCH, VIEW.y],
            [VIEW.x + (VIEW.width - PATCH) / 2, VIEW.y + (VIEW.height - PATCH) / 2],
            [VIEW.x, VIEW.y + VIEW.height - PATCH],
            [VIEW.x + VIEW.width - PATCH, VIEW.y + VIEW.height - PATCH],
        ].map(([x, y]) => brightness(shot, { x, y, width: PATCH, height: PATCH }));

    /** Plays so many ticks and gives the view's light after each tenth of a second: 1 as it was, 0 the fade's black. */
    const watch = async (ticks: number, full: number): Promise<number[]> => {
        const seen: number[] = [];
        for (let tick = 0; tick < ticks; tick++) {
            await time.advanceInSlices(SLICES, async () => {
                seen.push((brightness(await picture(), VIEW) - BLACK) / (full - BLACK));
            });
        }
        return seen;
    };

    /** That the player sees the world again as well as ever, with nothing left over it. */
    const seesTheWorld = async (): Promise<void> => {
        expect((await player.look(0)).interfaces.walkable).toBeNull();
        expect(self().interfaceState.screenOverlayWidget).toBeNull();
        expect(brightness(await picture(), VIEW)).toBeGreaterThan(20);
    };

    /** In the dark, with nobody left to end it. */
    const leftInTheDark = async (): Promise<void> => {
        void darken(self());
        await time.advance(4);
        expect(Math.max(...patches(await picture()))).toBeLessThan(DARK);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 73 });
        scene.placePlayer({ at: START });
        ({ player, time } = await scene.begin());
        await time.advance(3);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('falls evenly to black in 1.6 seconds, over the whole view and nothing beside it, and comes back as evenly', async () => {
        const before = await picture();
        const full = brightness(before, VIEW);
        const panel = brightness(before, PANEL);
        expect(Math.min(...patches(before))).toBeGreaterThan(10);

        void darken(self());
        const falling = await watch(4, full);
        const dark = await picture();
        const reached = falling.findIndex(part => part < 0.02);
        // Every step of the way as deep as the last, a sixteenth
        expect(reached + 1).toBe(FRAMES);
        const offTheLine = falling.slice(0, FRAMES).map((part, frame) => Math.abs(part - (1 - (frame + 1) / FRAMES)));
        // Less than a step off, for the world behind it moves too: whoever walks there is lighter or darker than the ground
        expect(Math.max(...offTheLine)).toBeLessThan(0.05);
        expect(Math.max(...patches(dark))).toBeLessThan(DARK);
        expect(brightness(dark, PANEL)).toBeCloseTo(panel, 0);

        void lighten(self());
        const rising = await watch(4, full);
        expect(rising[0]).toBeLessThan(0.1);
        rising.slice(1).forEach((part, index) => expect(part).toBeGreaterThan(rising[index] - 0.02));
        expect(rising[rising.length - 1]).toBeGreaterThan(0.95);
        await seesTheWorld();
    }, 240_000);

    it('lets go by itself after some sixteen seconds, when nobody ends it', async () => {
        await leftInTheDark();
        await time.advance(20);
        expect(Math.max(...patches(await picture()))).toBeLessThan(DARK);
        await time.advance(LETS_GO_TICKS - 23);
        await seesTheWorld();
    }, 240_000);

    it('is black under an open side tab too, and leaves the tab as it was', async () => {
        await player.openTab(MAGIC_TAB);
        await time.advance(1);
        const panel = brightness(await picture(), PANEL);
        void darken(self());
        await time.advance(4);
        const dark = await picture();
        expect(Math.max(...patches(dark))).toBeLessThan(DARK);
        expect(brightness(dark, PANEL)).toBeCloseTo(panel, 0);
        void lighten(self());
        await time.advance(4);
        await seesTheWorld();
    }, 240_000);

    it('lifts for a player who dies in it', async () => {
        await leftInTheDark();
        queueHit(self(), { source: null, damage: 200, kind: 'hit', delay: 0 });
        await time.advance(LETS_GO_TICKS);
        expect(self().skills.hitpoints.level).toBeGreaterThan(0);
        await seesTheWorld();
    }, 240_000);

    it('lifts for a player taken elsewhere in it', async () => {
        await leftInTheDark();
        self().teleport(AWAY);
        await time.advance(LETS_GO_TICKS);
        await seesTheWorld();
    }, 240_000);

    it('is gone at once for a player who logs out in it and comes back', async () => {
        await leftInTheDark();
        await scene.relog(time);
        await seesTheWorld();
    }, 240_000);
});
