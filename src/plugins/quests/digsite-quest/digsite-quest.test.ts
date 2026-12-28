// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { SITES, siteAt } from './dig';
import { EXAMS, answersTo } from './exams';
import { FINDS, givesFind, rollFind } from './finds';
import { DIGSITE_JOURNAL } from './journal';
import {
    CUP,
    type Colour,
    type DigsiteState,
    QUEST_ID,
    SKULL,
    Stage,
    TABLET,
    TALISMAN,
    digsiteVarps,
    goesFrom,
    isMissed,
    stageOf,
    tabletIsGone,
} from './stages';

const mockRandom = jest.fn(() => 0);
jest.mock('@engine/util/rng', () => ({ ...jest.requireActual('@engine/util/rng'), random: () => mockRandom() }));

const COLOURS: Colour[] = ['green', 'orange', 'purple'];

const playerWith = (progress: QuestKey, state: Partial<DigsiteState> = {}, carried: string[] = [], banked: string[] = []) => {
    const quest = { questId: QUEST_ID, progress, complete: progress === 'complete', metadata: { ...state } };
    const given: [itemId: number, amount: number][] = [];
    const player = {
        quests: [quest],
        getQuest: () => quest,
        setQuestProgress: (_: string, stage: QuestKey) => (quest.progress = stage),
        sendQuestVarps: jest.fn(),
        skills: { addExp: jest.fn(), getLevel: () => 1 },
        inventory: { has: (key: string) => carried.includes(key), amount: () => 0 },
        bank: { has: (key: string) => banked.includes(key) },
        giveItem: ({ itemId, amount }: { itemId: number; amount: number }) => given.push([itemId, amount]),
    } as unknown as Player;
    return { player, quest, given };
};

describe('Digsite Quest', () => {
    it('is varp 131, with the barrel and the tablet in varbits of its own', () => {
        const at = (...args: Parameters<typeof playerWith>) => {
            const { player, quest } = playerWith(...args);
            return digsiteVarps(quest as never, player).map(({ value }) => value);
        };
        expect([
            at(Stage.notStarted),
            at(Stage.thirdExam),
            at(Stage.mayGoDown, { barrelIsOpen: true }),
            at(Stage.wayIsOpen, {}, [TABLET]),
            at(Stage.wayIsOpen, {}, [], [TABLET]),
            at(Stage.wayIsOpen),
            at('complete'),
        ]).toEqual([
            [0, 0, 0],
            [4, 0, 0],
            [6, 1, 0],
            [8, 0, 1],
            [8, 0, 1],
            [8, 0, 0],
            [9, 0, 1],
        ]);
    });

    it('goes on from its own stage alone', () => {
        const { player } = playerWith(Stage.needsFind);
        goesFrom(player, Stage.thirdExam, Stage.needsFind);
        goesFrom(player, Stage.mayGoDown, Stage.compoundPoured);
        expect(stageOf(player)).toBe(Stage.needsFind);
        goesFrom(player, Stage.needsFind, Stage.mayGoDown);
        expect(stageOf(player)).toBe(Stage.mayGoDown);
    });

    it('has the tablet lie there again for whoever has lost it before the expert had it, and for nobody else', () => {
        expect(tabletIsGone(playerWith(Stage.wayIsOpen).player)).toBe(false);
        expect(tabletIsGone(playerWith(Stage.wayIsOpen, {}, [TABLET]).player)).toBe(true);
        expect(tabletIsGone(playerWith('complete').player)).toBe(true);
    });

    describe('in the ground', () => {
        it('has as many parts to each table as Lost City', () => {
            const parts = Object.fromEntries(
                Object.entries(FINDS)
                    .filter(([, table]) => Array.isArray(table))
                    .map(([name, table]) => [name, table.reduce((all, { weight }) => all + weight, 0)]),
            );
            expect(parts).toEqual({ training: 13, level1: 12, level2: 16, level3: 20, specimenTray: 11, panning: 40 });
        });

        it('has things of ours in them, each by its key', () => {
            const items = Object.values(FINDS)
                .filter(Array.isArray)
                .flat()
                .flatMap(({ item, shows, else: other }) => [item, shows, other?.item, other?.shows])
                .filter((key): key is string => Boolean(key));
            expect(() => items.forEach(gameId)).not.toThrow();
        });

        const lands = (table: 'level3' | 'panning', part: number, player: Player) => {
            mockRandom.mockReturnValue((part + 0.5) / { level3: 20, panning: 40 }[table]);
            return rollFind(player, FINDS[table]);
        };
        it('gives the talisman one at a time, until the expert has seen it, and coins for it else', () => {
            const talisman = (...args: Parameters<typeof playerWith>) => lands('level3', 2, playerWith(...args).player).item;
            expect(talisman(Stage.needsFind)).toBe(TALISMAN);
            expect(talisman(Stage.needsFind, {}, [TALISMAN])).toBe('rs:coins');
            expect(talisman(Stage.needsFind, { talismanWasSeen: true })).toBe('rs:coins');
            const { player, given } = playerWith(Stage.needsFind, {}, [TALISMAN]);
            givesFind(player, lands('level3', 2, player));
            expect(given).toEqual([[gameId('rs:coins'), 10]]);
        });

        it('washes the cup out for the student who misses it, and mud for anybody else', () => {
            const cup = (...args: Parameters<typeof playerWith>) => lands('panning', 21, playerWith(...args).player).item;
            expect(cup(Stage.firstExam)).toBe(CUP);
            expect(cup(Stage.firstExam, {}, [CUP])).toBeUndefined();
            expect(cup(Stage.firstExam, { told: ['orange'] })).toBeUndefined();
            expect(cup(Stage.secondExam)).toBeUndefined();
        });

        it('has every lost thing found again while its student still misses it', () => {
            expect(COLOURS.map(colour => isMissed(playerWith(Stage.firstExam, { asked: COLOURS }).player, colour))).toEqual([
                true,
                true,
                true,
            ]);
            expect(isMissed(playerWith(Stage.firstExam, {}, [SKULL]).player, 'green')).toBe(false);
            expect(isMissed(playerWith(Stage.notStarted).player, 'green')).toBe(false);
        });

        it('knows each plot by its tiles', () => {
            const at = (x: number, y: number) => siteAt({ x, y })?.name;
            expect([
                at(3352, 3396),
                at(3363, 3414),
                at(3355, 3415),
                at(3372, 3430),
                at(3357, 3412),
                at(3377, 3442),
                at(3358, 3401),
            ]).toEqual(['training', 'level1', 'level2', 'level2', 'level3', 'level3', undefined]);
            const corners = SITES.flatMap(({ name, plots }) => plots.map(([x, y]) => [at(x, y), name]));
            corners.forEach(([found, name]) => expect(found).toBe(name));
        });
    });

    describe('the exams', () => {
        const all = Object.values(EXAMS).flatMap(({ questions }) => questions);

        it('ask each student for one answer an exam', () => {
            for (const { questions } of Object.values(EXAMS)) {
                expect(questions.map(({ known }) => known).sort()).toEqual([...COLOURS].sort());
            }
        });

        it('offer the right answer only once its student has told it, and three answers always', () => {
            for (const question of all) {
                const ignorant = answersTo(playerWith(Stage.firstExam).player, question);
                const told = answersTo(playerWith(Stage.firstExam, { told: [question.known] }).player, question);
                expect(ignorant).toEqual([question.instead, ...question.wrong]);
                expect(told[question.place]).toBe(question.right);
                expect([ignorant.length, told.length]).toEqual([3, 3]);
            }
        });
    });

    it('has a page of the journal for every stage, and none with a hole in it', () => {
        const pages = Object.entries(DIGSITE_JOURNAL).flatMap(([stage, page]) =>
            [{}, { asked: COLOURS }, { asked: COLOURS, told: COLOURS, talismanWasSeen: true }].map(state =>
                typeof page === 'function' ? page(playerWith(stage === 'complete' ? stage : Number(stage), state).player) : page,
            ),
        );
        expect(Object.keys(DIGSITE_JOURNAL)).toHaveLength(10);
        pages.forEach(page => expect(String(page)).not.toMatch(/undefined|\[object/));
    });
});
