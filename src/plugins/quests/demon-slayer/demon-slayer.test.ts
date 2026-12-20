import { PlayerQuest } from '@engine/config/quest-config';
import { journalEntryFor } from '@engine/world/actor/player/quest';
import { incantationText } from './aris';
import { DEMON_SLAYER_JOURNAL, keyHuntJournal } from './journal';
import { keysReport } from './prysin';
import { BONES_NEEDED, DrainKey, QUEST_ID, Stage, bonesStillNeeded, drainKeyOf, handOverBones, huntingKeys } from './stages';

const none = { drain: false, rovin: false, traiborn: false };
const all = { drain: true, rovin: true, traiborn: true };

/** A player who owns (carries or banks) only the keys named. */
const playerOwning = (...keys: string[]) =>
    ({
        inventory: { has: (key: string) => keys.includes(key) },
        bank: { has: () => false },
    }) as never;

const questAt = (progress: number | 'complete', metadata: Record<string, unknown> = {}): PlayerQuest => {
    const quest = new PlayerQuest(QUEST_ID);
    quest.progress = progress;
    quest.complete = progress === 'complete';
    Object.assign(quest.metadata, metadata);
    return quest;
};

describe("Demon Slayer's stages", () => {
    it("count Traiborn's 25 bones one stage each, from 3 to 28", () => {
        expect(BONES_NEEDED).toBe(25);
        expect(bonesStillNeeded(Stage.findBones)).toBe(25);
        expect(bonesStillNeeded(Stage.findBones + 24)).toBe(1);
    });

    it('take no more bones than Traiborn still needs, in batches', () => {
        expect(handOverBones(Stage.findBones, 10)).toEqual({ taken: 10, stage: 13 });
        expect(handOverBones(13, 10)).toEqual({ taken: 10, stage: 23 });
        expect(handOverBones(23, 10)).toEqual({ taken: 5, stage: Stage.gotTraibornKey });
    });

    it('hunt keys from Prysin naming them until Silverlight', () => {
        expect([0, 1, 2, 3, 28, 29, 'complete'].map(stage => huntingKeys(stage as number))).toEqual([
            false,
            false,
            true,
            true,
            true,
            false,
            false,
        ]);
    });
});

describe("Prysin's key in the drain", () => {
    it('is in the drain until washed down, in the sewer until taken, and gone once the player has it', () => {
        const nobody = playerOwning();
        expect(drainKeyOf(questAt(Stage.notStarted), nobody)).toBe(DrainKey.inDrain);
        expect(drainKeyOf(questAt(Stage.keyHunt), nobody)).toBe(DrainKey.inDrain);
        expect(drainKeyOf(questAt(Stage.keyHunt, { keyWashed: true }), nobody)).toBe(DrainKey.inSewer);
        expect(drainKeyOf(questAt(Stage.keyHunt), playerOwning('rs:silverlight_key:2401'))).toBe(DrainKey.taken);
        expect(drainKeyOf(questAt(Stage.silverlight), nobody)).toBe(DrainKey.taken);
        expect(drainKeyOf(questAt('complete'), nobody)).toBe(DrainKey.taken);
    });
});

describe("Demon Slayer's journal", () => {
    it('lists the keys still to find, and how many bones Traiborn wants', () => {
        const text = keyHuntJournal({ carried: none, owned: { ...none, rovin: true }, bonesNeeded: 12 });
        expect(text).toContain('<str>I have the 2nd Key with me.</str>');
        expect(text).toContain('was dropped down the palace kitchen drains.');
        expect(text).toContain('<col=800000>12</col> more');
    });

    it('sends the player back to Prysin with all three keys', () => {
        expect(keyHuntJournal({ carried: all, owned: all, bonesNeeded: null })).toContain('<col=800000>all 3 keys</col>');
    });

    it('has an entry for every stage', () => {
        for (const stage of [0, 1, 2, 3, 15, 28, 29, 'complete'] as const) {
            expect(journalEntryFor(DEMON_SLAYER_JOURNAL, stage)).toBeDefined();
        }
        expect(journalEntryFor(DEMON_SLAYER_JOURNAL, 'complete')).toContain('QUEST COMPLETE!');
    });
});

describe("Demon Slayer's lines", () => {
    it("has Aris say the player's own incantation a word at a time", () => {
        expect(incantationText(['Purchai', 'Aber', 'Gabindo', 'Carlem', 'Camerinthum'])).toBe(
            'Purchai... Aber... Gabindo... Carlem... Camerinthum',
        );
    });

    it('has the player tell Prysin which keys they have', () => {
        expect(keysReport(none)).toBe(`I haven't found any of them yet.`);
        expect(keysReport({ ...none, rovin: true })).toBe(`I've got the key from Captain Rovin.`);
        expect(keysReport({ ...none, traiborn: true, drain: true })).toBe(
            `I've got the key from Wizard Traiborn and the one that you dropped down the drain.`,
        );
    });
});
