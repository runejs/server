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
 * Camelot's courtyard, and Sir Mordred stepping forward at Keep Le Faye's gate and knocking the player back. The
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

    /**
     * Plays a cutscene to its end, saving a frame a tick with what it should show, and reading the client's cutscene
     * camera on the ticks asked for (and once more after the end, as `after`).
     */
    const play = async (
        cutscene: Cutscene,
        notes: Record<number, string>,
        recorder: FrameRecorder,
        cameraAt: number[] = [],
    ): Promise<{ outcome?: CutsceneOutcome; cameras: Record<string, CutsceneCameraView | null> }> => {
        const cameras: Record<string, CutsceneCameraView | null> = {};
        let clock = -1;
        const result: { outcome?: CutsceneOutcome } = {};
        playCutscene(owner(), cutscene, { onTick: tick => (clock = tick) }).then(outcome => (result.outcome = outcome));
        const last = (cutscene.length ?? 1) - 1;
        let shows = '';
        let previous = -1;
        for (let tick = 0; tick < 60 && result.outcome === undefined; tick++) {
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
            previous = clock;
            await recorder.capture(player, drawn, shows);
            if (cameraAt.includes(clock) && !(String(clock) in cameras)) {
                cameras[clock] = await player.cutsceneCamera();
            }
        }
        cameras.after = await player.cutsceneCamera();
        recorder.finish();
        return { outcome: result.outcome, cameras };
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
                0: 'the courtyard from the south-west, low; the hall door north of the fountain stands open',
                1: 'a knight in white armour comes out of the hall doorway, walking south',
                4: 'the camera turns slowly to follow the knight',
                7: 'the white knight stands just north of the fountain, swings his sword and shouts "The grails. All three. Now."',
                8: 'the player, south of the fountain, turns to face the knight',
            },
            new FrameRecorder('grail-false-knight-arrives', 'The Unholy Grail, act 2: the False Knight walks into the courtyard.'),
            [1, 6],
        );
        seen.knightOutcome = knightRun.outcome;
        seen.knightCameras = knightRun.cameras;
        seen.backInCamelot = { x: owner().position.x, y: owner().position.y };

        // Sir Mordred steps forward at Keep Le Faye's gate
        owner().teleport(new Position(2759, 3401, 0));
        await time.advance(4);
        const mordred = quest.cutscene('mordred_steps_forward')!;
        const mordredRun = await play(
            mordred,
            {
                0: "Keep Le Faye's west wall and large doors from the south-west; Morgan Le Faye stands west of the doors, Sir Mordred beside the doors, the player further west",
                1: 'Morgan turns to Mordred and calls "Mordred! We have a guest."',
                2: 'Mordred turns to face the player',
                3: 'Mordred walks west towards the player, past his mother',
                4: 'the camera eases round to follow him',
                8: 'Mordred, a tile from the player, says "Mother says you want the Grail."',
                9: 'Morgan turns to him: "Manners, darling."',
                10: 'Mordred swings his sword',
                11: 'the player is knocked two tiles west, still facing east; the camera shakes up and down',
                12: 'the camera pulls back and down towards the player',
            },
            new FrameRecorder('grail-mordred-steps-forward', 'The Unholy Grail, act 4: Sir Mordred steps forward at Keep Le Faye.'),
            [1, 12, 14],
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

    it('play Sir Mordred stepping forward, and leave the player where his blow knocked them', () => {
        expect(seen.mordredOutcome).toBe('finished');
        expect(seen.afterMordred).toEqual({ x: 2756, y: 3402 });
    });

    it("put the client's cutscene camera where the data says, shake it, and give the camera back after", () => {
        const knight = seen.knightCameras as Record<string, CutsceneCameraView | null>;
        expect(knight[1]).toMatchObject({
            active: true,
            moveTo: { x: 2753, y: 3493, heightAboveFloor: 650 },
            lookAt: { x: 2758, y: 3502, heightAboveFloor: 150 },
        });
        expect(knight[6]?.lookAt).toMatchObject({ x: 2758, y: 3500, heightAboveFloor: 150 });
        expect(knight.after?.active).toBe(false);

        const mordred = seen.mordredCameras as Record<string, CutsceneCameraView | null>;
        expect(mordred[1]).toMatchObject({
            active: true,
            moveTo: { x: 2755, y: 3396, heightAboveFloor: 700 },
            lookAt: { x: 2761, y: 3402, heightAboveFloor: 150 },
        });
        expect(mordred[12]?.shake).toEqual([{ channel: 'upDown', jitter: 2, amplitude: 8, frequency: 40 }]);
        expect(mordred[14]?.moveTo).toMatchObject({ x: 2752, y: 3398, heightAboveFloor: 550 });
        expect(mordred.after).toMatchObject({ active: false, shake: [] });
    });

    it('start his fight with Mordred outside the keep, where he reaches the player', () => {
        expect((seen.bossAt as { x: number }).x).toBeLessThan(KEEP_WEST_WALL);
        expect(seen.bossReached).toBe(true);
    });
});
