// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { guardsTheStaff } from './guardians';
import { IKOV_JOURNAL } from './journal';
import { mayAttackLucien } from './lucien';
import { ARMADYLS_PENDANT, DONE, QUEST_ID, STAFF, Stage, completes, ikovVarps, stageOf } from './stages';

const playerAt = (progress: QuestKey, { holds = '', wears = '', metadata = {} } = {}) => {
    const quest = { questId: QUEST_ID, progress, complete: progress === 'complete', metadata: { ...metadata } as Record<string, unknown> };
    const player = {
        quests: [quest],
        getQuest: () => quest,
        setQuestProgress: (_: string, stage: QuestKey) => {
            quest.progress = stage;
            quest.complete = stage === 'complete';
        },
        inventory: { has: (key: string) => key === holds },
        bank: { has: () => false },
        isItemEquipped: (key: string) => key === wears,
    } as unknown as Player;
    return { player, quest };
};
const pageOf = (progress: QuestKey, has: Parameters<typeof playerAt>[1] = {}): string => {
    const page = IKOV_JOURNAL[progress]!;
    return typeof page === 'function' ? (page(playerAt(progress, has).player) as string) : page;
};

describe('Temple of Ikov', () => {
    it("holds Lost City's varp 26, done for the one or for the other", () => {
        const varps = (side: keyof typeof DONE) => {
            const { player, quest } = playerAt(Stage.crossedLava);
            const before = ikovVarps(quest as never, player);
            completes(player, side);
            // Once is enough
            completes(player, side === 'forLucien' ? 'forArmadyl' : 'forLucien');
            return [...before, ...ikovVarps(quest as never, player), stageOf(player)];
        };
        expect(varps('forArmadyl')).toEqual([{ varp: 26, value: 60 }, { varp: 26, value: 80 }, 80]);
        expect(varps('forLucien')).toEqual([{ varp: 26, value: 60 }, { varp: 26, value: 90 }, 90]);
    });

    it('has a page of the journal for every stage and both ends', () => {
        for (const stage of [...Object.values(Stage), 'complete' as const]) {
            expect(pageOf(stage)).toMatch(/\w/);
            expect(pageOf(stage)).not.toMatch(/undefined/);
        }
        expect(pageOf(Stage.crossedLava)).not.toContain('I now have the staff.');
        expect(pageOf(Stage.crossedLava, { holds: STAFF })).toContain('I now have the staff.');
        expect(pageOf('complete')).toContain('banished him from this plane!');
        expect(pageOf('complete', { metadata: { forLucien: true } })).toContain('the staff had made him more powerful!');
    });

    it('lets Lucien be fought by who was asked to and wears the pendant alone', () => {
        const may = (progress: QuestKey, wears = '') => mayAttackLucien(playerAt(progress, { wears }).player);
        expect([
            may(Stage.helpsArmadyl, ARMADYLS_PENDANT),
            may(Stage.helpsArmadyl),
            may(Stage.crossedLava, ARMADYLS_PENDANT),
            may('complete', ARMADYLS_PENDANT),
        ]).toEqual([true, false, false, false]);
    });

    it('has the staff taken neither twice, nor by a friend of the Guardians, nor afterwards', () => {
        const refused = (progress: QuestKey, holds = '') =>
            guardsTheStaff(playerAt(progress, { holds }).player, gameId(STAFF), {} as never)?.[0];
        expect(refused(Stage.crossedLava, STAFF)).toBe('I already have the staff.');
        expect(refused(Stage.helpsArmadyl)).toBe('You decide not to steal the staff as you have agreed to help the Guardians.');
        expect(refused('complete')).toBe('You have completed the quest of the Temple of Ikov.');
    });
});
