import { gameId } from '@engine/config/item-keys';
import { createPlayerHarness } from '@engine/world/actor/player/utils/_testing';
import { furnaceIds } from './furnaces';
import { smeltingBars, widgetButtonIds, widgetItems } from './smelting-constants';
import type { Bar, Smeltable } from './smelting-types';
import {
    CANNONBALL_P_DELAYS,
    CANNONBALL_XP,
    GOLDSMITH_GAUNTLETS_GOLD_XP,
    RING_OF_FORGING_CHARGES,
    SMELT_NEXT_TICKS,
    SMELT_PRODUCT_TICKS,
    questAllows,
    smelt,
    smeltCannonballs,
    smeltOre,
} from './smelting.plugin';

jest.mock('@engine/config/config-handler', () => ({
    ...jest.requireActual('@engine/config/config-handler'),
    findItem: () => ({ name: 'Bronze bar' }),
}));

let roll = 0.9;
jest.mock('@engine/util/rng', () => ({ random: () => roll }));

/** A link is handled between ticks and played in the coming one: the harness's first advance. */
const PLAYED = 1;

const bar = (key: string): Bar => smeltingBars.find(each => each.barId === gameId(key))!;
const smeltable = (key: string): Smeltable => ({ takesInput: false, count: 1, bar: bar(key) });

/**
 * A player at the furnace holding `items`, at Smithing `level`, wearing `worn` (slot to item key).
 */
const createSmelter = (items: string[], level = 99, worn: { [slot: string]: string } = {}) => {
    const harness = createPlayerHarness({ inventory: items.map(gameId) });
    const equipment = Object.fromEntries(Object.entries(worn).map(([slot, key]) => [slot, { itemId: gameId(key), amount: 1 }]));
    Object.assign(harness.player, {
        inventory: {
            findAll: (itemId: number) => harness.carried().flatMap((id, index) => (id === itemId ? [index] : [])),
            has: (itemId: number) => harness.carried().includes(itemId),
        },
        quests: [],
        outgoingPackets: { playSound: jest.fn() },
        getEquippedItem: (slot: string) => equipment[slot] ?? null,
        equipment: { items: Object.values(equipment), remove: jest.fn() },
        equipmentChanged: jest.fn(),
        hasItemInInventory: (itemId: number) => harness.carried().includes(itemId),
    });
    Object.assign(harness.player.skills, { hasLevel: (_skill: unknown, required: number) => level >= required });
    const held = (key: string) => harness.carried().filter(itemId => itemId === gameId(key)).length;
    const messages = () => (harness.player.sendMessage as jest.Mock).mock.calls.map(call => call[0]);
    return { ...harness, held, messages };
};

const ores = (sets: number, ...keys: string[]) => new Array(sets).fill(keys).flat() as string[];

describe('smelting bronze', () => {
    let smelter: ReturnType<typeof createSmelter>;

    beforeEach(() => {
        smelter = createSmelter(ores(3, 'rs:copper_ore', 'rs:tin_ore'), 1);
        void smelt(smelter.player, smeltable('rs:bronze_bar'), 3);
    });

    it('puts the ores in on the click tick: the furnace animation and sound, and a message, but no bar yet', () => {
        expect(smelter.player.playAnimation).toHaveBeenCalledWith(899);
        expect(smelter.player.outgoingPackets.playSound).toHaveBeenCalledWith(2725);
        expect(smelter.messages()).toEqual(['You smelt the copper and tin together in the furnace.']);
        expect(smelter.held('rs:bronze_bar')).toBe(0);
        expect(smelter.held('rs:copper_ore')).toBe(3);
    });

    it('retrieves the bar four ticks later, with the animation again, its message and 6.2 experience', async () => {
        await smelter.advance(PLAYED + SMELT_PRODUCT_TICKS - 1);
        expect(smelter.held('rs:bronze_bar')).toBe(0);

        await smelter.advance(1);
        expect(smelter.held('rs:bronze_bar')).toBe(1);
        expect(smelter.held('rs:copper_ore')).toBe(2);
        expect(smelter.player.playAnimation).toHaveBeenCalledTimes(2);
        expect(smelter.player.outgoingPackets.playSound).toHaveBeenCalledTimes(1);
        expect(smelter.player.skills.addExp).toHaveBeenCalledWith(expect.anything(), 6.2);
        expect(smelter.messages()).toEqual(['You smelt the copper and tin together in the furnace.', 'You retrieve a bar of bronze.']);
    });

    it('puts the next ores in the tick after, a bar every five ticks', async () => {
        await smelter.advance(PLAYED + SMELT_PRODUCT_TICKS + SMELT_NEXT_TICKS);
        expect(smelter.player.outgoingPackets.playSound).toHaveBeenCalledTimes(2);
        expect(smelter.messages()).toHaveLength(3);

        await smelter.advance(3);
        expect(smelter.held('rs:bronze_bar')).toBe(1);
        await smelter.advance(1);
        expect(smelter.held('rs:bronze_bar')).toBe(2);
        await smelter.advance(4);
        expect(smelter.held('rs:bronze_bar')).toBe(2);
        await smelter.advance(1);
        expect(smelter.held('rs:bronze_bar')).toBe(3);
    });

    it('stops when the player walks away, the ores in the furnace kept', async () => {
        await smelter.advance(1);
        smelter.walkAway();
        await smelter.advance(20);

        expect(smelter.held('rs:bronze_bar')).toBe(0);
        expect(smelter.held('rs:copper_ore')).toBe(3);
    });
});

describe('refusals', () => {
    it('refuses a level too low with a mesbox, before the ores are looked at', async () => {
        const smelter = createSmelter([], 39);
        await smelt(smelter.player, smeltable('rs:gold_bar'), 1);
        expect(smelter.player.sendMessage).toHaveBeenCalledWith('You need a Smithing level of 40 to smelt a gold bar.', true);
        expect(smelter.player.playAnimation).not.toHaveBeenCalled();
    });

    it("names the ores a bar needs when they're missing", async () => {
        const smelter = createSmelter(['rs:copper_ore']);
        await smelt(smelter.player, smeltable('rs:bronze_bar'), 1);
        expect(smelter.player.sendMessage).toHaveBeenCalledWith(
            'You need at least 1 Copper ore and 1 Tin ore to smelt a bronze bar.',
            true,
        );

        const steel = createSmelter(['rs:iron_ore', 'rs:coal']);
        await smelt(steel.player, smeltable('rs:steel_bar'), 1);
        expect(steel.player.sendMessage).toHaveBeenCalledWith('You need at least 1 Iron ore and 2 Coal to smelt a steel bar.', true);
    });

    it('says when a batch has run out of silver, a tick after the last bar, and not when it made all it was asked for', async () => {
        const smelter = createSmelter(['rs:silver_ore'], 20);
        void smelt(smelter.player, smeltable('rs:silver_bar'), 5);
        await smelter.advance(20);
        expect(smelter.messages()).toEqual([
            'You place a lump of silver in the furnace.',
            'You retrieve a bar of silver from the furnace.',
            'You have run out of silver ore to smelt.',
        ]);

        const one = createSmelter(['rs:silver_ore'], 20);
        void smelt(one.player, smeltable('rs:silver_bar'), 1);
        await one.advance(20);
        expect(one.messages().at(-1)).toBe('You retrieve a bar of silver from the furnace.');
    });

    it('ends a batch of a bar of two ores without a word', async () => {
        const smelter = createSmelter(ores(1, 'rs:copper_ore', 'rs:tin_ore'));
        void smelt(smelter.player, smeltable('rs:bronze_bar'), 5);
        await smelter.advance(20);
        expect(smelter.held('rs:bronze_bar')).toBe(1);
        expect(smelter.messages()).toEqual(['You smelt the copper and tin together in the furnace.', 'You retrieve a bar of bronze.']);
    });
});

describe('iron', () => {
    afterEach(() => {
        roll = 0.9;
    });

    it('fails half the time: the ore used, no bar and no experience', async () => {
        roll = 0.2;
        const smelter = createSmelter(['rs:iron_ore']);
        void smelt(smelter.player, smeltable('rs:iron_bar'), 1);
        await smelter.advance(PLAYED + SMELT_PRODUCT_TICKS);

        expect(smelter.held('rs:iron_ore')).toBe(0);
        expect(smelter.held('rs:iron_bar')).toBe(0);
        expect(smelter.player.skills.addExp).not.toHaveBeenCalled();
        expect(smelter.messages()).toEqual(['You smelt the iron in the furnace.', 'The ore is too impure and you fail to refine it.']);
        expect(smelter.player.playAnimation).toHaveBeenCalledTimes(2);
    });

    it('succeeds the other half', async () => {
        roll = 0.5;
        const smelter = createSmelter(['rs:iron_ore']);
        void smelt(smelter.player, smeltable('rs:iron_bar'), 1);
        await smelter.advance(PLAYED + SMELT_PRODUCT_TICKS);

        expect(smelter.held('rs:iron_bar')).toBe(1);
        expect(smelter.player.skills.addExp).toHaveBeenCalledWith(expect.anything(), 12.5);
        expect(smelter.messages()).toContain('You retrieve a bar of iron.');
    });

    it('never fails with a ring of forging, which spends a charge each bar and melts after 140', async () => {
        roll = 0;
        const smelter = createSmelter(['rs:iron_ore', 'rs:iron_ore'], 99, { ring: 'rs:ring_of_forging' });
        smelter.player.savedMetadata.ringOfForging = RING_OF_FORGING_CHARGES - 2;
        void smelt(smelter.player, smeltable('rs:iron_bar'), 2);
        await smelter.advance(PLAYED + SMELT_PRODUCT_TICKS);
        expect(smelter.held('rs:iron_bar')).toBe(1);
        expect(smelter.player.savedMetadata.ringOfForging).toBe(RING_OF_FORGING_CHARGES - 1);
        expect(smelter.player.equipment.remove).not.toHaveBeenCalled();

        await smelter.advance(SMELT_NEXT_TICKS + SMELT_PRODUCT_TICKS);
        expect(smelter.held('rs:iron_bar')).toBe(2);
        expect(smelter.player.savedMetadata.ringOfForging).toBe(0);
        expect(smelter.player.equipment.remove).toHaveBeenCalled();
        expect(smelter.messages()).toContain('Your Ring of Forging has melted.');
    });
});

describe('gold', () => {
    it('gives 22.5 experience, and 56.2 in goldsmith gauntlets', async () => {
        const bare = createSmelter(['rs:gold_ore']);
        void smelt(bare.player, smeltable('rs:gold_bar'), 1);
        await bare.advance(PLAYED + SMELT_PRODUCT_TICKS);
        expect(bare.player.skills.addExp).toHaveBeenCalledWith(expect.anything(), 22.5);

        const gloved = createSmelter(['rs:gold_ore'], 99, { hands: 'rs:goldsmith_gauntlet' });
        void smelt(gloved.player, smeltable('rs:gold_bar'), 1);
        await gloved.advance(PLAYED + SMELT_PRODUCT_TICKS);
        expect(gloved.player.skills.addExp).toHaveBeenCalledWith(expect.anything(), GOLDSMITH_GAUNTLETS_GOLD_XP);
    });
});

describe('an ore used on a furnace', () => {
    const use = (smelter: ReturnType<typeof createSmelter>, key: string) =>
        void smeltOre({ player: smelter.player, item: { itemId: gameId(key), amount: 1 } } as unknown as Parameters<typeof smeltOre>[0]);

    it('smelts one bar and no more', async () => {
        const smelter = createSmelter(ores(2, 'rs:copper_ore', 'rs:tin_ore'), 1);
        use(smelter, 'rs:tin_ore');
        await smelter.advance(15);
        expect([smelter.held('rs:bronze_bar'), smelter.held('rs:copper_ore')]).toEqual([1, 1]);
    });

    it('makes steel of iron with two coal at level 30, and iron without them', async () => {
        const made = async (level: number, ...held: string[]) => {
            const smelter = createSmelter(held, level);
            use(smelter, 'rs:iron_ore');
            await smelter.advance(6);
            return [smelter.held('rs:steel_bar'), smelter.held('rs:iron_bar')];
        };
        expect(await made(30, 'rs:iron_ore', 'rs:coal', 'rs:coal')).toEqual([1, 0]);
        expect(await made(29, 'rs:iron_ore', 'rs:coal', 'rs:coal')).toEqual([0, 1]);
        expect(await made(30, 'rs:iron_ore', 'rs:coal')).toEqual([0, 1]);
    });

    it('takes coal to mean steel, and says what it lacks', async () => {
        const smelter = createSmelter(['rs:coal', 'rs:coal']);
        use(smelter, 'rs:coal');
        expect(smelter.messages()).toEqual(['You need at least 1 Iron ore and 2 Coal to smelt a steel bar.']);
    });

    it("smelts the Family Crest's perfect gold, 22.5 experience even in the gauntlets", async () => {
        const smelter = createSmelter(['rs:perfect_gold_ore'], 40, { hands: 'rs:goldsmith_gauntlet' });
        use(smelter, 'rs:perfect_gold_ore');
        await smelter.advance(6);
        expect(smelter.held('rs:perfect_gold_bar')).toBe(1);
        expect(smelter.player.skills.addExp).toHaveBeenCalledWith(expect.anything(), 22.5);
    });
});

describe('the bars', () => {
    it('silver gives 13.7 experience', () => {
        expect(bar('rs:silver_bar').experience).toBe(13.7);
    });

    it("are screen 311's nine, bronze's model sent too", () => {
        expect(widgetItems.map(item => item.slot.modelId)).toEqual([4, 5, 6, 7, 8, 9, 10, 11, 12]);
        expect(widgetItems[0].bar.barId).toBe(gameId('rs:bronze_bar'));
    });

    it("map screen 311's links: X, 10, 5, 1 from child 13", () => {
        expect(widgetButtonIds.get(13)).toMatchObject({ takesInput: true, bar: { barId: gameId('rs:bronze_bar') } });
        expect(widgetButtonIds.get(14)).toMatchObject({ count: 10 });
        expect(widgetButtonIds.get(15)).toMatchObject({ count: 5 });
        expect(widgetButtonIds.get(16)).toMatchObject({ count: 1 });
        expect(widgetButtonIds.get(48)).toMatchObject({ count: 1, bar: { barId: gameId('rs:runite_bar') } });
    });

    it('are smelted at every loc the cache gives "Smelt"', () => {
        expect(furnaceIds).toEqual(expect.arrayContaining([2781, 4304, 4305, 6189, 9390, 11010, 11666, 12100, 12809, 14921, 18497]));
    });
});

describe('a bar behind a quest', () => {
    const QUEST = 'rs:the_knights_sword';
    const BRONZE = smeltable('rs:bronze_bar');
    const GATED: Smeltable = { ...BRONZE, bar: { ...BRONZE.bar, quest: QUEST } };
    const withQuests = (smelter: ReturnType<typeof createSmelter>, quests: { questId: string; complete: boolean }[]) =>
        Object.assign(smelter.player, { quests });

    it('is allowed with no quest at all, whatever the player has done', () => {
        expect(questAllows(withQuests(createSmelter([]), []), BRONZE.bar)).toBe(true);
    });

    it('is refused before the quest, and while it is under way', () => {
        const smelter = createSmelter([]);
        expect(questAllows(withQuests(smelter, []), GATED.bar)).toBe(false);
        expect(questAllows(withQuests(smelter, [{ questId: QUEST, complete: false }]), GATED.bar)).toBe(false);
    });

    it('is made of the ore used on a furnace, after the quest and not before', async () => {
        for (const complete of [false, true]) {
            const smelter = createSmelter(['rs:blurite_ore'], 8);
            withQuests(smelter, [{ questId: QUEST, complete }]);
            void smeltOre({ player: smelter.player, item: { itemId: gameId('rs:blurite_ore'), amount: 1 } } as Parameters<
                typeof smeltOre
            >[0]);
            await smelter.advance(6);
            expect([smelter.held('rs:blurite_ore'), smelter.held('rs:blurite_bar')]).toEqual(complete ? [0, 1] : [1, 0]);
        }
    });

    it('is not smelted, the ore kept, until the quest is complete', async () => {
        const smelter = createSmelter(ores(1, 'rs:copper_ore', 'rs:tin_ore'));
        withQuests(smelter, [{ questId: QUEST, complete: false }]);
        await smelt(smelter.player, GATED, 1);
        expect(smelter.player.playAnimation).not.toHaveBeenCalled();

        withQuests(smelter, [{ questId: QUEST, complete: true }]);
        void smelt(smelter.player, GATED, 1);
        await smelter.advance(PLAYED + SMELT_PRODUCT_TICKS);
        expect(smelter.held('rs:bronze_bar')).toBe(1);
    });
});

describe('cannonballs', () => {
    const cast = (smelter: ReturnType<typeof createSmelter>, complete = true) => {
        Object.assign(smelter.player, { quests: [{ questId: 'rs:dwarf_cannon', progress: complete ? 'complete' : 10, complete }] });
        return smeltCannonballs({ player: smelter.player } as Parameters<typeof smeltCannonballs>[0]);
    };

    it('need Smithing 35, an ammo mould and Dwarf Cannon done', async () => {
        const underWay = createSmelter(['rs:steel_bar', 'rs:ammo_mould']);
        await cast(underWay, false);
        expect(underWay.messages()).toEqual(['You need to complete Dwarf Cannon to make cannonballs.']);
        expect(underWay.held('rs:steel_bar')).toBe(1);

        const low = createSmelter(['rs:steel_bar', 'rs:ammo_mould'], 34);
        await cast(low);
        expect(low.messages()).toEqual(['You need a Smithing level of 35 to make cannonballs.']);

        const noMould = createSmelter(['rs:steel_bar']);
        await cast(noMould);
        expect(noMould.messages()).toEqual(['You need a cannonball mould to make cannonballs.']);
    });

    it('heat, pour, cool and come out of the mould: four cannonballs for a steel bar and 25.6 experience', async () => {
        const smelter = createSmelter(['rs:steel_bar', 'rs:ammo_mould']);
        void cast(smelter);
        expect(smelter.messages()).toEqual(['You heat the steel bar into a liquid state.']);
        expect(smelter.player.playAnimation).toHaveBeenLastCalledWith(899);
        expect(smelter.player.outgoingPackets.playSound).toHaveBeenCalledWith(2725);

        await smelter.advance(PLAYED + CANNONBALL_P_DELAYS[0]);
        expect(smelter.messages()).toHaveLength(1);
        await smelter.advance(1);
        expect(smelter.messages()).toHaveLength(2);
        expect(smelter.player.playAnimation).toHaveBeenLastCalledWith(827);
        await smelter.advance(CANNONBALL_P_DELAYS[1] + 2);
        expect(smelter.messages()[2]).toBe('The molten metal cools slowly to form 4 cannonballs.');
        expect(smelter.held('rs:steel_bar')).toBe(1);

        await smelter.advance(CANNONBALL_P_DELAYS[2] + 2);
        expect(smelter.messages()[3]).toBe('You remove the cannonballs from the mould.');
        expect(smelter.held('rs:steel_bar')).toBe(0);
        expect(smelter.player.giveItem).toHaveBeenCalledWith({ itemId: gameId('rs:cannonball'), amount: 4 });
        expect(smelter.player.skills.addExp).toHaveBeenCalledWith(expect.anything(), CANNONBALL_XP);
    });
});
