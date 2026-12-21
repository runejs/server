import { type CutsceneOutcome, playCutscene } from '@engine/world/actor/player/cutscene/runner';
import { camLookAt, camMoveTo, camReset, rsCoord } from '@engine/world/actor/player/cutscene/runescript';
import { Cutscene } from '@engine/world/actor/player/cutscene/schema';
import type { CutsceneCameraView, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The camera bridge end to end: Fight Arena's entrance (Lost City content-377, quest_arena.rs2 `[label,arena_enter]`),
 * as `npm run cam-bridge` lays it out and a quest would port it, played through the client. The client's camera takes
 * the script's own targets, in the script's order, and the closing `cam_reset` gives the player their camera back.
 *
 * The door the script opens and the fight after it are the quest's: the camera and the player's forced walk through
 * the doorway (`~forcemove`, which goes through walls: content-377 skill_agility/scripts/agility.rs2:123-128) are
 * tested here.
 */
const FIGHT_ARENA_ENTRANCE: Cutscene = Cutscene.parse({
    id: 'fight_arena_enter',
    stage: { around: rsCoord('0_40_49_45_20'), radiusChunks: 1 },
    player: { at: rsCoord('0_40_49_47_16'), face: 'WEST' },
    fade: false,
    steps: [
        // these numbers are all eyeballed (cam packets) since OSRS has changed this part entirely (LC's note)
        camMoveTo(0, '0_40_49_45_24', 270, 0, 100),
        camLookAt(0, '0_40_49_43_17', 200, 0, 100),
        camMoveTo(2, '0_40_49_43_26', 270, 1, 1),
        camLookAt(2, '0_40_49_43_15', 270, 1, 1),
        { at: 2, actor: 'player', walk: [{ x: 2605, y: 3152 }], ticks: 2, forced: true },
        camReset(4),
        camMoveTo(4, '0_40_49_43_26', 270, 2, 1),
        camLookAt(4, '0_40_49_43_15', 270, 2, 1),
        { at: 4, actor: 'player', walk: [{ x: 2603, y: 3154 }], ticks: 2, forced: true },
        { at: 6, actor: 'player', walk: [{ x: 2603, y: 3155 }], ticks: 1, forced: true },
        camReset(9),
    ],
    length: 10,
    end: 'stay',
});

/** A camera target as the scene compares it: the tile and the height above its floor. */
const target = (tile: { x: number; y: number; heightAboveFloor: number }): string => `${tile.x},${tile.y}@${tile.heightAboveFloor}`;

describe("the camera bridge: Fight Arena's entrance", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const seen: Record<string, unknown> = {};

    beforeAll(async () => {
        scene = await Scene.create({ seed: 104 });
        scene.placePlayer({ at: { x: 2610, y: 3152 } });
        ({ player, time } = await scene.begin());
        const owner = scene.world.findPlayer(scene.username)!;

        let outcome: CutsceneOutcome | null = null;
        void playCutscene(owner, FIGHT_ARENA_ENTRANCE).then(result => (outcome = result));
        const cameras: CutsceneCameraView[] = [];
        const tiles: string[] = [];
        for (let tick = 0; tick < 30 && outcome === null; tick++) {
            await time.advance(1);
            const camera = await player.cutsceneCamera();
            if (camera?.active) {
                cameras.push(camera);
            }
            const at = `${owner.position.x},${owner.position.y}`;
            if (tiles[tiles.length - 1] !== at) {
                tiles.push(at);
            }
        }
        await time.advance(2);
        const targets = cameras.map(camera => `${target(camera.moveTo)} ${target(camera.lookAt)}`);
        seen.result = {
            outcome,
            // Each change of targets once, in the order the client took them
            targets: targets.filter((pair, index) => index === 0 || pair !== targets[index - 1]),
            // The first two calls are at once (rate2 100): the camera stands on its target
            atOnce: cameras.length > 0 && cameras[0].position.x === cameras[0].moveTo.x && cameras[0].position.y === cameras[0].moveTo.y,
            reset: (await player.cutsceneCamera())?.active ?? false,
            // Every tile of the way, one a tick, through the closed door at 2606,3152: never put on the end of a walk
            tiles: tiles.slice(tiles.indexOf('2607,3152')),
        };
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it("takes the script's camera targets in its order, the first at once, walks the player through the doorway tile by tile, and gives the camera back at the end", () => {
        expect(seen.result).toEqual({
            outcome: 'finished',
            targets: ['2605,3160@270 2603,3153@200', '2603,3162@270 2603,3151@270'],
            atOnce: true,
            reset: false,
            tiles: ['2607,3152', '2606,3152', '2605,3152', '2604,3153', '2603,3154', '2603,3155'],
        });
    });
});
