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

const journalAt = (progress: QuestKey, metadata: Record<string, unknown> = {}, position = { x: 2570, y: 3200, level: 0 }): string => {
    const entry = journalEntryFor(FIGHT_ARENA_JOURNAL, progress);
    return typeof entry === 'function'
        ? (entry(Object.assign(playerAt(progress, metadata).player, { position })) as string)
        : (entry ?? '');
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
        // Without a full stop, as on the page itself (Oltfw1gvWjQ, 0:02)
        expect(journalAt(Stage.notStarted)).toMatch(/<col=800000>level 137<\/col> enemy$/);
        expect(journalAt(Stage.givenKhaliBrew)).toContain('<str>After plying one of the guards with some Khali Brew');
        expect(journalAt(Stage.defeatedScorpion)).toContain('ordered\nme to fight his pet, <col=800000>Bouncer</col>.');
        expect(journalAt(Stage.defeatedGeneral)).toContain(
            '<str>General Khazard was a tough foe, but I eventually killed\nhim.</str>\nNow I should go and tell',
        );
    });

    it('names the scorpion alone until Bouncer is dead, then both in one line, as the films have it', () => {
        const alone = 'I was led to the Fight Arena';
        const both = 'I defeated a giant Scorpion and a monstrous dog';
        const says = (stage: number) => [journalAt(stage).includes(alone), journalAt(stage).includes(both)];
        expect(says(Stage.defeatedScorpion)).toEqual([true, false]);
        for (const stage of [Stage.defeatedBouncer, Stage.freedServils, Stage.defeatedGeneral]) {
            expect(says(stage)).toEqual([false, true]);
        }
    });

    it('lets a player still in the arena stay or run, and has one outside it run', () => {
        expect(journalAt(Stage.freedServils, {}, IN_THE_ARENA)).toContain('I can stay to fight him, or I can run\naway.');
        expect(journalAt(Stage.freedServils)).toContain('but I ran away.\nI should go and tell <col=800000>Lady Servil</col>');
    });

    it('ends the journal as the player ended the quest', () => {
        expect(journalAt('complete', { defeatedGeneral: false })).toBe(completeJournal(false));
        expect(completeJournal(false)).toContain(
            '<str>General Khazard agreed to release the Servils. He\nchallenged me to fight him, but I ran away.</str>',
        );
        expect(completeJournal(true)).toContain('<str>General Khazard was a tough foe, but I eventually killed\nhim.</str>');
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
            releaseScorpion(IN_THE_ARENA, { x: 2609, y: 3160 }),
            releaseBouncer({ x: 2585, y: 3168, level: 0 }, BOUNCER_CAGE),
        ];
        for (const cutscene of cutscenes) {
            expect({ id: cutscene.id, problems: cutsceneProblems(cutscene) }).toEqual({ id: cutscene.id, problems: [] });
            expect(cutscene.stage).toBe('shared');
        }
    });

    it('moves the camera as the films of 2006 and 2007 have it', () => {
        expect(cameraOf(ARENA_ENTER)).toEqual([
            { at: 0, camera: { moveTo: { x: 2605, y: 3160, height: 350 } } },
            { at: 0, camera: { lookAt: { x: 2603, y: 3153, height: 200 } } },
            { at: 1, camera: { moveTo: { x: 2603, y: 3162, height: 350 }, speed: { base: 1, scale: 10 } } },
            { at: 1, camera: { lookAt: { x: 2603, y: 3151, height: 270 }, speed: { base: 1, scale: 10 } } },
            { at: 7, camera: 'reset' },
        ]);
        expect(cameraOf(ogreAttacksJustin(IN_THE_ARENA, { x: 2607, y: 3165 }, true))).toEqual([
            { at: 0, camera: 'reset' },
            { at: 0, camera: { moveTo: { x: 2600, y: 3161, height: 400 } } },
            { at: 0, camera: { lookAt: { x: 2605, y: 3165, height: 200 } } },
            { at: 3, camera: { lookAt: { x: 2601, y: 3168, height: 50 }, speed: { base: 1, scale: 9 } } },
            { at: 11, camera: 'reset' },
        ]);
        expect(cameraOf(TO_THE_CELLS)).toEqual([
            { at: 0, camera: 'reset' },
            { at: 0, camera: { moveTo: { x: 2607, y: 3139, height: 700 } } },
            { at: 0, camera: { lookAt: { x: 2601, y: 3141, height: 0 } } },
            { at: 10, camera: 'reset' },
        ]);
        expect(cameraOf(releaseScorpion(IN_THE_ARENA, { x: 2608, y: 3159 }))).toEqual([
            { at: 0, camera: { moveTo: { x: 2596, y: 3159, height: 600 } } },
            { at: 0, camera: { lookAt: { x: 2607, y: 3159, height: 50 } } },
            { at: 0, camera: { moveTo: { x: 2601, y: 3159, height: 400 }, speed: { base: 2, scale: 6 } } },
            { at: 4, camera: 'reset' },
        ]);
        expect(cameraOf(releaseBouncer(IN_THE_ARENA, BOUNCER_CAGE)).map(step => step.at)).toEqual([0, 0, 0, 3]);
    });

    it('fetches the player from the cell in the ticks of the films of 2007 and 2013', () => {
        const says = OUT_TO_FIGHT.steps.flatMap(step => ('say' in step && step.say ? [[step.at, step.say]] : []));
        const heard = OUT_TO_FIGHT.steps.flatMap(step => ('sound' in step ? [step.at] : []));
        expect(says).toEqual([
            [9, 'Right you, move it.'],
            [35, 'Get out there!'],
        ]);
        // The cell's door, and twenty ticks on the arena's
        expect(heard).toEqual([15, 35]);
    });

    it('waits for the player to walk to the gate before Jeremy comes out, and for the ogre to walk to its own', () => {
        const opens = (cutscene: Cutscene) => cutscene.steps.find(step => 'object' in step)!.at;
        const beside = jeremySetFree({ x: 2617, y: 3168, level: 0 }, true);
        const away = jeremySetFree({ x: 2618, y: 3169, level: 0 }, true);
        expect([opens(beside), beside.length, opens(away), away.length]).toEqual([2, 7, 3, 8]);
        expect(away.player?.at).toEqual({ x: 2618, y: 3169, level: 0 });
        expect(away.steps[0]).toMatchObject({ at: 0, actor: 'player', walk: [{ x: 2617, y: 3168 }] });
        // From just inside its gate as Lost City's added one is, from beside it sooner, from outside later
        const ogreFrom = (x: number) => opens(ogreAttacksJustin(IN_THE_ARENA, { x, y: 3165 }, true));
        expect([2606, 2607, 2608].map(ogreFrom)).toEqual([3, 2, 1]);
        // Without him, nobody plays his part
        expect(Object.keys(jeremySetFree({ x: 2617, y: 3168, level: 0 }, false).actors ?? {})).toEqual([]);
    });

    it('has each creature walk to its gate, and out of it as the gate opens', () => {
        expect(outOfCage(SCORPION_CAGE)).toEqual({ x: 2605, y: 3159 });
        expect(outOfCage(BOUNCER_CAGE)).toEqual({ x: 2605, y: 3162 });
        const walks = (creatureAt: { x: number; y: number }) =>
            releaseScorpion(IN_THE_ARENA, creatureAt).steps.flatMap(step => ('actor' in step && step.walk ? [[step.at, step.walk]] : []));
        expect(walks({ x: 2609, y: 3160 })).toEqual([
            [0, [SCORPION_CAGE]],
            [3, [outOfCage(SCORPION_CAGE)]],
        ]);
        expect(walks(SCORPION_CAGE)).toEqual([[1, [outOfCage(SCORPION_CAGE)]]]);
    });
});
