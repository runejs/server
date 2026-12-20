import { gameId } from '@engine/config/item-keys';
import { journalEntryFor } from '@engine/world/actor/player/quest';
import { BLACK_KNIGHTS_FORTRESS_JOURNAL, notStartedJournal } from './journal';
import { BRONZE_MED_HELM, CABBAGE, DRAYNOR_CABBAGE, IRON_CHAINBODY, Stage, disguised, tilesApart } from './stages';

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

    it('writes each stage’s journal as Lost City 377 has it', () => {
        const at = (stage: number | 'complete') => strip(String(journalEntryFor(BLACK_KNIGHTS_FORTRESS_JOURNAL, stage)));
        expect(at(Stage.started)).toBe(
            "Sir Amik Varze asked me to investigate the Black Knights' Fortress which is located on Ice Mountain.",
        );
        expect(at(Stage.heardPlan)).toContain('destroyed with a normal cabbage.');
        expect(String(journalEntryFor(BLACK_KNIGHTS_FORTRESS_JOURNAL, Stage.heardPlan))).toContain('<col=800000>cabbage.</col>');
        expect(at(Stage.sabotaged)).toContain("Now that I have sabotaged the witch's potion, I can claim my reward from Sir Amik Varze");
        const complete = at('complete');
        expect(complete).toContain('then claimed my reward for a job well done.');
        expect(complete).toContain('QUEST COMPLETE!');
        expect(complete.endsWith('Reward:\n3 Quest Points\n2500gp')).toBe(true);
    });
});
