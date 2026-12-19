import { PlayerQuest } from '@engine/config/quest-config';
import { journalEntryFor, questPointsFor } from './quest';

describe('quest points', () => {
    const definitions = { 'rs:cooks_assistant': { points: 1 }, 'rs:dragon_slayer': { points: 2 } };

    const quest = (questId: string, complete: boolean): PlayerQuest => {
        const playerQuest = new PlayerQuest(questId);
        playerQuest.complete = complete;
        return playerQuest;
    };

    describe('with one completed one-point quest', () => {
        it('is one, not the points counted twice', () => {
            expect(questPointsFor([quest('rs:cooks_assistant', true)], definitions)).toBe(1);
        });
    });

    describe('with a quest still in progress', () => {
        it('counts nothing for it', () => {
            expect(questPointsFor([quest('rs:cooks_assistant', true), quest('rs:dragon_slayer', false)], definitions)).toBe(1);
        });
    });

    describe('with a completed quest the loaded plugins do not define', () => {
        it('ignores it', () => {
            expect(questPointsFor([quest('rs:forgotten', true)], definitions)).toBe(0);
        });
    });

    describe('with no quests at all', () => {
        it('is zero', () => {
            expect(questPointsFor([], definitions)).toBe(0);
        });
    });
});

describe('the journal entry for a stage', () => {
    const journal = { 0: 'not started', 10: 'started', 50: 'nearly there', complete: 'done' };

    it("is the stage's own entry when it has one", () => {
        expect(journalEntryFor(journal, 10)).toBe('started');
    });

    it('falls back to the nearest stage below one without an entry', () => {
        expect(journalEntryFor(journal, 37)).toBe('started');
        expect(journalEntryFor(journal, 99)).toBe('nearly there');
    });

    it("is the 'complete' entry once the quest is complete", () => {
        expect(journalEntryFor(journal, 'complete')).toBe('done');
    });

    it('is nothing below the first entry', () => {
        expect(journalEntryFor({ 10: 'started' }, 5)).toBeUndefined();
    });
});
