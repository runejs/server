import { activeWorld } from '@engine/world';
import { type CutsceneOutcome, playCutscene } from '@engine/world/actor/player/cutscene/runner';
import { Cutscene } from '@engine/world/actor/player/cutscene/schema';
import { loadPlayerSave, savePlayerData } from '@engine/world/actor/player/player-data';
import { Position } from '@engine/world/position';
import { queueHit } from '@plugins/combat/core/hits';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Cutscenes cut short: the player dies in one, a teleport takes them out of another's stage, and they log out of a
 * third that had moved them. Each time the cutscene stops, its actors go, the player is free and has their own view
 * back, and they are where the interruption put them: the respawn, the teleport's tile, or, saved on logout, where
 * they stood before the cutscene began.
 */
describe('a cutscene cut short', () => {
    const START = { x: 2758, y: 3494 };
    const KNIGHT = 'rs:white_knight';
    const AWAY = new Position(2757, 3478, 0);
    const CUT_OFF = 'Nobody reads this to its end.';

    const long = (id: string, stage: Cutscene['stage'], playerAt: { x: number; y: number; level?: number }) =>
        Cutscene.parse({
            id,
            stage,
            player: { at: playerAt },
            actors: { knight: { npc: KNIGHT, at: { x: 2758, y: 3501 }, face: 'SOUTH' } },
            steps: [
                { at: 0, camera: { moveTo: { x: 2754, y: 3495, height: 700 }, lookAt: { x: 2758, y: 3501, height: 150 } } },
                { at: 0, minimap: 'black' },
                { at: 0, tabs: 'hidden' },
                { at: 2, actor: 'knight', say: 'Wait here.' },
                { at: 4, dialogue: [{ who: 'text', text: CUT_OFF }] },
            ],
            length: 60,
        });

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const seen: Record<string, Record<string, unknown>> = { death: {}, teleport: {}, logout: {} };

    /** Whether the line is on the client's screen. */
    const lineShown = async () => JSON.stringify((await player.interfaces()).widgets).includes(CUT_OFF);

    const knightsOnStage = () => activeWorld.npcList.filter(npc => npc && npc.key === KNIGHT).length;

    /** Starts a cutscene and advances until its clock reaches the tick. */
    const startAndReach = async (cutscene: Cutscene, tick: number) => {
        const owner = scene.world.findPlayer(scene.username)!;
        let clock = -1;
        const result: { outcome?: CutsceneOutcome } = {};
        playCutscene(owner, cutscene, { onTick: at => (clock = at) }).then(outcome => (result.outcome = outcome));
        for (let guard = 0; clock < tick && guard < 30; guard++) {
            await time.advance(1);
        }
        return result;
    };

    const afterwards = async (record: Record<string, unknown>, result: { outcome?: CutsceneOutcome }) => {
        const owner = scene.world.findPlayer(scene.username)!;
        record.outcome = result.outcome;
        record.held = owner.lock.locked;
        record.knights = knightsOnStage();
        record.cameraAway = owner.camera.active;
        record.overlay = (await player.look(0)).interfaces.walkable;
        record.at = { x: owner.position.x, y: owner.position.y };
        record.lineAfter = await lineShown();
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 72 });
        scene.placePlayer({ at: START });
        ({ player, time } = await scene.begin());
        const owner = () => scene.world.findPlayer(scene.username)!;

        // Death: the respawn of a death in an arena brings the player back where it opened
        const dying = await startAndReach(long('harness_death', { around: { x: 2758, y: 3500 } }, { x: 2760, y: 3500 }), 4);
        seen.death.knightsDuring = knightsOnStage();
        await time.advance(1);
        seen.death.lineDuring = await lineShown();
        queueHit(owner(), { source: null, damage: 200, kind: 'hit', delay: 0 });
        await time.advance(14);
        await afterwards(seen.death, dying);

        // A teleport someone else makes takes the player off the stage, which ends the cutscene
        const teleported = await startAndReach(long('harness_teleport', { around: { x: 2758, y: 3500 } }, { x: 2760, y: 3500 }), 4);
        await time.advance(1);
        seen.teleport.lineDuring = await lineShown();
        owner().teleport(AWAY);
        await time.advance(4);
        await afterwards(seen.teleport, teleported);

        await player.walkTo(START.x, START.y);
        owner().teleport(new Position(START.x, START.y, 0));
        await time.advance(3);

        // Logging out of a shared-stage cutscene that moved the player saves them where they stood before it
        const loggingOut = await startAndReach(long('harness_logout', 'shared', { x: 2760, y: 3500, level: 0 }), 4);
        seen.logout.movedTo = { x: owner().position.x, y: owner().position.y };
        seen.logout.knightsDuring = knightsOnStage();
        // A save of the minute, after which the server might stop
        savePlayerData(owner());
        seen.logout.savedMeanwhile = loadPlayerSave(scene.username)!.position;
        const leaving = owner();
        leaving.logout();
        seen.logout.savedAt = { x: leaving.position.x, y: leaving.position.y };
        seen.logout.held = leaving.lock.locked;
        // The runner finishes its clean-up in the ticks after
        await time.advance(2).catch(() => undefined);
        seen.logout.outcome = loggingOut.outcome;
        seen.logout.knights = knightsOnStage();
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('stops when the player dies, and lets the respawn take them', () => {
        expect(seen.death.knightsDuring).toBe(1);
        expect(seen.death).toMatchObject({ outcome: 'aborted', held: false, knights: 0, cameraAway: false, overlay: null, at: START });
    });

    it('stops when a teleport takes the player off its stage, and leaves them where it took them', () => {
        expect(seen.teleport).toMatchObject({
            outcome: 'aborted',
            held: false,
            knights: 0,
            cameraAway: false,
            overlay: null,
            at: { x: AWAY.x, y: AWAY.y },
        });
    });

    it('takes the line it was cut off in from the screen', () => {
        expect([seen.death.lineDuring, seen.death.lineAfter]).toEqual([true, false]);
        expect([seen.teleport.lineDuring, seen.teleport.lineAfter]).toEqual([true, false]);
    });

    it('stops when the player logs out, saving them where they stood before it', () => {
        expect(seen.logout.movedTo).toEqual({ x: 2760, y: 3500 });
        expect(seen.logout.knightsDuring).toBe(1);
        expect(seen.logout.savedAt).toEqual(START);
        expect(seen.logout.savedMeanwhile).toMatchObject(START);
        expect(seen.logout.held).toBe(false);
        expect(seen.logout.outcome).toBe('aborted');
        expect(seen.logout.knights).toBe(0);
    });
});
