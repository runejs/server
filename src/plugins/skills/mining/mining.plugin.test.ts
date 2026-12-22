import { gameId } from '@engine/config/item-keys';
import { turnClock } from '@engine/world/actor/tick-queue';
import { createPlayerHarness } from '@engine/world/actor/player/utils/_testing';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import { showStage } from '@plugins/objects/staged-object';
import * as chance from './chance';
import { MINING_MESSAGES, MINING_SOUNDS, PROSPECT_MESSAGES } from './mining.constants';
import mining from './mining.plugin';
import prospecting from './prospecting.plugin';
import { CREST_MINE, ROCKS2 } from './rocks';

jest.mock('@plugins/objects/staged-object', () => ({ showStage: jest.fn(), stageStillThere: () => true }));
jest.mock('@engine/world', () => ({ activeWorld: undefined }));
jest.mock('./chance', () => ({
    ...jest.requireActual('./chance'),
    rollOre: jest.fn(() => false),
    rollForGem: jest.fn(() => false),
    rollMiningGem: jest.fn(() => null),
    rollGemRock: jest.fn(() => false),
    rollGemRockGem: jest.fn(),
}));

const mocked = chance as jest.Mocked<typeof chance>;

const BRONZE = gameId('rs:bronze_pickaxe');
const RUNE = gameId('rs:rune_pickaxe');
const COPPER = 2090;
const COPPER_2 = 2091;
const GEM_ROCK = 2111;
const ESSENCE = 2491;

type Handler = (details: unknown) => unknown;
const handlerOf = (plugin: { hooks: unknown[] }, objectId: number, option: string): Handler =>
    (plugin.hooks as Array<{ objectIds: number[]; options: string[]; handler: Handler }>).find(
        hook => hook.objectIds.includes(objectId) && hook.options.includes(option),
    )!.handler;

interface Setup {
    level?: number;
    baseLevel?: number;
    inventory?: number[];
    wielded?: number;
    neck?: number;
    space?: boolean;
    at?: Position;
}

/**
 * A miner beside a rock, with the world's tick counted as the game counts it, and everything the plugin asks of the
 * player recorded with the tick it came on.
 */
const createMiner = (setup: Setup = {}) => {
    const harness = createPlayerHarness({ inventory: setup.inventory ?? [] });
    const log: Array<{ tick: number; what: string; value: unknown }> = [];
    const record = (what: string) =>
        jest.fn((value?: unknown) => {
            log.push({ tick: turnClock.tick, what, value });
            return true;
        });
    const equipment: Record<string, { itemId: number; amount: number }> = {};
    if (setup.wielded) {
        equipment.main_hand = { itemId: setup.wielded, amount: 1 };
    }
    if (setup.neck) {
        equipment.neck = { itemId: setup.neck, amount: 1 };
    }
    const hidden: LandscapeObject[] = [];
    Object.assign(harness.player, {
        position: setup.at ?? new Position(3222, 3218, 0),
        inventory: { hasSpace: () => setup.space ?? true, has: (itemId: number) => harness.carried().includes(itemId) },
        getEquippedItem: (slot: string) => equipment[slot] ?? null,
        skills: {
            getLevel: jest.fn((_skill: unknown, base?: boolean) => (base ? (setup.baseLevel ?? setup.level ?? 1) : (setup.level ?? 1))),
            addExp: jest.fn((_skill: unknown, exp: number) => log.push({ tick: turnClock.tick, what: 'exp', value: exp })),
        },
        instance: {
            replaceGameObject: jest.fn((empty: number, object: LandscapeObject, respawn: number) => {
                hidden.push(object);
                log.push({ tick: turnClock.tick, what: 'empty', value: [empty, respawn] });
            }),
            getTileModifications: () => ({ mods: { hiddenObjects: hidden } }),
        },
        playAnimation: record('anim'),
        stopAnimation: jest.fn(() => log.push({ tick: turnClock.tick, what: 'anim', value: -1 })),
        playSound: record('sound'),
        sendMessage: jest.fn((text: string, mesbox?: boolean) => {
            log.push({ tick: turnClock.tick, what: mesbox ? 'mesbox' : 'message', value: text });
            return Promise.resolve(true);
        }),
        giveItem: record('item'),
    });

    /** The world's ticks, the player's turn in each in progress as the game plays it. */
    const advance = async (ticks = 1, duringTick?: () => void): Promise<void> => {
        for (let i = 0; i < ticks; i++) {
            turnClock.tick++;
            turnClock.inProgress = true;
            await harness.advance(1, i === 0 ? duringTick : undefined);
            turnClock.inProgress = false;
        }
    };

    const start = (objectId: number, option = 'mine', plugin: { hooks: unknown[] } = mining as { hooks: unknown[] }) => {
        const object = { objectId, x: 3222, y: 3219, level: 0, type: 10, orientation: 0 } as LandscapeObject;
        void handlerOf(plugin, objectId, option)({ player: harness.player, object, position: new Position(3222, 3219, 0) });
        return object;
    };

    const at = (what: string) => log.filter(entry => entry.what === what);
    const ticksOf = (what: string, value?: unknown) =>
        at(what)
            .filter(entry => value === undefined || entry.value === value)
            .map(entry => entry.tick - startTick);
    let startTick = 0;
    /** The op runs in the player's turn, as an interaction does on arrival: that tick is tick 0. */
    const begin = async (objectId: number, option?: string, plugin?: { hooks: unknown[] }): Promise<void> => {
        startTick = turnClock.tick + 1;
        await advance(1, () => start(objectId, option, plugin));
    };

    return { ...harness, log, at, ticksOf, advance, begin };
};

beforeEach(() => {
    jest.clearAllMocks();
    mocked.rollOre.mockReturnValue(false);
    mocked.rollForGem.mockReturnValue(false);
    mocked.rollMiningGem.mockReturnValue(null);
    mocked.rollGemRock.mockReturnValue(false);
    turnClock.tick += 1000;
});

describe('the swing and its pace', () => {
    it('swings a tick after the op, with the pickaxe animation and the line', async () => {
        const miner = createMiner({ inventory: [BRONZE] });
        await miner.begin(COPPER);
        await miner.advance(1);
        expect(miner.ticksOf('message', MINING_MESSAGES.SWING)).toEqual([1]);
        expect(miner.ticksOf('anim', 625)).toEqual([1]);
    });

    it('rolls with a bronze pickaxe at ticks 7, 15 and 23, the animation again on each', async () => {
        const miner = createMiner({ inventory: [BRONZE] });
        await miner.begin(COPPER);
        await miner.advance(24);
        expect(mocked.rollOre.mock.calls.length).toBe(3);
        expect(miner.ticksOf('anim', 625)).toEqual([1, 7, 15, 23]);
    });

    it('rolls with a rune pickaxe at ticks 2, 5 and 8', async () => {
        const miner = createMiner({ level: 41, inventory: [RUNE] });
        await miner.begin(COPPER);
        await miner.advance(9);
        expect(miner.ticksOf('anim', 624)).toEqual([1, 2, 5, 8]);
        expect(mocked.rollOre.mock.calls.length).toBe(3);
    });

    it('rolls the same odds whatever the pickaxe', async () => {
        const bronze = createMiner({ level: 41, inventory: [BRONZE] });
        await bronze.begin(COPPER);
        await bronze.advance(8);
        const rune = createMiner({ level: 41, inventory: [RUNE] });
        await rune.begin(COPPER);
        await rune.advance(3);
        const [first, second] = mocked.rollOre.mock.calls;
        expect(first).toEqual(second);
        expect(first).toHaveLength(2);
    });

    it('plays mine_quick every tick from the tick after the swing', async () => {
        const miner = createMiner({ inventory: [BRONZE] });
        await miner.begin(COPPER);
        await miner.advance(10);
        expect(miner.ticksOf('sound', MINING_SOUNDS.SWING)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10]);
        expect(miner.at('sound').map(entry => entry.value)).not.toContain(3220);
    });
});

describe('a wielded pickaxe', () => {
    it('mines as one in the inventory does', async () => {
        const miner = createMiner({ wielded: BRONZE });
        await miner.begin(COPPER);
        await miner.advance(8);
        expect(miner.at('mesbox')).toEqual([]);
        expect(mocked.rollOre).toHaveBeenCalledTimes(1);
    });

    it('is the one swung when it is the best', async () => {
        const miner = createMiner({ level: 41, wielded: RUNE, inventory: [BRONZE] });
        await miner.begin(COPPER);
        await miner.advance(2);
        expect(miner.ticksOf('anim', 624)).toEqual([1, 2]);
    });
});

describe('the ore', () => {
    it('comes with the mine sound, the line and the experience, and the rock empties', async () => {
        mocked.rollOre.mockReturnValue(true);
        const miner = createMiner({ inventory: [BRONZE] });
        await miner.begin(COPPER);
        await miner.advance(10);
        expect(miner.ticksOf('sound', MINING_SOUNDS.ORE)).toEqual([7]);
        expect(miner.ticksOf('message', 'You manage to mine some copper.')).toEqual([7]);
        expect(miner.ticksOf('item', 'rs:copper_ore')).toEqual([7]);
        expect(miner.at('exp').map(entry => entry.value)).toEqual([17.5]);
        expect(miner.at('empty').map(entry => entry.value)).toEqual([[450, 10]]);
        expect(miner.at('anim').at(-1)?.value).toBe(-1);
        expect(mocked.rollOre).toHaveBeenCalledTimes(1);
    });

    it('empties the second rock of a pair to rocks2', async () => {
        mocked.rollOre.mockReturnValue(true);
        const miner = createMiner({ inventory: [BRONZE] });
        await miner.begin(COPPER_2);
        await miner.advance(8);
        expect(miner.at('empty').map(entry => entry.value)).toEqual([[ROCKS2, 10]]);
    });

    it('is perfect gold in the Family Crest mine', async () => {
        mocked.rollOre.mockReturnValue(true);
        const miner = createMiner({ level: 40, inventory: [BRONZE], at: new Position(CREST_MINE.minX, CREST_MINE.minY, 0) });
        await miner.begin(2098);
        await miner.advance(8);
        expect(miner.at('item').map(entry => entry.value)).toEqual(['rs:perfect_gold_ore']);
    });

    it('is plain gold elsewhere', async () => {
        mocked.rollOre.mockReturnValue(true);
        const miner = createMiner({ level: 40, inventory: [BRONZE] });
        await miner.begin(2098);
        await miner.advance(8);
        expect(miner.at('item').map(entry => entry.value)).toEqual(['rs:gold_ore']);
    });
});

describe('the quarry', () => {
    it('gives the biggest piece that comes, with its own line and experience, and the rock is whole after nine ticks', async () => {
        // Ten kilograms missed, five taken
        mocked.rollOre.mockReturnValueOnce(false).mockReturnValueOnce(true);
        const miner = createMiner({ level: 35, inventory: [BRONZE] });
        await miner.begin(10946);
        await miner.advance(8);
        expect(miner.at('item').map(entry => entry.value)).toEqual(['rs:sandstone_5kg']);
        expect(miner.at('exp').map(entry => entry.value)).toEqual([50]);
        expect(miner.at('message').map(entry => entry.value)).toContain('You manage to quarry some sandstone.');
        expect(jest.mocked(showStage).mock.calls.map(([, rock, next, ticks]) => [rock.objectId, next, ticks])).toEqual([[10946, 10944, 9]]);
    });

    it('takes a second piece from a limestone rock that has two left', async () => {
        mocked.rollOre.mockReturnValue(true);
        const miner = createMiner({ level: 10, inventory: [BRONZE] });
        await miner.begin(4028);
        await miner.advance(8);
        expect(miner.at('item').map(entry => entry.value)).toEqual(['rs:limestone']);
        expect(jest.mocked(showStage).mock.calls.map(([, rock, next, ticks]) => [rock.objectId, next, ticks])).toEqual([[4028, 4029, 19]]);
    });
});

describe('a gem while mining', () => {
    it('takes the place of the ore roll: the gem and its line, no experience, and the rock stays', async () => {
        mocked.rollForGem.mockReturnValueOnce(true);
        mocked.rollMiningGem.mockReturnValueOnce(chance.MINING_GEMS[3]);
        const miner = createMiner({ inventory: [BRONZE] });
        await miner.begin(COPPER);
        await miner.advance(8);
        expect(miner.at('item').map(entry => entry.value)).toEqual(['rs:uncut_sapphire']);
        expect(miner.at('message').map(entry => entry.value)).toContain('You just found a Sapphire!');
        expect(miner.at('exp')).toEqual([]);
        expect(miner.at('empty')).toEqual([]);
        expect(mocked.rollOre).not.toHaveBeenCalled();
        await miner.advance(8);
        expect(mocked.rollOre).toHaveBeenCalledTimes(1);
    });

    it('is rolled at one in 86 with a charged glory worn', async () => {
        const miner = createMiner({ inventory: [BRONZE], neck: gameId('rs:amulet_of_glory:charged_4') });
        await miner.begin(COPPER);
        await miner.advance(8);
        expect(mocked.rollForGem).toHaveBeenCalledWith(true);
    });

    it('is rolled at one in 256 with an uncharged glory', async () => {
        const miner = createMiner({ inventory: [BRONZE], neck: gameId('rs:amulet_of_glory') });
        await miner.begin(COPPER);
        await miner.advance(8);
        expect(mocked.rollForGem).toHaveBeenCalledWith(false);
    });
});

describe('the gem rock', () => {
    it('gives a gem with found_gem, its line and 65 experience, and empties to rocks2', async () => {
        mocked.rollGemRock.mockReturnValue(true);
        mocked.rollGemRockGem.mockReturnValue(chance.GEM_ROCK_GEMS[1]);
        const miner = createMiner({ level: 40, inventory: [BRONZE] });
        await miner.begin(GEM_ROCK);
        await miner.advance(8);
        expect(miner.ticksOf('sound', MINING_SOUNDS.GEM)).toEqual([7]);
        expect(miner.at('item').map(entry => entry.value)).toEqual(['rs:uncut_jade']);
        expect(miner.at('message').map(entry => entry.value)).toContain('You just mined a piece of Jade!');
        expect(miner.at('exp').map(entry => entry.value)).toEqual([65]);
        expect(miner.at('empty').map(entry => entry.value)).toEqual([[ROCKS2, 200]]);
        expect(mocked.rollForGem).not.toHaveBeenCalled();
    });
});

describe('the Rune Essence rock', () => {
    it('yields every roll without a line, and never empties', async () => {
        const miner = createMiner({ inventory: [BRONZE] });
        await miner.begin(ESSENCE);
        await miner.advance(16);
        expect(miner.at('item').map(entry => entry.value)).toEqual(['rs:rune_essence', 'rs:rune_essence']);
        expect(miner.at('message').map(entry => entry.value)).toEqual([MINING_MESSAGES.SWING]);
        expect(miner.at('empty')).toEqual([]);
    });

    it('gives pure essence by the base level, not a boosted one', async () => {
        const boosted = createMiner({ level: 32, baseLevel: 29, inventory: [BRONZE] });
        await boosted.begin(ESSENCE);
        await boosted.advance(8);
        expect(boosted.at('item').map(entry => entry.value)).toEqual(['rs:rune_essence']);

        const based = createMiner({ level: 30, baseLevel: 30, inventory: [BRONZE] });
        await based.begin(ESSENCE);
        await based.advance(8);
        expect(based.at('item').map(entry => entry.value)).toEqual(['rs:pure_essence']);
    });
});

describe('refusals', () => {
    it('says a full inventory in a mesbox, with no sound', async () => {
        const miner = createMiner({ inventory: [BRONZE], space: false });
        await miner.begin(COPPER);
        await miner.advance(3);
        expect(miner.at('mesbox').map(entry => entry.value)).toEqual(['Your inventory is too full to hold any more copper.']);
        expect(miner.at('sound')).toEqual([]);
        expect(miner.ticksOf('message', MINING_MESSAGES.SWING)).toEqual([]);
    });

    it('checks the inventory before the level', async () => {
        const miner = createMiner({ inventory: [BRONZE], space: false, level: 1 });
        await miner.begin(2102);
        await miner.advance(1);
        expect(miner.at('mesbox').map(entry => entry.value)).toEqual(['Your inventory is too full to hold any more mithril.']);
    });

    it('says a missing pickaxe in a mesbox, in the words of the time', async () => {
        const miner = createMiner();
        await miner.begin(COPPER);
        await miner.advance(1);
        expect(miner.at('mesbox').map(entry => entry.value)).toEqual([
            'You need a pickaxe to mine this rock. You do not have a pickaxe which you have the Mining level to use.',
        ]);
    });

    it('says an empty rock has no ore, with the prospect sound', async () => {
        const miner = createMiner({ inventory: [BRONZE] });
        await miner.begin(ROCKS2);
        await miner.advance(1);
        expect(miner.at('message').map(entry => entry.value)).toEqual(['There is currently no ore available in this rock.']);
        expect(miner.at('sound').map(entry => entry.value)).toEqual([MINING_SOUNDS.PROSPECT]);
    });
});

describe('prospecting', () => {
    const prospect = async (objectId: number) => {
        const miner = createMiner();
        await miner.begin(objectId, 'prospect', prospecting as { hooks: unknown[] });
        await miner.advance(4);
        return miner;
    };

    it('examines, sounds a tick later, and answers two ticks after that', async () => {
        const miner = await prospect(COPPER);
        expect(miner.ticksOf('message', PROSPECT_MESSAGES.START)).toEqual([0]);
        expect(miner.ticksOf('sound', MINING_SOUNDS.PROSPECT)).toEqual([1]);
        expect(miner.ticksOf('message', 'This rock contains copper.')).toEqual([3]);
    });

    it('answers for an empty rock instead of failing', async () => {
        const miner = await prospect(ROCKS2);
        expect(miner.at('message').map(entry => entry.value)).toEqual([PROSPECT_MESSAGES.START, 'There is no ore left in this rock.']);
    });

    it('answers for the essence, blurite and gem rocks', async () => {
        expect((await prospect(ESSENCE)).at('message').at(-1)?.value).toBe('This rock contains unbound Rune Stone essence.');
        expect((await prospect(2110)).at('message').at(-1)?.value).toBe('This rock contains blurite.');
        expect((await prospect(GEM_ROCK)).at('message').at(-1)?.value).toBe('This rock contains gems.');
    });
});
