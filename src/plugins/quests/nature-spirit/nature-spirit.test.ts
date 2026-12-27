// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { SPIRIT_JOURNAL } from './journal';
import { fillsPouch, mayStrikeGhast } from './pouch';
import { EMPTY_POUCH, FILLED_POUCH, FUNGUS, PEAR, QUEST_ID, STEM, Stage, spiritVarps, stepsOn } from './stages';

type Pack = Record<string, number>;

/** One who holds so many of each, and is told and given things. */
const playerAt = (progress: QuestKey, pack: Pack = {}, metadata: object = {}) => {
    const quest = { questId: QUEST_ID, progress, complete: progress === 'complete', metadata };
    const told: string[] = [];
    const held = new Map(Object.entries(pack).map(([key, amount]) => [gameId(key), amount]));
    const idOf = (item: string | number): number => (typeof item === 'string' ? gameId(item) : item);
    const player = {
        getQuest: () => quest,
        setQuestProgress: (_: string, stage: QuestKey) => {
            quest.progress = stage;
        },
        sendMessage: (line: string) => told.push(line),
        inventory: { has: (key: string) => (held.get(gameId(key)) ?? 0) > 0, amount: (key: string) => held.get(gameId(key)) ?? 0 },
        skills: { getLevel: () => 1 },
        quests: [],
        removeFirstItem: (item: string | number) => {
            const id = idOf(item);
            held.set(id, (held.get(id) ?? 0) - 1);
            return 0;
        },
        giveItem: ({ itemId, amount }: { itemId: number; amount: number }) => {
            held.set(itemId, (held.get(itemId) ?? 0) + amount);
            return true;
        },
    } as unknown as Player;
    return { player, quest, told, count: (key: string) => held.get(gameId(key)) ?? 0 };
};
const fills = (player: Player, pouch: string) => fillsPouch({ player, itemId: gameId(pouch) } as ItemInteractionAction);

describe('Nature Spirit', () => {
    it("holds Lost City's varps 307 and 308", () => {
        const varpsAt = (progress: QuestKey, metadata = {}) => {
            const { player, quest } = playerAt(progress, {}, metadata);
            return spiritVarps(quest as never, player).map(({ value }) => value);
        };
        expect(varpsAt(0)).toEqual([0, 0]);
        expect(varpsAt(Stage.shownFungus, { onNatureStone: true })).toEqual([55, 1]);
        expect(varpsAt(Stage.shownFungus, { onNatureStone: true, onSpiritStone: true })).toEqual([55, 3]);
        expect(varpsAt('complete', { onNatureStone: true, onSpiritStone: true })).toEqual([110, 3]);
    });

    it('has a page of the journal for every stage', () => {
        const pages = SPIRIT_JOURNAL as Record<string, string | ((player: Player) => string)>;
        const stages = [...Object.values(Stage), 'complete' as const];
        for (const stage of stages) {
            const page = pages[stage];
            const text = typeof page === 'function' ? page(playerAt(stage).player) : page;
            expect(text).toMatch(/\w/);
            expect(text).not.toMatch(/undefined/);
        }
        expect(Object.keys(pages)).toHaveLength(stages.length);
    });

    it('goes on only from the stage a step belongs to', () => {
        const { player, quest } = playerAt(Stage.blessed);
        stepsOn(player, Stage.castSpell, Stage.pickedFungus);
        expect(quest.progress).toBe(Stage.blessed);
        stepsOn(player, Stage.blessed, Stage.castSpell);
        expect(quest.progress).toBe(Stage.castSpell);
    });

    it('takes three harvests for the pouch, the best first, and never fewer', async () => {
        const { player, quest, told, count } = playerAt(Stage.pickedWithSickle, { [EMPTY_POUCH]: 1, [PEAR]: 1, [STEM]: 1, [FUNGUS]: 5 });
        await fills(player, EMPTY_POUCH);
        expect(told).toEqual(['You add 6 natures harvests to your druid pouch.']);
        expect([PEAR, STEM, FUNGUS, EMPTY_POUCH, FILLED_POUCH].map(count)).toEqual([0, 0, 4, 0, 6]);
        expect(quest.progress).toBe(Stage.filledPouch);
        await fills(player, FILLED_POUCH);
        expect([FUNGUS, FILLED_POUCH].map(count)).toEqual([1, 9]);
        await fills(player, FILLED_POUCH);
        expect(told.at(-1)).toBe('You need at least three blossomed items to add something to the druid pouch.');
        expect([FUNGUS, FILLED_POUCH].map(count)).toEqual([1, 9]);
    });

    it('lets nobody strike a ghast who has not filled a pouch', () => {
        const ghast = { key: 'rs:ghast:1053' } as Npc;
        const refusal = 'You need to make your own druid pouch to attack Ghasts.';
        expect(mayStrikeGhast(playerAt(Stage.pickedWithSickle).player, ghast, 'other', 'click')).toBe(refusal);
        expect(mayStrikeGhast(playerAt(Stage.pickedWithSickle).player, ghast, 'magic', 'click')).toBe(refusal);
        expect(mayStrikeGhast(playerAt(Stage.filledPouch).player, ghast, 'other', 'click')).toBeUndefined();
        expect(mayStrikeGhast(playerAt('complete').player, ghast, 'other', 'click')).toBeUndefined();
        expect(mayStrikeGhast(playerAt(0).player, { key: 'rs:goblin' } as Npc, 'other', 'click')).toBeUndefined();
    });
});
