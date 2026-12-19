import { PlayerQuest } from '@engine/config/quest-config';
import { journalEntryFor, meetsQuestRequirement, questPointsFor } from './quest';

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

describe('a quest requirement', () => {
    const definitions = { 'rs:cooks_assistant': {}, 'rs:romeo_and_juliet': {} };
    const quest = (questId: string, progress: PlayerQuest['progress'], complete = false): PlayerQuest => {
        const playerQuest = new PlayerQuest(questId);
        playerQuest.progress = progress;
        playerQuest.complete = complete;
        return playerQuest;
    };

    it('is met by a completed quest, at any stage asked', () => {
        const quests = [quest('rs:cooks_assistant', 'complete', true)];
        expect(meetsQuestRequirement(quests, definitions, 'rs:cooks_assistant')).toBe(true);
        expect(meetsQuestRequirement(quests, definitions, 'rs:cooks_assistant', 50)).toBe(true);
    });

    it('is met by a quest under way only up to its stage', () => {
        const quests = [quest('rs:romeo_and_juliet', 30)];
        expect(meetsQuestRequirement(quests, definitions, 'rs:romeo_and_juliet', 30)).toBe(true);
        expect(meetsQuestRequirement(quests, definitions, 'rs:romeo_and_juliet', 40)).toBe(false);
        expect(meetsQuestRequirement(quests, definitions, 'rs:romeo_and_juliet')).toBe(false);
    });

    it('is never met by a quest this server does not define, even one a save says is complete', () => {
        const quests = [quest('rs:dragon_slayer', 'complete', true)];
        expect(meetsQuestRequirement(quests, definitions, 'rs:dragon_slayer')).toBe(false);
        expect(meetsQuestRequirement([], definitions, 'rs:dragon_slayer', 0)).toBe(false);
    });
});
