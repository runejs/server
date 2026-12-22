import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Brimhaven's arena traps dodged, as the client sees them, against OSRS's recordings (review checklist F2a, F3b, F5b):
 * - the pressure pad: the dive, the falling rocks (spot anim 271) and collapse_avoid (1379) 20 cycles on, on one tick,
 *   and the rocks again two ticks later;
 * - the spinning blades: blade_swing (1377) with the dive;
 * - the darts at 2778,9568: the camera turned on the player and moved to 2768,9568, then on to 2782,9572; the dart
 *   (projectile 270) from the pillar at 2772,9568 to 2780,9568, the tile past the player.
 * A dodge is a roll even at 99, so each trap is walked onto until it is dodged.
 */
type Seen = { tick: number; type: string } & Record<string, unknown>;

describe("Brimhaven's arena traps, dodged", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;

    const put = async (x: number, y: number) => {
        self().teleport(new Position(x, y, 3));
        await time.advance(4);
    };

    /** Walks from `from` onto `onto` until a dodge pays XP, and keeps what the client saw during that dodge. */
    const dodge = async (from: [number, number], onto: [number, number]): Promise<Seen[]> => {
        for (let attempt = 0; attempt < 12; attempt++) {
            await put(...from);
            const before = self().skills.agility.exp;
            const hitpoints = self().skills.getLevel('hitpoints');
            const seen: Seen[] = [];
            await player.walkTo(...onto);
            for (let tick = 0; tick < 14; tick++) {
                seen.push(...((await time.advance(1)).observations as Seen[]));
            }
            self().skills.setLevel('hitpoints', 99);
            if (self().skills.agility.exp > before && self().skills.getLevel('hitpoints') === hitpoints) {
                return seen;
            }
        }
        throw new Error(`never dodged the trap at ${onto.join(',')}`);
    };
    const sounds = (seen: Seen[]) => seen.filter(o => o.type === 'message.PlaySound');

    let pad: Seen[] = [];
    let blades: Seen[] = [];
    let darts: Seen[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 83 });
        scene.placePlayer({ at: { x: 2798, y: 9557, level: 3 }, skills: { agility: 99, hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        pad = await dodge([2798, 9557], [2799, 9557]);
        blades = await dodge([2782, 9572], [2783, 9573]);
        darts = await dodge([2779, 9568], [2778, 9568]);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('dodges the pressure pad: the rocks and collapse_avoid 20 cycles on with the dive, the rocks again two ticks later', () => {
        const dive = pad.find(o => o.type === 'self.animation' && o.id === 1115)!;
        const rocks = pad.filter(o => o.type === 'message.CreateStationaryGFX' && o.id === 271).map(o => [o.tick - dive.tick, o.delay]);
        expect(rocks).toEqual([
            [0, 20],
            [2, 0],
        ]);
        expect(sounds(pad).map(o => [o.tick - dive.tick, o.soundId, o.delay])).toContainEqual([0, 1379, 20]);
    });

    it('dodges the spinning blades with blade_swing as it dives', () => {
        expect(sounds(blades).map(o => o.soundId)).toContain(1377);
    });

    it('dodges the darts: the camera turned on the player and swung round, the dart to the tile past them, the camera back', () => {
        const look = darts.find(o => o.type === 'message.CutsceneCameraLookTo');
        expect(look).toMatchObject({ height: 100, speedBase: 100, speedScale: 100 });
        const moves = darts.filter(o => o.type === 'message.CutsceneCameraMoveTo').map(o => [o.height, o.speedBase, o.speedScale]);
        expect(moves).toEqual([
            [400, 232, 232],
            [440, 5, 4],
        ]);
        // The dart flies from the pillar at 2772,9568 eight tiles east, to 2780,9568
        const dart = darts.find(o => o.type === 'message.CreateProjectile' && o.gfxId === 270);
        expect(dart).toMatchObject({ endX: 8, endY: 0 });
        expect(darts.some(o => o.type === 'message.CutsceneExit')).toBe(true);
    });
});
