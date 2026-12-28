// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { ON_SCROLL, ORDER } from './castle';
import { pileOf } from './dice';
import { DEATH_PLATEAU_JOURNAL } from './journal';
import {
    HAROLDS_PURSE,
    QUEST_ID,
    SPIKED_BOOTS,
    Stage,
    WayUp,
    comesFrom,
    completes,
    deathPlateauVarps,
    goesFrom,
    haroldsMoney,
    setHaroldsMoney,
    stageOf,
    wayUpOf,
} from './stages';

const playerAt = (progress: QuestKey, { wayUp = 0, holds = [] as string[] } = {}) => {
    const quest = { questId: QUEST_ID, progress, complete: progress === 'complete', metadata: { wayUp } as Record<string, unknown> };
    const player = {
        quests: [quest],
        getQuest: () => quest,
        setQuestProgress: (_: string, stage: QuestKey) => {
            quest.progress = stage;
            quest.complete = quest.complete || stage === 'complete';
        },
        inventory: { has: (key: string) => holds.includes(key), amount: () => (holds.length ? 1 : 0) },
        bank: { has: () => false },
        isItemEquipped: () => false,
    } as unknown as Player;
    return { player, quest };
};
const pageOf = (progress: QuestKey, more: Parameters<typeof playerAt>[1] = {}): string => {
    const page = DEATH_PLATEAU_JOURNAL[progress]!;
    return typeof page === 'function' ? (page(playerAt(progress, more).player) as string) : page;
};

describe('Death Plateau', () => {
    it("holds Lost City's varps 314 and 315: the combination, and the way up", () => {
        const varps = (progress: QuestKey, wayUp: number) => {
            const { player, quest } = playerAt(progress, { wayUp });
            return deathPlateauVarps(quest as never, player);
        };
        expect(varps(Stage.hasIou, WayUp.hasMap)).toEqual([
            { varp: 314, value: 55 },
            { varp: 315, value: 7 },
        ]);
        expect(varps('complete', 0)).toEqual([
            { varp: 314, value: 80 },
            { varp: 315, value: 8 },
        ]);
    });

    it('goes on only from the stage one stands at, on either thread, and not at all once done', () => {
        const { player, quest } = playerAt(Stage.started);
        goesFrom(player, Stage.askedEohric, Stage.askedHarold);
        comesFrom(player, WayUp.metTenzing, WayUp.metDunstan);
        expect([stageOf(player), wayUpOf(player)]).toEqual([Stage.started, WayUp.unknown]);
        goesFrom(player, Stage.started, Stage.askedEohric);
        comesFrom(player, WayUp.unknown, WayUp.heardOfSherpa);
        expect([stageOf(player), wayUpOf(player)]).toEqual([Stage.askedEohric, WayUp.heardOfSherpa]);
        setHaroldsMoney(player, 20_000);
        completes(player);
        comesFrom(player, WayUp.walked, WayUp.unknown);
        expect([stageOf(player), wayUpOf(player), quest.metadata]).toEqual([80, WayUp.walked, {}]);
    });

    it('lets Harold sit down with 100 coins, and keep no more than 10,000 of what he wins', () => {
        const { player } = playerAt(Stage.boughtHimAle);
        expect(haroldsMoney(player)).toBe(HAROLDS_PURSE);
        setHaroldsMoney(player, 10_400);
        expect(haroldsMoney(player)).toBe(10_000);
    });

    it('has a page of the journal for every stage of both threads', () => {
        const ways = Object.values(WayUp);
        for (const stage of Object.values(Stage)) {
            for (const wayUp of ways) {
                for (const holds of [[], [SPIKED_BOOTS]]) {
                    const page = pageOf(stage, { wayUp, holds });
                    expect(page).toMatch(/\w/);
                    expect(page).not.toMatch(/undefined|\[object/);
                }
            }
        }
        const last = pageOf(Stage.unlockedDoor, { wayUp: WayUp.walked });
        expect(last).toContain("I've completed my mission.");
        expect(pageOf(Stage.hasCombination, { wayUp: WayUp.walked })).not.toContain("I've completed my mission.");
        // As tip.it's guide of May 2006 quotes it
        expect(pageOf(Stage.hasIou).replaceAll('\n', ' ')).toContain('until he ran out of money. He wrote out an IOU.');
        expect(pageOf('complete')).toContain('QUEST COMPLETE!');
    });

    it('lays the balls as the combination says', () => {
        const [blue, yellow, red, purple, green] = Object.values(ORDER);
        const says = {
            'Red is North of Blue.': red[1] > blue[1],
            'Yellow is South of Purple.': yellow[1] < purple[1],
            'Green is North of Purple.': green[1] > purple[1],
            'Blue is West of Yellow.': blue[0] < yellow[0],
            'Purple is East of Red.': purple[0] > red[0],
        };
        expect(ON_SCROLL.filter(Boolean)).toEqual(Object.keys(says));
        expect(Object.values(says)).toEqual([true, true, true, true, true]);
    });

    it('lays a pile for every stake from one coin to a thousand', () => {
        expect([1, 2, 3, 4, 5, 24, 25, 99, 100, 249, 250, 999, 1000].map(pileOf)).toEqual([1, 2, 3, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9]);
    });
});
