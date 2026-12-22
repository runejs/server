import * as config from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import * as rng from '@engine/util/rng';
import { createPlayerHarness } from '@engine/world/actor/player/utils/_testing';
import { turnClock } from '@engine/world/actor/tick-queue';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import { rollChop } from './chance';
import woodcutting from './woodcutting.plugin';

const world: { playerList: unknown[] } = { playerList: [] };
jest.mock('@engine/world', () => ({
    get activeWorld() {
        return world;
    },
}));
jest.mock('./chance', () => ({ ...jest.requireActual('./chance'), rollChop: jest.fn(() => false) }));
const rolls = rollChop as jest.MockedFunction<typeof rollChop>;

const BRONZE = gameId('rs:bronze_axe');
const SWING = 'You swing your axe at the tree.';
const TREE = 1276;
const YEW = 1309;

/** A woodcutter beside a tree, everything the plugin asks of them recorded with the tick it came on, counted from the click. */
const createWoodcutter = (level = 60) => {
    const harness = createPlayerHarness({ inventory: [BRONZE] });
    const log: { tick: number; what: string; value: unknown }[] = [];
    let start = 0;
    const record = (what: string, value: unknown) => log.push({ tick: turnClock.tick - start, what, value });
    const hidden: LandscapeObject[] = [];
    const pack = { full: false };
    Object.assign(harness.player, {
        position: new Position(3222, 3218, 0),
        hasItemOnPerson: (itemId: number) => itemId === BRONZE,
        inventory: { isFull: () => pack.full },
        skills: { getLevel: () => level, addExp: (_: unknown, exp: number) => record('exp', exp) },
        instance: {
            replaceGameObject: (stump: number, tree: LandscapeObject, respawn: number) => {
                hidden.push(tree);
                record('stump', [stump, respawn]);
            },
            getTileModifications: () => ({ mods: { hiddenObjects: hidden } }),
            spawnWorldItem: jest.fn(),
        },
        pathfinding: { canMoveTo: () => false },
        playAnimation: (id: number) => record('anim', id),
        stopAnimation: () => record('anim', -1),
        playSound: (sound: string) => record('sound', sound),
        sendMessage: (text: string) => record('message', text),
        giveItem: (item: string) => record('item', item),
    });
    const advance = async (ticks: number, duringTick?: () => void): Promise<void> => {
        for (let i = 0; i < ticks; i++) {
            turnClock.tick++;
            turnClock.inProgress = true;
            await harness.advance(1, i === 0 ? duringTick : undefined);
            turnClock.inProgress = false;
        }
    };
    const click = (objectId: number): Promise<void> =>
        advance(1, () => {
            const object = { objectId, x: 3222, y: 3219, level: 0, type: 10, orientation: 0 } as LandscapeObject;
            const hook = (woodcutting.hooks as unknown as { type: string; handler: (action: unknown) => unknown }[])[0];
            void hook.handler({ player: harness.player, object });
        });
    const begin = async (objectId: number): Promise<void> => {
        start = turnClock.tick + 1;
        await click(objectId);
    };
    const ticksOf = (what: string, value: unknown): number[] =>
        log.filter(entry => entry.what === what && entry.value === value).map(entry => entry.tick);
    return { ...harness, log, pack, advance, begin, click, ticksOf };
};

const NAMES: Record<string, string> = { 'rs:yew_logs': 'Yew logs', 'rs:logs': 'Logs' };

beforeEach(() => {
    jest.spyOn(config, 'findItem').mockImplementation(key => ({ name: NAMES[String(key)] }) as ReturnType<typeof config.findItem>);
    rolls.mockReset().mockReturnValue(false);
    world.playerList = [];
    turnClock.tick += 1000;
});

afterEach(() => jest.restoreAllMocks());

describe('the pace of chopping (OSRS cap1540; Lost City 377 woodcut.rs2; review woodcutting WC-F8)', () => {
    it('swings a tick after the op, rolls two ticks later, then every four, each roll with a swing and a chop', async () => {
        const cutter = createWoodcutter();
        const rolled: number[] = [];
        const from = turnClock.tick + 1;
        rolls.mockImplementation(() => {
            rolled.push(turnClock.tick - from);
            return false;
        });
        await cutter.begin(YEW);
        await cutter.advance(12);
        expect(cutter.ticksOf('message', SWING)).toEqual([1]);
        expect(rolled).toEqual([3, 7, 11]);
        expect(cutter.ticksOf('anim', 879)).toEqual([1, 3, 7, 11]);
        expect(cutter.ticksOf('sound', 'rs:sound/woodchop1')).toEqual([1, 3, 7, 11]);
    });

    it('swings at once on another click before the roll, which still comes when it would have', async () => {
        const cutter = createWoodcutter();
        await cutter.begin(YEW);
        await cutter.advance(4);
        rolls.mockClear();
        // The game drops a weak script when the player clicks anew
        cutter.walkAway();
        await cutter.click(YEW);
        expect(cutter.ticksOf('message', SWING)).toEqual([1, 5]);
        expect(rolls).not.toHaveBeenCalled();
        await cutter.advance(2);
        expect(rolls).toHaveBeenCalledTimes(1);
        // The old chop stopped its axe before the new one swung
        expect(cutter.log.filter(entry => entry.what === 'anim' && entry.tick >= 4).map(entry => entry.value)).toEqual([-1, 879, 879]);
    });

    it('stops for a box that opens in a tick of its own, as a gained level does', async () => {
        const cutter = createWoodcutter();
        await cutter.begin(YEW);
        await cutter.advance(3);
        rolls.mockClear();
        // The box opens as the queue is worked through, after the chop's own wait has ended
        const queue = cutter.tickQueue;
        const work = queue.tick.bind(queue);
        jest.spyOn(queue, 'tick').mockImplementationOnce(() => {
            work();
            cutter.walkAway();
        });
        await cutter.advance(9);
        expect(rolls).not.toHaveBeenCalled();
        expect(cutter.ticksOf('anim', -1)).toEqual([4]);
    });

    it('says the pack is full the tick after the last log (recorded for teak logs)', async () => {
        const cutter = createWoodcutter();
        jest.spyOn(rng, 'random').mockReturnValue(0.99);
        rolls.mockImplementation(() => {
            cutter.pack.full = true;
            return true;
        });
        await cutter.begin(YEW);
        await cutter.advance(6);
        expect(cutter.ticksOf('item', 'rs:yew_logs')).toEqual([3]);
        expect(cutter.ticksOf('message', 'Your inventory is too full to hold any more yew logs.')).toEqual([4]);
        expect(cutter.ticksOf('anim', -1)).toEqual([4]);
    });

    it('stops as the tree falls, which stands again after 120 to 199 ticks, and sooner on a full world', async () => {
        const respawn = async (players: number): Promise<number> => {
            world.playerList = new Array(players).fill({});
            rolls.mockReturnValue(true);
            const cutter = createWoodcutter();
            await cutter.begin(TREE);
            await cutter.advance(6);
            expect(cutter.ticksOf('item', 'rs:logs')).toEqual([3]);
            expect(cutter.ticksOf('anim', -1)).toEqual([3]);
            const [stump, ticks] = cutter.log.find(entry => entry.what === 'stump')!.value as [number, number];
            expect(stump).toBe(1342);
            return ticks;
        };
        const empty = await respawn(0);
        expect(empty).toBeGreaterThanOrEqual(120);
        expect(empty).toBeLessThanOrEqual(199);
        expect(await respawn(2000)).toBeLessThanOrEqual(99);
    });
});
