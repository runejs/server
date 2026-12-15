import { type CutsceneOutcome, playCutscene } from '@engine/world/actor/player/cutscene/runner';
import type { Cutscene } from '@engine/world/actor/player/cutscene/schema';
import { Position } from '@engine/world/position';
import { startBossFight } from '@plugins/bosses/boss-fight';
import { configCatalog, loadDynamicQuests } from '../plugins/quests/dynamic/registry';
import type { DynamicQuest } from '../plugins/quests/dynamic/store';
import { validateQuest } from '../plugins/quests/dynamic/validate';
import { FrameRecorder } from './frames';
import type { CutsceneCameraView, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The Unholy Grail's cutscenes as the quest's data has them, played from canon: the white knight walking into
 * Camelot's courtyard, and Sir Mordred's first blow at Keep Le Faye's gate knocking the player back. The
 * client's cutscene camera goes where the data says, and comes back to the player after. With a world loaded
 * the validator checks their floor and objects too. After Mordred's cutscene his boss fight starts where it leaves the
 * player, and he must appear outside the keep, where he can reach them: the fight used to put him behind its locked
 * door. Frames of both cutscenes are saved for a frame review on RUNEJS_RECORD_FRAMES=1.
 */
describe('the Unholy Grail cutscenes', () => {
    const QUEST = 'dq:the_unholy_grail';
    const KEEP_WEST_WALL = 2764;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let quest: DynamicQuest;
    const seen: Record<string, unknown> = {};

    const owner = () => scene.world.findPlayer(scene.username)!;

    /** Ticks to capture in slices of a tick, and what a frame `cycles` client cycles into them should show. */
    interface Sliced {
        tick: number;
        ticks: number;
        slices: number;
        note: (cycles: number) => string;
    }

    /**
     * Plays a cutscene to its end, saving a frame a tick with what it should show, and reading the client's cutscene
     * camera on the ticks asked for (and once more after the end, as `after`).
     */
    const play = async (
        cutscene: Cutscene,
        notes: Record<number, string>,
        recorder: FrameRecorder,
        cameraAt: number[] = [],
        facingAt: number[] = [],
        sliced?: Sliced,
    ): Promise<{ outcome?: CutsceneOutcome; cameras: Record<string, CutsceneCameraView | null>; facing: Record<number, unknown> }> => {
        const cameras: Record<string, CutsceneCameraView | null> = {};
        const facing: Record<number, unknown> = {};
        let clock = -1;
        const result: { outcome?: CutsceneOutcome } = {};
        playCutscene(owner(), cutscene, { onTick: tick => (clock = tick) }).then(outcome => (result.outcome = outcome));
        const last = (cutscene.length ?? 1) - 1;
        let shows = '';
        let previous = -1;
        let slicedDone = false;
        for (let tick = 0; tick < 60 && result.outcome === undefined; tick++) {
            if (sliced && clock === sliced.tick && !slicedDone) {
                slicedDone = true;
                // Frames inside the ticks of a glide: the client interpolates it cycle by cycle
                for (let offset = 0; offset < sliced.ticks; offset++) {
                    const shown = sliced.tick + offset;
                    await time.advanceInSlices(sliced.slices, async slice => {
                        const loops = (slice * 30) / sliced.slices;
                        await recorder.capture(player, shown, `tick ${shown} +${loops} loops: ${sliced.note(offset * 30 + loops)}`);
                    });
                }
                // Ticks after the glide without a note of their own carry on from its last tick's
                shows = notes[sliced.tick + sliced.ticks - 1] ?? shows;
                previous = clock;
                continue;
            }
            await time.advance(1);
            // When the step returns the runner has already begun the next tick of its clock: the frame shows the one
            // before, whose steps the client has just drawn
            const drawn = clock - 1;
            if (drawn < 0) {
                shows = 'fading to black where the player stands, before the cutscene';
            } else if (clock === last && previous === last) {
                // The timeline is over: the closing fade, the stage closing, the fade back in
                shows = "the cutscene is over: fading to black, then back in on the player's own camera";
            } else {
                shows = notes[drawn] ?? shows;
            }
            const over = clock === last && previous === last;
            previous = clock;
            await recorder.capture(player, over ? last : drawn, shows);
            if (cameraAt.includes(clock) && !(String(clock) in cameras)) {
                cameras[clock] = await player.cutsceneCamera();
            }
            if (facingAt.includes(drawn) && !(String(drawn) in facing)) {
                facing[drawn] = (await player.look(0)).self.facing;
            }
        }
        cameras.after = await player.cutsceneCamera();
        recorder.finish();
        return { outcome: result.outcome, cameras, facing };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 74 });
        scene.placePlayer({ at: { x: 2758, y: 3494 }, skills: { attack: 60, strength: 60, defence: 60, hitpoints: 60 } });
        ({ player, time } = await scene.begin());

        quest = loadDynamicQuests().find(loaded => loaded.quest.id === QUEST)!.quest;
        seen.cutsceneErrors = validateQuest(quest, configCatalog)
            .filter(finding => finding.severity === 'error')
            .map(finding => `${finding.where}: ${finding.message}`);

        // The False Knight walks out of the hall
        const knight = quest.cutscene('false_knight_arrives')!;
        const knightRun = await play(
            knight,
            {
                0: 'the courtyard from the south-west, the player south of the fountain facing east; the hall door north of the fountain stands open',
                1: 'a knight in white armour comes out of the hall doorway, walking south',
                4: 'the camera turns down towards the ground between the knight and the player, easing out over a tick or two',
                7: 'the white knight stands just north of the fountain, swings his sword and shouts "The grails. All three. Now."',
                8: 'the player, south of the fountain, turns from the east to face the knight in the north',
            },
            new FrameRecorder('grail-false-knight-arrives', 'The Unholy Grail, act 2: the False Knight walks into the courtyard.'),
            [1, 6],
            [7, 8],
        );
        seen.knightOutcome = knightRun.outcome;
        seen.playerFacing = knightRun.facing;
        seen.knightCameras = knightRun.cameras;
        seen.backInCamelot = { x: owner().position.x, y: owner().position.y };

        // Sir Mordred strikes at Keep Le Faye's gate
        owner().teleport(new Position(2759, 3401, 0));
        await time.advance(4);
        const mordred = quest.cutscene('mordred_steps_forward')!;
        const mordredRun = await play(
            mordred,
            {
                0: "Keep Le Faye's west wall from the south-west; Sir Mordred stands a tile east of the player, Morgan Le Faye behind him by the doors",
                1: 'Mordred faces the player: "Mother says you want the Grail."',
                2: 'Morgan turns to watch her son',
                3: 'Mordred swings his sword',
                4: 'the player starts gliding two tiles west, still facing east, over two ticks; the camera shakes up and down',
                5: 'the player lands two tiles west, facing east',
                6: 'the camera pulls back and down towards the player',
                7: 'Mordred steps after the player, one tile from them',
            },
            new FrameRecorder('grail-mordred-steps-forward', 'The Unholy Grail, act 4: Sir Mordred strikes at Keep Le Faye.'),
            // Ticks 4 and 5 are captured in slices below; the camera is read before and after them
            [1, 7],
            [],
            {
                tick: 4,
                ticks: 2,
                slices: 3,
                note: cycles =>
                    cycles < 60
                        ? `mid-glide, about ${cycles / 10}/6 of the way west, facing east; the camera shakes`
                        : 'the glide is over: the player stands two tiles west, facing east',
            },
        );
        seen.mordredOutcome = mordredRun.outcome;
        seen.mordredCameras = mordredRun.cameras;
        seen.afterMordred = { x: owner().position.x, y: owner().position.y };

        // The boss fight starts where the cutscene left the player
        const starting = startBossFight(owner(), 'boss:sir_mordred');
        await time.advance(12);
        const fight = await starting;
        seen.bossAt = { x: fight.boss.position.x, y: fight.boss.position.y };
        let reached = false;
        for (let tick = 0; tick < 30 && !reached; tick++) {
            await time.advance(1);
            const away = Math.max(
                Math.abs(fight.boss.position.x - owner().position.x),
                Math.abs(fight.boss.position.y - owner().position.y),
            );
            reached = away <= 1;
        }
        seen.bossReached = reached;
        fight.arena.close();
        await time.advance(3);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('pass the validator with the world loaded: floor, objects, ids', () => {
        expect(seen.cutsceneErrors).toEqual([]);
    });

    it('play the False Knight walking into the courtyard, and put the player back', () => {
        expect(seen.knightOutcome).toBe('finished');
        expect(seen.backInCamelot).toEqual({ x: 2758, y: 3494 });
    });

    it('play Sir Mordred striking at the keep, and leave the player where his blow knocked them', () => {
        expect(seen.mordredOutcome).toBe('finished');
        expect(seen.afterMordred).toEqual({ x: 2756, y: 3402 });
    });

    it('turn the player to face the knight when the data says', () => {
        const facing = seen.playerFacing as Record<number, { type: string } | null>;
        expect(facing[7]).toBeNull();
        expect(facing[8]).toMatchObject({ type: 'npc' });
    });

    it("put the client's cutscene camera where the data says, shake it, and give the camera back after", () => {
        const knight = seen.knightCameras as Record<string, CutsceneCameraView | null>;
        expect(knight[1]).toMatchObject({
            active: true,
            moveTo: { x: 2753, y: 3493, heightAboveFloor: 720 },
            lookAt: { x: 2758, y: 3502, heightAboveFloor: 150 },
        });
        expect(knight[6]?.lookAt).toMatchObject({ x: 2758, y: 3499, heightAboveFloor: 120 });
        expect(knight.after?.active).toBe(false);

        const mordred = seen.mordredCameras as Record<string, CutsceneCameraView | null>;
        expect(mordred[1]).toMatchObject({
            active: true,
            moveTo: { x: 2755, y: 3397, heightAboveFloor: 650 },
            lookAt: { x: 2759, y: 3402, heightAboveFloor: 150 },
        });
        expect(mordred[7]?.shake).toEqual([{ channel: 'upDown', jitter: 2, amplitude: 40, frequency: 40 }]);
        expect(mordred[7]?.moveTo).toMatchObject({ x: 2752, y: 3398, heightAboveFloor: 550 });
        expect(mordred.after).toMatchObject({ active: false, shake: [] });
    });

    it('start his fight with Mordred outside the keep, where he reaches the player', () => {
        expect((seen.bossAt as { x: number }).x).toBeLessThan(KEEP_WEST_WALL);
        expect(seen.bossReached).toBe(true);
    });
});
