// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import { gameId } from '@engine/config/item-keys';
import type { DropTable } from '@engine/config/npc-config';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { rollDrops } from '@plugins/combat/npc-death.plugin';
import monsters from '../../../../data/config/npcs/imported/0-499.json';
import { SIGNS, givesRewards } from './dome';
import { OBSERVATORY_JOURNAL } from './journal';
import { type ObservatoryState, QUEST_ID, Stage, goesFrom, observatoryVarps, stageOf } from './stages';

const playerWith = (progress: QuestKey, state: Partial<ObservatoryState> = {}, carried: Record<string, number> = {}) => {
    const quest = { questId: QUEST_ID, progress, complete: progress === 'complete', metadata: { ...state } };
    const given: [itemId: number, amount: number][] = [];
    const player = {
        quests: [quest],
        getQuest: () => quest,
        setQuestProgress: (_: string, stage: QuestKey) => (quest.progress = stage),
        sendQuestVarps: jest.fn(),
        skills: { addExp: jest.fn() },
        inventory: {
            has: (key: string) => (carried[key] ?? 0) > 0,
            amount: (itemId: number) => Object.entries(carried).find(([key]) => gameId(key) === itemId)?.[1] ?? 0,
        },
        giveItem: ({ itemId, amount }: { itemId: number; amount: number }) => given.push([itemId, amount]),
    } as unknown as Player;
    return { player, quest, given };
};
const textOf = (page: unknown, player: Player): string => (typeof page === 'function' ? page(player) : (page as string));

describe('Observatory Quest', () => {
    it("is varp 112, by Jagex's name itgronigen: 7 when it is done and 8 with the wine", () => {
        const at = (progress: QuestKey, state?: Partial<ObservatoryState>) => {
            const { player, quest } = playerWith(progress, state);
            return observatoryVarps(quest as never, player);
        };
        expect([at(Stage.notStarted), at(Stage.needsMould), at('complete'), at('complete', { hadWine: true })]).toEqual(
            [0, 4, 7, 8].map(value => [{ varp: 112, value }]),
        );
    });

    it('goes on from its own stage alone', () => {
        const { player } = playerWith(Stage.needsGlass);
        goesFrom(player, Stage.needsBronze, Stage.needsGlass);
        goesFrom(player, Stage.needsMould, Stage.needsLens);
        expect(stageOf(player)).toBe(Stage.needsGlass);
        goesFrom(player, Stage.needsGlass, Stage.needsMould);
        expect(stageOf(player)).toBe(Stage.needsMould);
    });

    // Jagex's manual, article 1819, 2 November 2006
    const GIFTS: Record<string, { xp?: string; items?: [key: string, amount: number][] }> = {
        aries: { xp: 'attack' },
        virgo: { xp: 'defence' },
        leo: { xp: 'hitpoints' },
        capricorn: { xp: 'strength' },
        aquarius: { items: [['rs:water_rune', 25]] },
        libra: { items: [['rs:law_rune', 3]] },
        pisces: { items: Array.from({ length: 3 }, () => ['rs:tuna', 1]) },
        sagittarius: { items: [['rs:maple_longbow', 1]] },
        gemini: { items: [['rs:black_2h_sword', 1]] },
        scorpio: { items: [['rs:weapon_poison', 1]] },
        taurus: { items: [['rs:super_strength_1', 1]] },
        cancer: { items: [['rs:amulet_of_defence', 1]] },
    };
    it.each(Object.entries(GIFTS))(
        'gives for %s what Jagex says, and to everybody the Crafting and a sapphire',
        (sign, { xp, items = [] }) => {
            const { player, given } = playerWith(Stage.mayLook, { sign });
            givesRewards(player);
            expect((player.skills.addExp as jest.Mock).mock.calls).toEqual([...(xp ? [[xp, 875]] : []), ['crafting', 2250]]);
            expect(given).toEqual([...items, ['rs:uncut_sapphire', 1] as [string, number]].map(([key, amount]) => [gameId(key), amount]));
        },
    );

    it('has twelve signs, each a picture of its own, and the frame (3056) none of them', () => {
        expect(SIGNS.map(({ name }) => name).sort()).toEqual(Object.keys(GIFTS).sort());
        expect(SIGNS.map(({ model }) => model).sort()).toEqual([3049, 3050, 3051, 3052, 3053, 3054, 3055, 3057, 3058, 3059, 3060, 3061]);
    });

    it('has the chaos druids drop the unholy mould for who has done it, and for anybody else a gem in its place', () => {
        const table = monsters['rs:chaos_druid'].drop_table as DropTable[];
        const gems = () => ({ 'rs:gem_drop_table': { drops: [{ itemKey: 'a gem', frequency: 'always' }] } }) as never;
        const at = table.findIndex(({ itemKey }) => itemKey === 'rs:unholy_mould');
        const share = ({ frequency }: DropTable): number => Number(frequency.split('/')[0]);
        const before = table.slice(0, at).reduce((all, drop) => all + (drop.group ? share(drop) : 0), 0);
        const lands = (progress: QuestKey, share: number) =>
            rollDrops(table, playerWith(progress).player, () => (before + share + 0.5) / 128, gems).map(({ itemKey }) => itemKey);
        expect([0, 1, 2].map(share => lands('complete', share))).toEqual([
            ['rs:bones', 'rs:unholy_mould'],
            ['rs:bones', 'a gem'],
            ['rs:bones'],
        ]);
        expect([0, 1, 2].map(share => lands(Stage.notStarted, share))).toEqual([
            ['rs:bones', 'a gem'],
            ['rs:bones', 'a gem'],
            ['rs:bones'],
        ]);
    });

    it('strikes through in the journal what he has, and what is in the pack for him', () => {
        const planks = OBSERVATORY_JOURNAL[Stage.needsPlanks];
        const { player: two } = playerWith(Stage.needsPlanks, {}, { 'rs:plank': 2 });
        const { player: three } = playerWith(Stage.needsPlanks, {}, { 'rs:plank': 3 });
        expect(textOf(planks, two)).toContain('<col=800000>3 wooden planks</col>');
        expect(textOf(planks, three)).toContain('<str>3 wooden planks</str>');
        const glass = textOf(OBSERVATORY_JOURNAL[Stage.needsGlass], playerWith(Stage.needsGlass).player);
        expect(glass).toContain('<str>1 bronze bar</str>\n<col=800000>1 molten glass</col>');
        const { player: thirsty } = playerWith('complete');
        const { player: merry } = playerWith('complete', { hadWine: true });
        expect([thirsty, merry].map(player => textOf(OBSERVATORY_JOURNAL.complete, player).includes('some wine!'))).toEqual([false, true]);
    });
});
