import type { QuestKey } from '@engine/config/quest-config';
import { cutsceneProblems } from '@engine/world/actor/player/cutscene/problems';
import type { Cutscene } from '@engine/world/actor/player/cutscene/schema';
import type { Player } from '@engine/world/actor/player/player';
import { journalEntryFor } from '@engine/world/actor/player/quest';
import { Position } from '@engine/world/position';
import {
    ARENA_ENTER,
    BOUNCER_CAGE,
    OUT_TO_FIGHT,
    SCORPION_CAGE,
    TO_THE_CELLS,
    jeremySetFree,
    ogreAttacksJustin,
    outOfCage,
    releaseBouncer,
    releaseScorpion,
} from './cutscenes';
import { FIGHT_ARENA_JOURNAL, completeJournal } from './journal';
import { KHAZARD_ARMOUR, KHAZARD_HELMET, Stage, completeQuest, inArena, stageOf, wearsKhazardArmour } from './stages';

/** A player at a stage, as far as the quest's helpers look, wearing the items given. */
const playerAt = (progress: QuestKey, metadata: Record<string, unknown> = {}, worn: string[] = []) => {
    const quest = { progress, complete: progress === 'complete', metadata };
    return {
        quest,
        player: {
            getQuest: () => quest,
            setQuestProgress: (_id: string, stage: QuestKey) => {
                quest.progress = stage;
                quest.complete = stage === 'complete';
            },
            isItemEquipped: (key: string) => worn.includes(key),
        } as unknown as Player,
    };
};

const journalAt = (progress: QuestKey, metadata: Record<string, unknown> = {}): string => {
    const entry = journalEntryFor(FIGHT_ARENA_JOURNAL, progress);
    return typeof entry === 'function' ? (entry(playerAt(progress, metadata).player) as string) : (entry ?? '');
};

/** The camera steps of a cutscene, by tick, as RuneScript's calls would read them. */
const cameraOf = (cutscene: Cutscene) => cutscene.steps.filter(step => 'camera' in step);

const IN_THE_ARENA = { x: 2603, y: 3155, level: 0 };

describe('Fight Arena', () => {
    it("keeps Lost City 377's stages", () => {
        expect(Stage).toEqual({
            notStarted: 0,
            started: 1,
            obtainedArmour: 2,
            spokenDrunkGuard: 3,
            givenKhaliBrew: 5,
            enteredOgreFight: 6,
            defeatedOgre: 8,
            sentToJail: 9,
            defeatedScorpion: 10,
            defeatedBouncer: 11,
            freedServils: 12,
            defeatedGeneral: 13,
            complete: 14,
            completeDefeatedGeneral: 15,
        });
    });

    it('completes at 14 for a player who ran from the General and at 15 for one who killed him, as 377 adds two', () => {
        const ran = playerAt(Stage.freedServils);
        completeQuest(ran.player);
        expect([ran.quest.progress, stageOf(ran.player)]).toEqual(['complete', Stage.complete]);

        const killed = playerAt(Stage.defeatedGeneral);
        completeQuest(killed.player);
        expect([killed.quest.progress, stageOf(killed.player)]).toEqual(['complete', Stage.completeDefeatedGeneral]);
    });

    it('takes both pieces of the uniform for a disguise', () => {
        expect(wearsKhazardArmour(playerAt(Stage.obtainedArmour, {}, [KHAZARD_HELMET]).player)).toBe(false);
        expect(wearsKhazardArmour(playerAt(Stage.obtainedArmour, {}, [KHAZARD_HELMET, KHAZARD_ARMOUR]).player)).toBe(true);
    });

    it("counts the arena floor as 377's zone", () => {
        expect(inArena(new Position(2581, 3151, 0))).toBe(true);
        expect(inArena(new Position(2606, 3171, 0))).toBe(true);
        expect(inArena(new Position(2607, 3152, 0))).toBe(false);
        expect(inArena(new Position(2603, 3155, 1))).toBe(false);
    });

    it('has a journal entry for every stage, each striking through what came before', () => {
        for (const stage of Object.values(Stage).filter(stage => stage < Stage.complete)) {
            expect(journalAt(stage)).not.toBe('');
        }
        expect(journalAt(Stage.notStarted)).toContain('<col=800000>level 137</col>');
        expect(journalAt(Stage.givenKhaliBrew)).toContain('<str>After plying one of the guards with some Khali Brew');
        expect(journalAt(Stage.defeatedScorpion)).toContain('ordered me to fight his pet, <col=800000>Bouncer</col>.');
        expect(journalAt(Stage.freedServils)).toContain('but I ran away.');
        expect(journalAt(Stage.defeatedGeneral)).toContain('<str>General Khazard was a tough foe, but I eventually killed him.</str>');
    });

    it('ends the journal as the player ended the quest', () => {
        expect(journalAt('complete', { defeatedGeneral: false })).toBe(completeJournal(false));
        expect(completeJournal(false)).toContain(
            '<str>General Khazard agreed to release the Servils. He challenged me to fight him, but I ran away.</str>',
        );
        expect(completeJournal(true)).toContain('<str>General Khazard was a tough foe, but I eventually killed him.</str>');
        expect(completeJournal(true)).toMatch(/QUEST COMPLETE!<\/col>$/);
    });

    it('builds every cutscene without a problem, wherever in the arena the player stands', () => {
        const cutscenes = [
            ARENA_ENTER,
            TO_THE_CELLS,
            OUT_TO_FIGHT,
            jeremySetFree({ x: 2617, y: 3168, level: 0 }, true),
            jeremySetFree({ x: 2617, y: 3169, level: 0 }, true),
            jeremySetFree({ x: 2619, y: 3165, level: 0 }, false),
            ogreAttacksJustin(IN_THE_ARENA, { x: 2607, y: 3165 }, true),
            ogreAttacksJustin(IN_THE_ARENA, { x: 2609, y: 3166 }, false),
            releaseScorpion(IN_THE_ARENA),
            releaseBouncer({ x: 2585, y: 3168, level: 0 }),
        ];
        for (const cutscene of cutscenes) {
            expect({ id: cutscene.id, problems: cutsceneProblems(cutscene) }).toEqual({ id: cutscene.id, problems: [] });
            expect(cutscene.stage).toBe('shared');
        }
    });

    it("keeps Lost City's camera numbers: arena_enter's as the camera bridge plays them", () => {
        expect(cameraOf(ARENA_ENTER)).toEqual([
            { at: 0, camera: { moveTo: { x: 2605, y: 3160, height: 270 } } },
            { at: 0, camera: { lookAt: { x: 2603, y: 3153, height: 200 } } },
            { at: 2, camera: { moveTo: { x: 2603, y: 3162, height: 270 }, speed: { base: 1, scale: 1 } } },
            { at: 2, camera: { lookAt: { x: 2603, y: 3151, height: 270 }, speed: { base: 1, scale: 1 } } },
            { at: 4, camera: 'reset' },
            { at: 4, camera: { moveTo: { x: 2603, y: 3162, height: 270 }, speed: { base: 2, scale: 1 } } },
            { at: 4, camera: { lookAt: { x: 2603, y: 3151, height: 270 }, speed: { base: 2, scale: 1 } } },
            { at: 9, camera: 'reset' },
        ]);
        expect(cameraOf(releaseScorpion(IN_THE_ARENA))).toEqual([
            { at: 0, camera: { moveTo: { x: 2595, y: 3159, height: 700 } } },
            { at: 0, camera: { lookAt: { x: 2607, y: 3159, height: 100 } } },
            { at: 0, camera: { moveTo: { x: 2601, y: 3159, height: 450 }, speed: { base: 4, scale: 2 } } },
            { at: 5, camera: 'reset' },
        ]);
        expect(cameraOf(releaseBouncer(IN_THE_ARENA)).map(step => step.at)).toEqual([0, 0, 0, 6]);
    });

    it('waits for the player to walk to the gate before Jeremy comes out, and for the ogre to walk to its own', () => {
        const opens = (cutscene: Cutscene) => cutscene.steps.find(step => 'object' in step)!.at;
        const beside = jeremySetFree({ x: 2617, y: 3168, level: 0 }, true);
        const away = jeremySetFree({ x: 2618, y: 3169, level: 0 }, true);
        expect([opens(beside), beside.length, opens(away), away.length]).toEqual([2, 10, 3, 11]);
        expect(away.player?.at).toEqual({ x: 2618, y: 3169, level: 0 });
        expect(away.steps[0]).toMatchObject({ at: 0, actor: 'player', walk: [{ x: 2617, y: 3168 }] });
        // From just inside its gate as Lost City's added one is, from beside it sooner, from outside later
        const ogreFrom = (x: number) => opens(ogreAttacksJustin(IN_THE_ARENA, { x, y: 3165 }, true));
        expect([2606, 2607, 2608].map(ogreFrom)).toEqual([3, 2, 1]);
        // Without him, nobody plays his part
        expect(Object.keys(jeremySetFree({ x: 2617, y: 3168, level: 0 }, false).actors ?? {})).toEqual([]);
    });

    it('lets each creature out of its cage onto the tile west of it, where its fight starts', () => {
        expect(outOfCage(SCORPION_CAGE)).toEqual({ x: 2606, y: 3159 });
        expect(outOfCage(BOUNCER_CAGE)).toEqual({ x: 2606, y: 3162 });
        const scorpionOut = releaseScorpion(IN_THE_ARENA).steps.find(step => 'actor' in step && step.teleport);
        expect(scorpionOut).toMatchObject({ at: 3, actor: 'creature', teleport: outOfCage(SCORPION_CAGE) });
    });
});
