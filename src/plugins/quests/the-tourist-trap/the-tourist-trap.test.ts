// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { TOURIST_TRAP_JOURNAL } from './journal';
import {
    ANA_IN_BARREL,
    type AnasPlace,
    QUEST_ID,
    Stage,
    type TouristTrapState,
    anasPlace,
    losesAna,
    reaches,
    stageOf,
    touristTrapVarps,
} from './stages';

jest.mock('@engine/world', () => ({
    ...jest.requireActual('@engine/world'),
    activeWorld: { currentTick: 1, ticks: () => Promise.resolve() },
}));

const playerWith = (progress: QuestKey, state: Partial<TouristTrapState> = {}, carried: string[] = []) => {
    const quest = { questId: QUEST_ID, progress, complete: progress === 'complete', metadata: { ...state } };
    const player = {
        quests: [quest],
        getQuest: () => quest,
        setQuestProgress: (_: string, stage: QuestKey) => (quest.progress = stage),
        sendQuestVarps: jest.fn(),
        skills: { getLevel: () => 1 },
        inventory: { has: (key: string) => carried.includes(key), amount: () => 0 },
        bank: { has: () => false },
    } as unknown as Player;
    return { player, quest };
};

describe('The Tourist Trap', () => {
    it('goes on and never back, and not for whom nobody has asked', () => {
        const { player } = playerWith(Stage.inCamp);
        reaches(player, Stage.approachedCaptain);
        expect(stageOf(player)).toBe(Stage.inCamp);
        reaches(player, Stage.inMine);
        expect(stageOf(player)).toBe(Stage.inMine);
        for (const progress of [Stage.notStarted, 'complete'] as const) {
            const { player: other, quest } = playerWith(progress);
            reaches(other, Stage.inMine);
            expect(quest.progress).toBe(progress);
        }
    });

    it('has Ana in one place at a time, and shows her there', () => {
        const seen = (progress: QuestKey, state: Partial<TouristTrapState> = {}, carried: string[] = []) => {
            const { player, quest } = playerWith(progress, state, carried);
            // Her rock, the winch, the wagon, and which of the two Irenas
            const values = Object.fromEntries(
                touristTrapVarps(quest as never, player).map(({ value, ...of }) => [('varbit' in of && of.varbit) || 0, value]),
            );
            return [anasPlace(player), values[2805], values[2808], values[2809], values[2807]];
        };
        expect([
            seen(Stage.rodeCart),
            seen(Stage.caughtAna, {}, [ANA_IN_BARREL]),
            ...(['mineCart', 'lift', 'winch', 'wagon'] as AnasPlace[]).map(ana => seen(Stage.anaInCart, { ana })),
            seen(Stage.savedAna),
            seen('complete'),
        ]).toEqual([
            ['rock', 0, 0, 0, 0],
            ['carried', 1, 0, 0, 0],
            ['mineCart', 1, 0, 0, 0],
            ['lift', 1, 0, 0, 0],
            ['winch', 1, 1, 0, 0],
            ['wagon', 1, 0, 1, 0],
            ['rock', 1, 0, 0, 1],
            ['rock', 0, 0, 0, 1],
        ]);
    });

    it('has her back at her rock when she is caught, and the driver waiting for nobody', () => {
        const { player, quest } = playerWith(Stage.escaped, { ana: 'wagon', driverWaits: true, isOut: true });
        losesAna(player);
        expect([anasPlace(player), quest.metadata.driverWaits, quest.metadata.isOut]).toEqual(['rock', false, false]);
    });

    it('has a page of the journal for every stage', () => {
        const { player } = playerWith(Stage.started);
        const pages = Object.values(Stage).map(stage => {
            const page = (TOURIST_TRAP_JOURNAL as Record<number, string | ((player: Player) => string)>)[stage];
            return typeof page === 'function' ? page(player) : page;
        });
        expect(pages.filter(page => !page || page.includes('undefined'))).toEqual([]);
        // Each has something new to say, but for the way out with Ana, eight stages with one page, and the two skills, which share theirs
        expect(new Set(pages).size).toBe(pages.length - 8);
    });
});
