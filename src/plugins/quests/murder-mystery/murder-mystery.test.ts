// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { ItemContainer } from '@engine/world/items/item-container';
import {
    Poison,
    QUEST_ID,
    SUSPECTS,
    Stage,
    type Suspect,
    begins,
    hasMatchedPrints,
    learnsOfPoison,
    murderVarps,
    murdererOf,
    poisonOf,
    stageOf,
} from './case';
import { DAGGER, PUNGENT_POT, SILVER, comparesPrints, flourOnThing, flypaperOnThing, handsOverEvidence } from './evidence';
import { MURDER_JOURNAL } from './journal';
import { SUSPECT_KEYS } from './people';

let boxes: string[] = [];
jest.mock('@engine/world/actor/dialogue', () => ({
    ...jest.requireActual('@engine/world/actor/dialogue'),
    dialogue: async (_people: unknown, tree: unknown[]) => {
        for (const step of tree) {
            if (typeof step === 'function') {
                boxes.push(String([(step as () => unknown)()].flat().at(-1)));
            }
        }
        return true;
    },
}));

const playerAt = (progress: QuestKey, metadata: object = {}, holds: string[] = []) => {
    const quest = { questId: QUEST_ID, progress, complete: progress === 'complete', metadata };
    const [inventory, bank, equipment] = [new ItemContainer(28), new ItemContainer(50), new ItemContainer(14)];
    holds.forEach((key, slot) => inventory.set(slot, { itemId: gameId(key), amount: 1 }));
    const lines: string[] = [];
    const player = {
        quests: [quest],
        getQuest: () => quest,
        setQuestProgress: (_: string, stage: QuestKey) => {
            quest.progress = stage;
        },
        inventory,
        bank,
        equipment,
        hasItemOnPerson: (key: string) => inventory.has(key) || equipment.has(key),
        sendMessage: (line: string) => lines.push(line),
        equipmentChanged: jest.fn(),
    } as unknown as Player;
    return { player, quest, lines, bank, equipment };
};
/** The first used on the second, as they lie in the pack. */
const used = (player: Player, one: string, on: string) => {
    const [usedSlot, usedWithSlot] = [one, on].map(key => player.inventory.findIndex(key));
    const { items } = player.inventory;
    return { player, usedItem: items[usedSlot], usedSlot, usedWithItem: items[usedWithSlot], usedWithSlot } as never;
};
const held = (player: Player): (number | undefined)[] => player.inventory.items.map(item => item?.itemId).filter(Boolean);

const pageOf = (progress: QuestKey, metadata = {}, holds: string[] = []): string => {
    const page = MURDER_JOURNAL[progress]!;
    return typeof page === 'function' ? (page(playerAt(progress, metadata, holds).player) as string) : page;
};

describe('Murder Mystery', () => {
    beforeEach(() => {
        boxes = [];
    });

    it("holds Lost City's varp 192, and tells the client nothing of the murderer", () => {
        const { player, quest } = playerAt(Stage.started, { murderer: 'carol' });
        expect(murderVarps(quest as never, player)).toEqual([{ varp: 192, value: 1 }]);
        expect(murderVarps({ ...quest, complete: true } as never, player)).toEqual([{ varp: 192, value: 2 }]);
    });

    it('draws a murderer as it begins, each of the six in time, and never another for who has begun', () => {
        const drawn = new Set<Suspect>();
        for (let time = 0; time < 200; time++) {
            const { player } = playerAt(Stage.notStarted);
            begins(player);
            expect(stageOf(player)).toBe(Stage.started);
            drawn.add(murdererOf(player));
        }
        expect([...drawn].sort()).toEqual(Object.keys(SUSPECTS));
        const { player } = playerAt(Stage.started, { murderer: 'frank' });
        for (let time = 0; time < 20; time++) {
            begins(player);
        }
        expect(murdererOf(player)).toBe('frank');
    });

    it('goes forward with the poison, a step at a time and never back', () => {
        const { player } = playerAt(Stage.started);
        learnsOfPoison(player, Poison.disproved);
        expect(poisonOf(player)).toBe(Poison.unknown);
        [Poison.sold, Poison.liedAbout, Poison.disproved].forEach(step => learnsOfPoison(player, step));
        learnsOfPoison(player, Poison.sold);
        expect(poisonOf(player)).toBe(Poison.disproved);
    });

    it('takes a print of every shiny thing with flour and flypaper, whichever is used on which', () => {
        for (const { clean, floured, print } of [
            ...Object.values(SILVER),
            { clean: DAGGER, floured: 'rs:criminal_s_dagger:1814', print: 'rs:unknown_print' },
        ]) {
            const { player } = playerAt(Stage.started, {}, [clean, 'rs:pot_of_flour', 'rs:flypaper']);
            flourOnThing(used(player, 'rs:pot_of_flour', clean));
            expect(held(player)).toEqual([floured, 'rs:pot', 'rs:flypaper'].map(gameId));
            flypaperOnThing(used(player, floured, 'rs:flypaper'));
            expect(held(player)).toEqual([clean, 'rs:pot', print].map(gameId));
        }
    });

    it('takes nothing for a thing that has gone from its place meanwhile', () => {
        const { player } = playerAt(Stage.started, {}, [DAGGER, 'rs:pot_of_flour']);
        const click = used(player, 'rs:pot_of_flour', DAGGER);
        player.inventory.set(0, null);
        flourOnThing(click);
        expect(held(player)).toEqual([gameId('rs:pot_of_flour')]);
    });

    it("clears whoever's print is another, and keeps the murderer's", async () => {
        const { player, lines } = playerAt(Stage.started, { murderer: 'david' }, [
            'rs:unknown_print',
            'rs:anna_s_print',
            'rs:david_s_print',
        ]);
        await comparesPrints(used(player, 'rs:anna_s_print', 'rs:unknown_print'));
        expect(boxes[0]).toContain('I guess that clears Anna of the crime.');
        expect([held(player), hasMatchedPrints(player)]).toEqual([['rs:unknown_print', 'rs:david_s_print'].map(gameId), false]);
        await comparesPrints(used(player, 'rs:unknown_print', 'rs:david_s_print'));
        expect(lines).toEqual([`The finger prints are an exact match to David's.`]);
        expect([held(player), hasMatchedPrints(player)]).toEqual([['rs:killer_s_print', 'rs:david_s_print'].map(gameId), true]);
    });

    it('hands over all that belongs to the case, out of the bank and off the neck too, and nothing else', () => {
        const { player, bank, equipment } = playerAt(Stage.started, {}, [
            DAGGER,
            'rs:pot',
            PUNGENT_POT,
            'rs:criminal_s_thread',
            'rs:killer_s_print',
        ]);
        bank.set(3, { itemId: gameId(SILVER.bob.clean), amount: 1 });
        bank.set(4, { itemId: gameId('rs:coins'), amount: 5 });
        equipment.set(2, { itemId: gameId(SILVER.anna.floured), amount: 1 });
        handsOverEvidence(player);
        expect(held(player)).toEqual([gameId('rs:pot')]);
        expect([bank.items[3], bank.items[4]?.amount, equipment.items[2]]).toEqual([null, 5, null]);
        // Whoever stands by sees it gone from the neck
        expect(player.equipmentChanged).toHaveBeenCalledTimes(1);
    });

    it('has six barrels, six people and one name for each', () => {
        expect(new Set(Object.values(SILVER).map(({ barrel }) => barrel)).size).toBe(6);
        expect(SUSPECT_KEYS).toEqual(['rs:anna', 'rs:bob', 'rs:carol', 'rs:david', 'rs:elizabeth', 'rs:frank']);
    });

    it('has a page of the journal for every stage, and names the evidence only once all of it is there', () => {
        for (const stage of [...Object.values(Stage), 'complete' as const]) {
            expect(pageOf(stage)).toMatch(/\w/);
            expect(pageOf(stage)).not.toMatch(/undefined/);
        }
        expect(pageOf(Stage.started)).not.toMatch(/coloured thread|murder weapon|smelling pot/);
        expect(pageOf(Stage.started, { foundThread: true }, [DAGGER, PUNGENT_POT])).toMatch(
            /coloured thread[\s\S]*murder weapon[\s\S]*smelling pot/,
        );
        expect(pageOf(Stage.started, { poison: 3, foundThread: true })).not.toContain('indisputable');
        expect(pageOf(Stage.started, { poison: 3, foundThread: true, matchedPrints: true })).toContain('indisputable');
    });
});
