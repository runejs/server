import { createPlayerHarness } from '@engine/world/actor/player/utils/_testing';
import { SMELT_CYCLE_TICKS, questAllows, smelt } from './smelting.plugin';
import type { Smeltable } from './smelting-types';
import { gameId } from '@engine/config/item-keys';

jest.mock('@engine/config/config-handler', () => ({
    ...jest.requireActual('@engine/config/config-handler'),
    findItem: () => ({ name: 'Bronze bar' }),
}));

const BRONZE: Smeltable = {
    takesInput: false,
    count: 1,
    bar: {
        barId: gameId('rs:bronze_bar'),
        requiredLevel: 1,
        ingredients: [
            { itemId: gameId('rs:copper_ore'), amount: 1 },
            { itemId: gameId('rs:tin_ore'), amount: 1 },
        ],
        experience: 6.2,
    },
};

/**
 * A player at the furnace with ore for `sets` bronze bars.
 */
const createSmelter = (sets: number) => {
    const harness = createPlayerHarness({ inventory: new Array(sets).fill([gameId('rs:copper_ore'), gameId('rs:tin_ore')]).flat() });
    Object.assign(harness.player, {
        inventory: {
            findIndex: (item: { itemId: number }) => harness.carried().indexOf(item.itemId),
            amountInStack: () => 1,
        },
        outgoingPackets: { playSound: jest.fn() },
    });
    Object.assign(harness.player.skills, { hasLevel: () => true });
    const bars = () => harness.carried().filter(itemId => itemId === gameId('rs:bronze_bar')).length;
    return { ...harness, bars };
};

describe('smelting bronze', () => {
    let smelter: ReturnType<typeof createSmelter>;

    describe('three bars with ore for three', () => {
        beforeEach(() => {
            smelter = createSmelter(3);
            smelt(smelter.player, BRONZE, 3);
        });

        it('makes the first bar at once', () => {
            expect(smelter.bars()).toBe(1);
        });

        it('makes the next bar three ticks later', async () => {
            await smelter.advance(SMELT_CYCLE_TICKS - 1);
            expect(smelter.bars()).toBe(1);

            await smelter.advance(1);
            expect(smelter.bars()).toBe(2);
        });

        it('makes all three given enough ticks', async () => {
            await smelter.advance(SMELT_CYCLE_TICKS * 2);

            expect(smelter.bars()).toBe(3);
            expect(smelter.player.skills.addExp).toHaveBeenCalledTimes(3);
        });

        it('stops when the player walks away', async () => {
            await smelter.advance(1);
            smelter.walkAway();
            await smelter.advance(SMELT_CYCLE_TICKS * 2);

            expect(smelter.bars()).toBe(1);
        });
    });

    describe('three bars with ore for one', () => {
        beforeEach(async () => {
            smelter = createSmelter(1);
            smelt(smelter.player, BRONZE, 3);
            await smelter.advance(SMELT_CYCLE_TICKS);
        });

        it('makes the one it can', () => {
            expect(smelter.bars()).toBe(1);
        });

        it('says the ore has run out', () => {
            expect(smelter.player.sendMessage).toHaveBeenCalledWith("You don't have enough bronze bar.", true);
        });
    });
});

describe('a bar behind a quest', () => {
    const QUEST = 'rs:the_knights_sword';
    // Bronze's ore and bar, behind a quest as blurite is: the mocked bar name is bronze's either way
    const GATED: Smeltable = { ...BRONZE, bar: { ...BRONZE.bar, quest: QUEST } };
    const withQuests = (smelter: ReturnType<typeof createSmelter>, quests: { questId: string; complete: boolean }[]) =>
        Object.assign(smelter.player, { quests });

    it('is allowed with no quest at all, whatever the player has done', () => {
        const smelter = createSmelter(1);
        expect(questAllows(withQuests(smelter, []), BRONZE.bar)).toBe(true);
    });

    it('is refused before the quest, and while it is under way', () => {
        const smelter = createSmelter(1);
        expect(questAllows(withQuests(smelter, []), GATED.bar)).toBe(false);
        expect(questAllows(withQuests(smelter, [{ questId: QUEST, complete: false }]), GATED.bar)).toBe(false);
    });

    it('is allowed once the quest is complete', () => {
        const smelter = createSmelter(1);
        expect(questAllows(withQuests(smelter, [{ questId: QUEST, complete: true }]), GATED.bar)).toBe(true);
    });

    it('is not smelted, the ore kept, until the quest is complete', async () => {
        const smelter = createSmelter(1);
        withQuests(smelter, [{ questId: QUEST, complete: false }]);
        await smelt(smelter.player, GATED, 1);
        expect(smelter.bars()).toBe(0);
        expect(smelter.player.sendMessage).toHaveBeenCalledWith(expect.stringMatching(/^You need to complete /), true);

        withQuests(smelter, [{ questId: QUEST, complete: true }]);
        await smelt(smelter.player, GATED, 1);
        expect(smelter.bars()).toBe(1);
    });
});
