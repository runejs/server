// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { comesDownIn } from '@plugins/npcs/gnome-village/catapult.plugin';
import { VILLAGE_JOURNAL } from './journal';
import { NUMBERS, QUEST_ID, Stage, drawsX, goesFrom, heardAllTrackers, hears, stageOf, villageVarps, xOf } from './stages';

const playerAt = (progress: QuestKey, metadata: Record<string, unknown> = {}) => {
    const quest = { questId: QUEST_ID, progress, complete: progress === 'complete', metadata };
    const player = {
        quests: [quest],
        getQuest: () => quest,
        sendQuestVarps: () => undefined,
        setQuestProgress: (_: string, stage: QuestKey) => {
            quest.progress = stage;
        },
    } as unknown as Player;
    return { player, quest };
};

describe('Tree Gnome Village', () => {
    it("holds the 435's varp 111 and its varbits 598 to 602", () => {
        const values = (progress: QuestKey, metadata = {}) => {
            const { player, quest } = playerAt(progress, metadata);
            return villageVarps(quest as never, player).map(({ value }) => value);
        };
        const { player, quest } = playerAt(Stage.seeksTrackers);
        expect(villageVarps(quest as never, player).map(each => ('varp' in each ? each.varp : each.varbit))).toEqual([
            111, 598, 599, 600, 601, 602,
        ]);
        expect(values(Stage.seeksTrackers, { coordinates: ['y'], x: 3 })).toEqual([4, 0, 0, 1, 0, 3]);
        expect(values(Stage.returnedOrb)).toEqual([7, 1, 0, 0, 0, 0]);
        expect(values('complete')).toEqual([9, 2, 0, 0, 0, 0]);
    });

    it('has a page of the journal for every stage', () => {
        for (const stage of [...Object.values(Stage), 'complete' as const]) {
            expect(VILLAGE_JOURNAL[stage]).toMatch(/\w/);
            expect(VILLAGE_JOURNAL[stage]).not.toMatch(/undefined/);
        }
    });

    it('wants all three trackers heard, however often each', () => {
        const { player } = playerAt(Stage.seeksTrackers);
        hears(player, 'x');
        hears(player, 'x');
        hears(player, 'height');
        expect(heardAllTrackers(player)).toBe(false);
        hears(player, 'y');
        expect(heardAllTrackers(player)).toBe(true);
    });

    it('draws each of the four numbers for x', () => {
        const { player } = playerAt(Stage.gaveLogs);
        const drawn = new Set(
            Array.from({ length: 200 }, () => {
                drawsX(player);
                return NUMBERS[xOf(player)];
            }),
        );
        expect([...drawn].sort()).toEqual([...NUMBERS]);
    });

    it('goes on from its own stage alone', () => {
        const { player } = playerAt(Stage.started);
        goesFrom(player, Stage.foundOrb, Stage.returnedOrb);
        expect(stageOf(player)).toBe(Stage.started);
    });

    it("has the catapult's stone seen to land as it is recorded", () => {
        expect([30, 33, 35].map(comesDownIn)).toEqual([7, 9, 10]);
    });
});
