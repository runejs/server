import { journalEntryFor } from '@engine/world/actor/player/quest';
import { searchOutcome } from './cupboard';
import { THE_KNIGHTS_SWORD_JOURNAL, materialsJournal, portraitJournal } from './journal';
import { Stage } from './stages';
import { materialsFor } from './thurgo';

describe("The Knight's Sword", () => {
    it("keeps 2004scape's squire varp for its stages", () => {
        expect(Stage).toEqual({
            notStarted: 0,
            started: 1,
            spokenReldo: 2,
            givenPie: 3,
            spokenThurgo: 4,
            lookingPortrait: 5,
            lookingBlurite: 6,
        });
    });

    it('has Thurgo make the sword from one blurite ore and two iron bars, and say what is missing', () => {
        expect(materialsFor(1, 2)).toBe('all');
        expect(materialsFor(3, 5)).toBe('all');
        expect(materialsFor(1, 1)).toBe('noBars');
        expect(materialsFor(0, 2)).toBe('noOre');
        expect(materialsFor(0, 1)).toBe('none');
    });

    it('keeps the portrait in the cupboard only from the squire’s telling, and out of reach with Vyvin beside the player', () => {
        // Before the squire tells of it: junk, Vyvin or no Vyvin
        expect(searchOutcome(false, true, false)).toBe('junk');
        expect(searchOutcome(false, false, false)).toBe('junk');
        expect(searchOutcome(true, true, false)).toBe('caught');
        // Vyvin stops a search whether or not the portrait is already the player's
        expect(searchOutcome(true, true, true)).toBe('caught');
        expect(searchOutcome(true, false, false)).toBe('portrait');
        // One portrait at a time, carried or banked
        expect(searchOutcome(true, false, true)).toBe('junk');
    });

    it('writes the portrait and blurite stages by what the player holds', () => {
        expect(portraitJournal(false)).toContain('The Squire told me about a <col=800000>portrait</col>');
        expect(portraitJournal(true)).toContain("I now have a picture of the <col=800000>Knight's Sword</col>");
        expect(materialsJournal(false)).toContain('<col=800000>two Iron Bars</col>');
        expect(materialsJournal(true)).toContain("<str>Thurgo has now smithed me a replica of Sir Vyvin's sword.</str>");
        expect(materialsJournal(true)).not.toContain('two Iron Bars');
    });

    it('has a journal entry for every stage and for the quest complete', () => {
        for (const stage of [...Object.values(Stage), 'complete' as const]) {
            expect(journalEntryFor(THE_KNIGHTS_SWORD_JOURNAL, stage)).toBeDefined();
        }
        expect(THE_KNIGHTS_SWORD_JOURNAL.complete).toContain('QUEST COMPLETE!');
        expect(THE_KNIGHTS_SWORD_JOURNAL[Stage.started]).toContain('<col=800000>Reldo</col>');
    });
});
