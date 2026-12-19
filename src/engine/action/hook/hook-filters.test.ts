import { PlayerQuest } from '@engine/config/quest-config';
import { advancedNumberHookFilter, questProgressOf, questStageMatches, questStageReached } from './hook-filters';

describe('action/hook hook filters', () => {
    describe('advancedNumberHookFilter', () => {
        describe('when expected is a number array', () => {
            const expected = [1, 2, 3];

            describe('when input is in the array', () => {
                const input = 2;

                test('should return true', () => {
                    const result = advancedNumberHookFilter(expected, input);

                    expect(result).toEqual(true);
                });
            });

            describe('when input is not in the array', () => {
                const input = 999;

                test('should return false', () => {
                    const result = advancedNumberHookFilter(expected, input);

                    expect(result).toEqual(false);
                });
            });
        });
    });
});

const playerWith = (quests: PlayerQuest[]) => ({ quests });

const quest = (progress: PlayerQuest['progress'], complete = false): PlayerQuest => {
    const playerQuest = new PlayerQuest('rs:test');
    playerQuest.progress = progress;
    playerQuest.complete = complete;
    return playerQuest;
};

describe("a player's progress in a quest, as hooks see it", () => {
    it('is 0 for a quest never started', () => {
        expect(questProgressOf(playerWith([]), 'rs:test')).toBe(0);
    });

    it('is the stage of a quest under way', () => {
        expect(questProgressOf(playerWith([quest(30)]), 'rs:test')).toBe(30);
    });

    it("is 'complete' for a completed quest, whatever stage was stored", () => {
        expect(questProgressOf(playerWith([quest(30, true)]), 'rs:test')).toBe('complete');
    });
});

describe('a hook gated on quest stages', () => {
    it('applies at its one stage and no other', () => {
        expect(questStageMatches(10, { stage: 10 })).toBe(true);
        expect(questStageMatches(20, { stage: 10 })).toBe(false);
    });

    it('applies at any of its stages: a range no longer falls through to the single-stage check', () => {
        expect(questStageMatches(3, { stages: [3, 4, 5] })).toBe(true);
        expect(questStageMatches(5, { stages: [3, 4, 5] })).toBe(true);
        expect(questStageMatches(6, { stages: [3, 4, 5] })).toBe(false);
    });

    it("can name 'complete' among its stages", () => {
        expect(questStageMatches('complete', { stages: [50, 'complete'] })).toBe(true);
    });

    it('applies to nobody when it names no stage', () => {
        expect(questStageMatches(0, {})).toBe(false);
    });
});

describe('whether a quest has reached a stage', () => {
    it('counts a completed quest as past every numbered stage', () => {
        expect(questStageReached('complete', 50)).toBe(true);
    });

    it('compares stages under way as numbers', () => {
        expect(questStageReached(50, 50)).toBe(true);
        expect(questStageReached(60, 50)).toBe(true);
        expect(questStageReached(40, 50)).toBe(false);
    });

    it("does not count a quest under way as 'complete'", () => {
        expect(questStageReached(100, 'complete')).toBe(false);
    });
});
