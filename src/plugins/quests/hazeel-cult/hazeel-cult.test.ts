// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { CULT_JOURNAL } from './journal';
import { VALVES, turnsValve, valvesInARow } from './sewers';
import { MARK, QUEST_ID, type Side, Stage, cultVarps, goesFrom, isForHazeel, stageOf, takesSide } from './stages';

jest.mock('@engine/world/actor/dialogue', () => ({
    ...jest.requireActual('@engine/world/actor/dialogue'),
    dialogue: () => Promise.resolve(true),
}));

const playerAt = (progress: QuestKey, { side, holds = '' }: { side?: Side; holds?: string } = {}) => {
    const quest = { questId: QUEST_ID, progress, complete: progress === 'complete', metadata: { side } as Record<string, unknown> };
    const player = {
        quests: [quest],
        getQuest: () => quest,
        setQuestProgress: (_: string, stage: QuestKey) => {
            quest.progress = stage;
        },
        inventory: { has: (key: string) => key === holds },
        bank: { has: () => false },
        isItemEquipped: () => false,
    } as unknown as Player;
    return { player, quest };
};
const pageOf = (progress: QuestKey, has: Parameters<typeof playerAt>[1] = {}): string => {
    const page = CULT_JOURNAL[progress]!;
    return typeof page === 'function' ? (page(playerAt(progress, has).player) as string) : page;
};

describe('Hazeel Cult', () => {
    it("holds Lost City's varp 223", () => {
        const at = (progress: QuestKey) => {
            const { player, quest } = playerAt(progress);
            return cultVarps(quest as never, player);
        };
        expect([at(Stage.tookSide), at('complete')]).toEqual([[{ varp: 223, value: 4 }], [{ varp: 223, value: 9 }]]);
    });

    it('has a page of the journal for every stage of both sides', () => {
        for (const side of ['ceril', 'hazeel'] as const) {
            for (const stage of [...Object.values(Stage), 'complete' as const]) {
                expect(pageOf(stage, { side })).toMatch(/\w/);
                expect(pageOf(stage, { side })).not.toMatch(/undefined/);
            }
        }
        expect(pageOf(Stage.pouredPoison, { side: 'hazeel' })).toContain('I should report back to');
        expect(pageOf(Stage.pouredPoison, { side: 'hazeel', holds: MARK })).toContain('sewer valves');
        expect(pageOf('complete', { side: 'ceril' })).toContain('My name was cleared');
        expect(pageOf('complete', { side: 'hazeel' })).toContain('revivification of Hazeel');
    });

    it('takes a side for good, and goes on from its own stage alone', () => {
        const { player } = playerAt(Stage.metClivet);
        takesSide(player, 'hazeel');
        goesFrom(player, Stage.metClivet, Stage.gaveOrFound);
        expect([isForHazeel(player), stageOf(player)]).toEqual([true, Stage.tookSide]);
    });

    it('counts the valves from the west to the first that stands wrong', async () => {
        const { player } = playerAt(Stage.tookSide);
        const turn = (valve: number, way: 'left' | 'right') => turnsValve(way)({ player, object: { objectId: valve } } as never);
        const counts = [valvesInARow(player)];
        // The last one right brings nobody any farther
        await turn(2848, 'right');
        counts.push(valvesInARow(player));
        for (const [valve, way] of Object.entries(VALVES)) {
            await turn(Number(valve), way);
            counts.push(valvesInARow(player));
        }
        await turn(2846, 'right');
        counts.push(valvesInARow(player));
        expect(counts).toEqual([0, 0, 1, 2, 3, 5, 5, 2]);
    });
});
