// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { MONKS_FRIEND_JOURNAL } from './journal';
import { QUEST_ID, Stage, goesFrom, isDone, monkVarps, stageOf } from './stages';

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

describe("Monk's Friend", () => {
    it("holds Lost City's varp 30", () => {
        const at = (progress: QuestKey) => {
            const { player, quest } = playerAt(progress);
            return monkVarps(quest as never, player);
        };
        expect([at(Stage.looksForBlanket), at('complete')]).toEqual([[{ varp: 30, value: 10 }], [{ varp: 30, value: 80 }]]);
    });

    it('has a page of the journal for every stage', () => {
        const pages = MONKS_FRIEND_JOURNAL as Record<string, string>;
        const stages = [...Object.values(Stage), 'complete' as const];
        for (const stage of stages) {
            expect(pages[stage]).toMatch(/\w/);
            expect(pages[stage]).not.toMatch(/undefined/);
        }
        expect(Object.keys(pages)).toHaveLength(stages.length);
    });

    it('goes on from its own stage alone', () => {
        const after = (progress: QuestKey) => {
            const { player } = playerAt(progress);
            goesFrom(player, Stage.looksForBlanket, Stage.returnedBlanket);
            return stageOf(player);
        };
        expect([Stage.notStarted, Stage.looksForBlanket, Stage.findsWood].map(after)).toEqual([0, 20, 60]);
        expect(isDone(playerAt('complete').player)).toBe(true);
    });
});
