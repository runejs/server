import { gameId } from '@engine/config/item-keys';
import { createPlayerHarness } from '@engine/world/actor/player/utils/_testing';
import { turnClock } from '@engine/world/actor/tick-queue';
import { Position } from '@engine/world/position';
import { markInCombat } from '@plugins/combat/core/combat-state';
import * as hits from '@plugins/combat/core/hits';
import * as turning from '@plugins/combat/core/turn-on';
import * as pockets from './thieving';
import thieving from './thieving.plugin';

const world: { npcList: unknown[]; playerList: unknown[] } = { npcList: [], playerList: [] };
jest.mock('@engine/world', () => ({
    get activeWorld() {
        return world;
    },
}));
jest.mock('@engine/world/map/line-of-sight', () => ({ hasLineOfSight: () => true }));
// What the two show and sound like as the hit comes: their weapons and the NPC configs, which are not loaded here
jest.mock('@plugins/combat/core/attack-styles', () => ({ blockAnimationFor: () => 424 }));
jest.mock('@plugins/combat/core/npc-attacks', () => ({ swingAnimationOf: () => undefined }));
jest.mock('@plugins/combat/core/sounds', () => ({ npcSoundsOf: () => ({}) }));
jest.mock('./stall-memory', () => ({ rememberStallTheft: jest.fn() }));

const BAKERS_STALL = 2561;
const SILK_STALL = 2560;
const ATTEMPT = 'You attempt to steal some silk from the silk stall.';

const createThief = (level: number, { full = false } = {}) => {
    const harness = createPlayerHarness();
    const said: string[] = [];
    const boxes: string[] = [];
    const heard: unknown[] = [];
    Object.assign(harness.player, {
        walkTrigger: null,
        metadata: {},
        inventory: { isFull: () => full, canFit: () => true },
        skills: { getLevel: () => level, addExp: jest.fn(), hitpoints: { level: 10 } },
        sendMessage: (text: string, box?: boolean) => (box ? boxes : said).push(text),
        playSound: (sound: unknown) => heard.push(sound),
        playGraphics: jest.fn(),
        getMorphedNpcDetails: () => null,
    });
    /** One of the world's ticks: the player's delays and queue, and what they do in it. */
    const tick = (action?: () => void): Promise<void> => harness.advance(1, action);
    const does = (option: string, details: object) => {
        const hooks = thieving.hooks as unknown as { options: string | string[]; handler: (action: unknown) => unknown }[];
        const hook = hooks.find(({ options }) => [options].flat().includes(option))!;
        return tick(() => void hook.handler({ player: harness.player, ...details }));
    };
    return {
        ...harness,
        said,
        boxes,
        heard,
        tick,
        steal: (objectId: number) => does('steal-from', { object: { objectId, x: 3222, y: 3219, level: 0 } }),
        pick: (npc: unknown) => does('pickpocket', { npc }),
        /** What a click on the ground does while the player is held (walk.packet.ts). */
        triesToWalk: () => (harness.player as unknown as { walkTrigger: (() => void) | null }).walkTrigger?.(),
    };
};

const npcOf = (key: string) => {
    const { player: npc } = createPlayerHarness();
    return Object.assign(npc, {
        key,
        exists: true,
        size: 1,
        position: new Position(3222, 3217, 0),
        say: jest.fn(),
        playAnimation: jest.fn(),
        skills: { hitpoints: { level: 10 } },
        metadata: {},
    });
};

beforeEach(() => {
    world.npcList = [];
    turnClock.tick += 1000;
    jest.spyOn(hits, 'dealDamage').mockImplementation(() => undefined);
    jest.spyOn(turning, 'turnOn').mockReturnValue(true);
});
afterEach(() => jest.restoreAllMocks());

describe("a stall's checks come in Lost City's order: the fight, the attempt, the level, the pack, then who sees it (review thieving 25)", () => {
    it('a thief below the level is told so, a guard looking on', async () => {
        const guard = npcOf('rs:guard:2');
        world.npcList = [guard];
        const thief = createThief(19);
        await thief.steal(SILK_STALL);
        expect(thief.said).toEqual([ATTEMPT]);
        expect(thief.boxes).toEqual(['You need to be level 20 to steal from the silk stall.']);
        expect(guard.say).not.toHaveBeenCalled();
    });

    it('one with a full pack too', async () => {
        const guard = npcOf('rs:guard:2');
        world.npcList = [guard];
        const thief = createThief(20, { full: true });
        await thief.steal(SILK_STALL);
        expect(thief.boxes).toEqual(['Your inventory is too full to hold any more.']);
        expect(guard.say).not.toHaveBeenCalled();
    });

    it('and one who could is shouted at, the attempt said (recorded, OSRS cap1554 t869)', async () => {
        const guard = npcOf('rs:guard:2');
        world.npcList = [guard];
        const thief = createThief(20);
        await thief.steal(SILK_STALL);
        expect(thief.said).toEqual([ATTEMPT]);
        expect(guard.say).toHaveBeenCalledWith('Hey! Get your hands off there!');
        expect(turning.turnOn).toHaveBeenCalledTimes(1);
    });
});

it.each([
    [9, ["You can't steal from the market stall during combat!"]],
    [10, [ATTEMPT]],
])('a stall is closed for ten ticks after a fight: %i on (review thieving 26)', async (ticks, said) => {
    const thief = createThief(20);
    markInCombat(thief.player);
    for (let each = 0; each < ticks; each++) {
        await thief.tick();
    }
    await thief.steal(SILK_STALL);
    expect(thief.said).toEqual(said);
});

it.each([
    ['rs:bread', 2],
    ['rs:cake:0', 1],
])('%s makes the sound %i times (recorded for bread, OSRS cap1554 t1103 and t1104; review thieving 27)', async (item, times) => {
    jest.spyOn(pockets, 'rollOne').mockReturnValue({ item, min: 1, max: 1, weight: 1, message: 'some food' });
    const thief = createThief(5);
    await thief.steal(BAKERS_STALL);
    expect(thief.heard).toEqual(['rs:sound/pick']);
    await thief.tick();
    expect(thief.carried()).toEqual([gameId(item)]);
    expect(thief.heard).toEqual(new Array(times).fill('rs:sound/pick'));
});

describe('a hand in a pocket', () => {
    it('holds the thief until it is known how it went (review thieving 21)', async () => {
        jest.spyOn(pockets, 'pickpocketSucceeds').mockReturnValue(true);
        const robbed = jest.spyOn(pockets, 'robPocket').mockImplementation(() => undefined);
        const thief = createThief(99);
        await thief.pick(npcOf('rs:man'));
        expect(thief.delayManager.isDelayed()).toBe(true);
        expect(robbed).not.toHaveBeenCalled();
        await thief.tick();
        expect(robbed).toHaveBeenCalledTimes(1);
        expect(thief.delayManager.isDelayed()).toBe(false);
    });

    it('caught, says "You\'re stunned!" to each tick\'s try at walking, until the birds are gone (review thieving 20)', async () => {
        jest.spyOn(pockets, 'pickpocketSucceeds').mockReturnValue(false);
        const thief = createThief(99);
        await thief.pick(npcOf('rs:man'));
        await thief.tick();
        expect(thief.said).toContain("You fail to pick the man's pocket.");
        expect(thief.delayManager.isDelayed()).toBe(true);
        await thief.tick();
        await thief.tick();
        expect(thief.said[thief.said.length - 1]).toBe("You've been stunned!");
        const before = thief.said.length;
        thief.triesToWalk();
        thief.triesToWalk();
        await thief.tick();
        thief.triesToWalk();
        expect(thief.said.slice(before)).toEqual(["You're stunned!", "You're stunned!"]);
        for (let each = 0; each < 8; each++) {
            await thief.tick();
        }
        thief.triesToWalk();
        expect(thief.said.length).toBe(before + 2);
        expect(thief.delayManager.isDelayed()).toBe(false);
    });
});

describe('what is said of seeds, on film in November 2006', () => {
    it.each([
        ['rs:potato_seed', 3, 'You steal 3 potato seeds.'],
        ['rs:nasturtium_seed', 1, 'You steal 1 nasturtium seed.'],
    ])("a Master Farmer's %s, %i of them", (item, amount, line) => {
        const pocket = pockets.pocketOf('rs:master_farmer')!;
        const found = pocket.loot.find(loot => loot.item === item)! as pockets.Loot;
        // Every roll comes out as the row and the amount asked for
        jest.spyOn(pockets, 'rollOne').mockReturnValue({ ...found, min: amount, max: amount });
        const thief = createThief(38);
        pockets.robPocket(thief.player, pocket);
        expect(thief.said).toEqual(["You pick the Master Farmer's pocket.", line]);
    });

    it("the attempt at Draynor's seed stall", async () => {
        jest.spyOn(pockets, 'rollOne').mockReturnValue(null);
        const thief = createThief(27);
        await thief.steal(7053);
        expect(thief.said).toEqual(["You attempt to steal some seeds from the seed merchant's stall."]);
    });
});
