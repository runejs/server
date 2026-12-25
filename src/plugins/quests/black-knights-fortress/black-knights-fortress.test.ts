import { gameId } from '@engine/config/item-keys';
import { PlayerQuest } from '@engine/config/quest-config';
import { cutsceneProblems } from '@engine/world/actor/player/cutscene/problems';
import { journalEntryFor } from '@engine/world/actor/player/quest';
import { BLACK_KNIGHTS_FORTRESS_JOURNAL, notStartedJournal, startedJournal } from './journal';
import { cabbageScene, cabbageThrow } from './potion';
import {
    BRONZE_MED_HELM,
    CABBAGE,
    DRAYNOR_CABBAGE,
    IRON_CHAINBODY,
    QUEST_ID,
    Stage,
    blackKnightsFortressVarps,
    disguised,
    tilesApart,
} from './stages';

// The game names its sounds through the config the server loads at boot; here straight from Jagex's names for them
jest.mock('@engine/config/config-handler', () => {
    const { SoundNames } = jest.requireActual('@engine/config/sound-names');
    const names = SoundNames.load('data/config/registry/sound-names.json');
    return {
        ...jest.requireActual('@engine/config/config-handler'),
        soundId: (ref: string) => names.idOf(ref.replace(/^rs:sound\//, '')),
    };
});

const strip = (text: string): string => text.replace(/<[^>]+>/g, '');

describe("Black Knights' Fortress", () => {
    it("keeps 2004scape's spy stages, its 4 being the quest's completion", () => {
        expect(Stage).toEqual({ notStarted: 0, started: 1, heardPlan: 2, sabotaged: 3 });
    });

    it('lets in only a guard in the iron chainbody and bronze med helm', () => {
        const helm = gameId(BRONZE_MED_HELM);
        const chainbody = gameId(IRON_CHAINBODY);
        expect(disguised({ head: helm, torso: chainbody })).toBe(true);
        expect(disguised({ head: helm, torso: null })).toBe(false);
        expect(disguised({ head: null, torso: chainbody })).toBe(false);
        expect(disguised({ head: gameId('rs:iron_med_helm'), torso: chainbody })).toBe(false);
        expect(disguised({ head: helm, torso: gameId('rs:bronze_chainbody') })).toBe(false);
    });

    it('tells the ordinary cabbage from the Draynor Manor one by id', () => {
        expect([gameId(CABBAGE), gameId(DRAYNOR_CABBAGE)]).toEqual([1965, 1967]);
    });

    it('measures as RuneScript does, the most tiles apart on either axis', () => {
        expect(tilesApart({ x: 3016, y: 3512 }, { x: 3021, y: 3514 })).toBe(5);
    });

    it('strikes the quest points through in the first journal once the player has 12', () => {
        expect(strip(notStartedJournal(11))).toContain('I need a total of at least 12 Quest Points');
        expect(notStartedJournal(11)).not.toContain('<str>');
        expect(notStartedJournal(12)).toContain('<str>I have a total of at least 12 Quest Points</str>');
        expect(strip(notStartedJournal(12))).toContain('I can start this quest by speaking to Sir Amik Varze');
    });

    it('writes each stage’s journal, the disguise only after the guard', () => {
        const at = (stage: number | 'complete') =>
            strip(String(journalEntryFor(BLACK_KNIGHTS_FORTRESS_JOURNAL, stage))).replace(/\n/g, ' ');
        const asked = "Sir Amik Varze has asked me to investigate the Black\nKnights' Fortress which is located on Ice Mountain.";
        expect(strip(startedJournal(false))).toBe(asked);
        // Once a guard has turned the player away
        expect(strip(startedJournal(true))).toBe(`${asked}\nI need to disguise myself to gain entry to the Black\nKnights' Fortress.`);
        expect(at(Stage.heardPlan)).toContain('destroyed with a normal cabbage.');
        expect(String(journalEntryFor(BLACK_KNIGHTS_FORTRESS_JOURNAL, Stage.heardPlan))).toContain('<col=800000>cabbage.</col>');
        expect(at(Stage.sabotaged)).toContain(
            "Now that I have sabotaged the witch's potion, I can claim my reward from Sir Amik Varze in Falador Castle.",
        );
        const complete = at('complete');
        expect(complete).toContain('then claimed my reward for a job well done.');
        expect(complete).toContain('QUEST COMPLETE!');
        expect(complete.endsWith('Reward: 3 Quest Points 2500gp')).toBe(true);
    });

    it('shows the sabotaged cauldron by varbit 2494 from the sabotage on', () => {
        const cauldron = (progress: number | 'complete') => {
            const quest = new PlayerQuest(QUEST_ID);
            quest.progress = progress;
            quest.complete = progress === 'complete';
            return blackKnightsFortressVarps(quest, null as never);
        };
        expect(cauldron(Stage.heardPlan)).toEqual([{ varbit: 2494, value: 0 }]);
        expect(cauldron(Stage.sabotaged)).toEqual([{ varbit: 2494, value: 1 }]);
        expect(cauldron('complete')).toEqual([{ varbit: 2494, value: 1 }]);
    });

    it("plays the cabbage cutscene as OSRS recorded it (via OpenRune): the throw, then the scene's own camera", () => {
        const thrown = cabbageThrow({ x: 3031, y: 3508, level: 1 });
        const scene = cabbageScene();
        expect(cutsceneProblems(thrown)).toEqual([]);
        expect(cutsceneProblems(scene)).toEqual([]);
        expect(thrown.steps.flatMap(step => ('sound' in step ? [step.sound.id] : []))).toEqual([1420]);
        expect(scene.steps.some(step => 'camera' in step)).toBe(true);
        const lines = scene.steps.flatMap(step => ('dialogue' in step ? step.dialogue.map(line => line.text) : []));
        expect(lines[0]).toBe('Where has Greldo got to with that magic cabbage!');
        expect(lines[lines.length - 1]).toBe('Meow!');
        // bk_cabbage_hit, bk_cabbage_land and bk_cauldron_bubbles, as on the films of 2013; the cat makes no sound on them
        expect(scene.steps.flatMap(step => ('sound' in step ? [step.sound.id] : []))).toEqual([1414, 1416, 1415]);
    });
});
