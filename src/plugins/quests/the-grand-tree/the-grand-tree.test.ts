// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { flightNumber, landingBy } from '@plugins/npcs/gnome-air/gliders';
import { TREE_JOURNAL } from './journal';
import { shuffledTwigs } from './king';
import { ROOT_WITH_ROCK, holdsRock } from './roots';
import { QUEST_ID, ROCK, Stage, TWIGS, goesFrom, stageOf, treeVarps } from './stages';

const playerAt = (progress: QuestKey, { holds = '', agility = 25 } = {}) => {
    const quest = { questId: QUEST_ID, progress, complete: progress === 'complete', metadata: {} };
    const player = {
        quests: [quest],
        getQuest: () => quest,
        setQuestProgress: (_: string, stage: QuestKey) => {
            quest.progress = stage;
        },
        inventory: { has: (key: string) => key === holds },
        skills: { agility: { levelForExp: agility } },
    } as unknown as Player;
    return { player, quest };
};
const pageOf = (progress: QuestKey, has: Parameters<typeof playerAt>[1] = {}): string => {
    const page = TREE_JOURNAL[progress]!;
    return typeof page === 'function' ? (page(playerAt(progress, has).player) as string) : page;
};

describe('The Grand Tree', () => {
    it("holds Lost City's varp 150", () => {
        const at = (progress: QuestKey) => {
            const { player, quest } = playerAt(progress);
            return treeVarps(quest as never, player);
        };
        expect([at(Stage.gotTwigs), at('complete')]).toEqual([[{ varp: 150, value: 120 }], [{ varp: 150, value: 160 }]]);
    });

    it('has a page of the journal for every stage', () => {
        for (const stage of [...Object.values(Stage), 'complete' as const]) {
            expect(pageOf(stage)).toMatch(/\w/);
            expect(pageOf(stage)).not.toMatch(/undefined/);
        }
        expect(pageOf(Stage.notStarted)).toContain('<str>Level 25 Agility.</str>');
        expect(pageOf(Stage.notStarted, { agility: 24 })).not.toContain('<str>');
        expect(pageOf(Stage.searchesRoots, { holds: ROCK })).toContain('I need to give it to the King.');
    });

    it('goes on from its own stage alone', () => {
        const { player } = playerAt(Stage.toldKing);
        goesFrom(player, Stage.heardHazelmere, Stage.gotTwigs);
        expect(stageOf(player)).toBe(Stage.toldKing);
        goesFrom(player, Stage.toldKing, Stage.toldGlough);
        expect(stageOf(player)).toBe(Stage.toldGlough);
    });

    it('never hands the twigs over as they are wanted on the pillars', () => {
        const orders = Array.from({ length: 300 }, () => shuffledTwigs());
        expect(orders.every(order => [...order].sort().join() === [...TWIGS].sort().join())).toBe(true);
        expect(orders.some(order => order.join() === TWIGS.join())).toBe(false);
    });

    it('has the rock under one of fifteen roots, each its own', () => {
        const root = { x: 2439, y: 9881 };
        const nths = Array.from({ length: ROOT_WITH_ROCK.last - ROOT_WITH_ROCK.first + 1 }, (_, nth) => nth + ROOT_WITH_ROCK.first);
        expect(nths).toHaveLength(15);
        expect(nths.filter(nth => holdsRock(root, nth))).toEqual([5]);
    });

    it('flies to the Grand Tree and from it, and never back from Lemanto Andra', () => {
        expect(landingBy(new Position(2464, 3501, 3))).toBe('taQuirPriw');
        expect(landingBy(new Position(2464, 3501, 0))).toBeNull();
        expect([flightNumber('taQuirPriw', 'gandius'), flightNumber('gandius', 'taQuirPriw')]).toEqual([7, 6]);
        expect([flightNumber('gandius', 'karHewo'), flightNumber('lemantoAndra', 'taQuirPriw')]).toEqual([null, null]);
    });
});
