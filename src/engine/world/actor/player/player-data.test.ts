import { type PlayerSave, migrateSave } from './player-data';

/** A save as an older server wrote it: only the fields the migration reads matter. */
const saveWith = (questList: unknown[], savedMetadata: { [key: string]: unknown } = {}): PlayerSave =>
    ({ username: 'old', questList, savedMetadata }) as unknown as PlayerSave;

describe('loading a save from before the tutorial left the quest list', () => {
    it('moves the tutorial stage into the saved metadata and out of the quests', () => {
        const save = migrateSave(
            saveWith([{ questId: 'tyn:goblin_diplomacy', progress: 55, complete: false, metadata: {} }], { tutorialProgress: 0 }),
        );
        expect(save.savedMetadata.tutorialProgress).toBe(55);
        expect(save.questList).toEqual([]);
    });

    it('marks a completed tutorial complete', () => {
        const save = migrateSave(saveWith([{ questId: 'tyn:goblin_diplomacy', progress: 'complete', complete: true, metadata: {} }]));
        expect(save.savedMetadata.tutorialComplete).toBe(true);
    });

    it('keeps every real quest as it was', () => {
        const cook = { questId: 'rs:cooks_assistant', progress: 'complete', complete: true, metadata: { givenMilk: true } };
        const save = migrateSave(saveWith([{ questId: 'tyn:goblin_diplomacy', progress: 0, complete: false, metadata: {} }, cook]));
        expect(save.questList).toEqual([cook]);
    });

    it('has nobody come back looking like an NPC, as a server that stopped in a cutscene left them', () => {
        const save = migrateSave(saveWith([], { npcTransformation: 2626, tutorialComplete: true }));
        expect(save.savedMetadata).toEqual({ tutorialComplete: true });
    });

    it('leaves a current save alone', () => {
        const cook = { questId: 'rs:cooks_assistant', progress: 50, complete: false, metadata: {} };
        const save = migrateSave(saveWith([cook], { tutorialComplete: true }));
        expect(save.questList).toEqual([cook]);
        expect(save.savedMetadata).toEqual({ tutorialComplete: true });
    });
});
