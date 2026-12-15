import { type CutsceneOutcome, playCutscene } from '@engine/world/actor/player/cutscene/runner';
import type { Cutscene } from '@engine/world/actor/player/cutscene/schema';
import { Position } from '@engine/world/position';
import { startBossFight } from '@plugins/bosses/boss-fight';
import { configCatalog, loadDynamicQuests } from '../plugins/quests/dynamic/registry';
import type { DynamicQuest } from '../plugins/quests/dynamic/store';
import { validateQuest } from '../plugins/quests/dynamic/validate';
import { FrameRecorder } from './frames';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The Unholy Grail's cutscenes as the quest's data has them, played from canon: the white knight walking into
 * Camelot's courtyard, and Sir Mordred stepping out of Keep Le Faye and knocking the player back. With a world loaded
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

    /** Plays a cutscene to its end, saving a frame a tick with what it should show. */
    const play = async (cutscene: Cutscene, notes: Record<number, string>, recorder: FrameRecorder) => {
        let clock = -1;
        const result: { outcome?: CutsceneOutcome } = {};
        playCutscene(owner(), cutscene, { onTick: tick => (clock = tick) }).then(outcome => (result.outcome = outcome));
        let shows = 'fading to black where the player stands';
        for (let tick = 0; tick < 60 && result.outcome === undefined; tick++) {
            await time.advance(1);
            shows =
                notes[clock] ??
                (clock >= 0 && clock < (cutscene.length ?? 0) ? shows : "fading out, then back in with the player's own camera");
            await recorder.capture(player, clock, shows);
        }
        recorder.finish();
        return result.outcome;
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
        seen.knightOutcome = await play(
            knight,
            {
                0: 'the courtyard from the south-west, low; the hall door north of the fountain stands open',
                1: 'a knight in white armour comes out of the hall doorway, walking south',
                4: 'the camera turns slowly to follow the knight',
                7: 'the white knight stands just north of the fountain, swings his sword and shouts "The grails. All three. Now."',
                8: 'the player, south of the fountain, turns to face the knight',
            },
            new FrameRecorder('grail-false-knight-arrives', 'The Unholy Grail, act 2: the False Knight walks into the courtyard.'),
        );
        seen.backInCamelot = { x: owner().position.x, y: owner().position.y };

        // Sir Mordred steps out of Keep Le Faye
        owner().teleport(new Position(2761, 3402, 0));
        await time.advance(4);
        const mordred = quest.cutscene('mordred_steps_out')!;
        seen.mordredOutcome = await play(
            mordred,
            {
                0: "Keep Le Faye's west wall from the south-west; Morgan Le Faye stands by the large doors, the player west of her",
                1: 'Morgan turns to the doors and calls "Mordred! We have a guest."',
                3: 'one of the large doors is gone; Sir Mordred walks out of the keep, west towards the player',
                4: 'the camera eases round to follow him',
                9: 'Mordred, outside the doors, faces the player: "Mother says you want the Grail."',
                10: 'Morgan turns to him: "Manners, darling."',
                11: 'Mordred swings his sword',
                12: 'the player is knocked two tiles west, still facing east; the camera shakes',
                13: 'the camera pulls back and down towards the player',
            },
            new FrameRecorder('grail-mordred-steps-out', 'The Unholy Grail, act 4: Sir Mordred steps out of Keep Le Faye.'),
        );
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

    it("play Sir Mordred stepping out of the keep, and leave the player at the keep's gate", () => {
        expect(seen.mordredOutcome).toBe('finished');
        expect(seen.afterMordred).toEqual({ x: 2759, y: 3402 });
    });

    it('start his fight with Mordred outside the keep, where he reaches the player', () => {
        expect((seen.bossAt as { x: number }).x).toBeLessThan(KEEP_WEST_WALL);
        expect(seen.bossReached).toBe(true);
    });
});
