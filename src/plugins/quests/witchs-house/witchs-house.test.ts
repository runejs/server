// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { BALL_JOURNAL } from './journal';
import { QUEST_ID, Stage, ballVarps, goesFrom, isUnderWay } from './stages';

const playerAt = (progress: QuestKey) => {
    const quest = { questId: QUEST_ID, progress, complete: progress === 'complete', metadata: {} };
    const player = {
        getQuest: () => quest,
        setQuestProgress: (_: string, stage: QuestKey) => {
            quest.progress = stage;
        },
    } as unknown as Player;
    return { player, quest };
};

describe("Witch's House", () => {
    it("holds Lost City's varp 226", () => {
        const at = (progress: QuestKey) => {
            const { player, quest } = playerAt(progress);
            return ballVarps(quest as never, player);
        };
        expect(at(Stage.readDiary)).toEqual([{ varp: 226, value: 5 }]);
        expect(at('complete')).toEqual([{ varp: 226, value: 7 }]);
    });

    it('has a page of the journal for every stage', () => {
        const pages = BALL_JOURNAL as Record<string, string>;
        const stages = [...Object.values(Stage), 'complete' as const];
        for (const stage of stages) {
            expect(pages[stage]).toMatch(/\w/);
            expect(pages[stage]).not.toMatch(/undefined/);
        }
        expect(Object.keys(pages)).toHaveLength(stages.length);
    });

    it('sends back to the beginning only whom the diary has not helped', () => {
        const after = (progress: QuestKey) => {
            const { player, quest } = playerAt(progress);
            goesFrom(player, Stage.unlockedBackDoor, Stage.started);
            return quest.progress;
        };
        expect([Stage.unlockedBackDoor, Stage.readDiary, Stage.beatExperiment].map(after)).toEqual([1, 5, 6]);
    });

    it('is under way from the boy to his thanks', () => {
        expect([0, 1, 6, 'complete' as const].map(at => isUnderWay(playerAt(at).player))).toEqual([false, true, true, false]);
    });
});
