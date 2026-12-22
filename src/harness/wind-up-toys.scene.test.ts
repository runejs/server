import { gameId } from '@engine/config/item-keys';
import * as rng from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import * as odds from '@engine/world/skill-util/stat-random';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** The clockwork toys through the client, held to OSRS's recording 2598 tick by tick. */
describe('the wind-up toys', () => {
    /** By Lumbridge's church, with a wall a few tiles off. */
    const HOME = [3238, 3222] as const;
    const NORTH = 0;
    const EAST = 1;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let headings: jest.SpyInstance;
    let turns: boolean;
    let heading: number;
    let catches: jest.SpyInstance;
    let said: jest.SpyInstance;
    let heard: jest.SpyInstance;
    let around: jest.SpyInstance;
    let animated: jest.SpyInstance;
    const self = () => scene.world.findPlayer(scene.username)!;
    const xp = () => self().skills.agility.exp;
    const held = () => self().inventory.items.flatMap(item => (item ? [item.itemId] : []));
    const toy = (key: string): Npc | undefined => activeWorld.npcList.find(npc => npc?.exists && npc.key === key) ?? undefined;
    /** What lies where the client last saw it. */
    const lying = (rows: { at: [number, number] | null }[]) => {
        const [x, y] = rows.at(-2)!.at!;
        return self()
            .instance.getTileModifications(new Position(x, y, 0))
            .mods.worldItems.map(({ itemId }) => itemId);
    };

    const windUp = async (key: string) => {
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
        self().teleport(new Position(HOME[0], HOME[1], 0));
        self().giveItem(key);
        await time.advance(3);
        said.mockClear();
        heard.mockClear();
        await player.click('item:0', 'Wind');
        await time.advance(2);
    };
    /** Lets it go and follows it as the client shows it, a row a tick, until it is gone or for `ticks`. */
    const letGo = async (key: string, ticks = 100) => {
        around.mockClear();
        await player.click('item:0', 'Release');
        await time.advance(1);
        const rows: { at: [number, number] | null; sounds: number[]; fell: boolean }[] = [];
        for (let tick = 0; tick < ticks; tick++) {
            // What was sent since the last tick is what the client gets with this one
            const sounds = around.mock.calls.map(([sound]) => sound).filter(sound => sound === 941 || sound === 988);
            const fell = animated.mock.calls.some(([animation]) => animation === 3714);
            around.mockClear();
            animated.mockClear();
            await time.advance(1);
            const seen = (await player.look(15)).entities.find(({ type, name }) => type === 'npc' && name?.startsWith('Toy '));
            rows.push({ at: seen ? [seen.at.x, seen.at.y] : null, sounds, fell });
            if (!seen) {
                break;
            }
        }
        return rows;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 109 });
        scene.placePlayer({ at: { x: HOME[0], y: HOME[1] } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        // The toys go a tile a tick, so only someone running catches up with one
        self().settings.runEnabled = true;
        const roll = rng.randomBetween;
        turns = false;
        heading = EAST;
        // Which way it goes (of four or eight) and whether it turns (one in eight) are the scene's; the rest rolls as ever
        headings = jest.spyOn(rng, 'randomBetween').mockImplementation((low, high) => {
            if (low === 0 && (high === 3 || high === 7)) {
                return heading;
            }
            return low === 1 && high === 8 ? (turns ? 1 : 2) : roll(low, high);
        });
        catches = jest.spyOn(odds, 'statRandom');
        said = jest.spyOn(self().outgoingPackets, 'chatboxMessage');
        heard = jest.spyOn(self().outgoingPackets, 'playSound');
        around = jest.spyOn(self().outgoingPackets, 'playSoundAtPosition');
        animated = jest.spyOn(Npc.prototype, 'playAnimation');
    }, 180_000);

    afterAll(async () => {
        for (const spy of [said, heard, around, animated]) {
            spy.mockRestore();
        }
        headings.mockRestore();
        catches.mockRestore();
        await scene.destroy();
    });

    it.each(['soldier', 'doll', 'mouse'])('winds the %s, with its line and sound', async name => {
        await windUp(`rs:toy_${name}`);
        expect(held()).toEqual([gameId(`rs:toy_${name}_wound`)]);
        expect(said.mock.calls).toEqual([[`You wind up the ${name}.`]]);
        expect(heard.mock.calls.map(([sound]) => sound)).toEqual([989]);
    });

    it('marches the soldier straight on until something stops it, and it falls over', async () => {
        await windUp('rs:toy_soldier');
        const rows = await letGo('rs:toy_soldier');
        const steps = rows.filter(({ sounds }) => sounds.includes(941)).length;
        expect(steps).toBeGreaterThan(1);
        // A tile a tick from the tick it is let go
        expect(rows.slice(0, steps).map(({ at }) => at)).toEqual(Array.from({ length: steps }, (_, step) => [HOME[0] + step + 1, HOME[1]]));
        // Still for a tick, down on the next, and gone the one after
        expect(rows.length).toBe(steps + 3);
        expect(rows.map(({ fell }) => fell).indexOf(true)).toBe(steps + 1);
        expect(rows[steps + 1].sounds).toEqual([988]);
        expect(lying(rows)).toContain(gameId('rs:toy_soldier'));
        expect(held()).toEqual([]);
    });

    it('runs the doll for 75 ticks and leaves it on the ground', async () => {
        await windUp('rs:toy_doll');
        turns = true;
        const rolls = [NORTH, EAST, 2, 3];
        let next = 0;
        const round = setHeading(() => rolls[next++ % rolls.length]);
        const rows = await letGo('rs:toy_doll');
        round();
        turns = false;
        expect(rows.length).toBe(76);
        expect(rows[75].at).toBeNull();
        expect(rows.some(({ fell }) => fell)).toBe(false);
        // The clockwork is heard on each step it takes
        const moved = rows.slice(1, 75).filter(({ at }, i) => String(at) !== String(rows[i].at)).length;
        expect(rows.slice(1).filter(({ sounds }) => sounds.includes(941)).length).toBe(moved);
        expect(lying(rows)).toContain(gameId('rs:toy_doll'));
    });

    const setHeading = (pick: () => number): (() => void) => {
        const before = headings.getMockImplementation()!;
        headings.mockImplementation((low: number, high: number) => (low === 0 && (high === 3 || high === 7) ? pick() : before(low, high)));
        return () => headings.mockImplementation(before);
    };

    const chase = async (key: string, caught: boolean) => {
        const before = xp();
        await windUp(key);
        turns = true;
        said.mockClear();
        await letGo(key, 1);
        catches.mockReturnValue(caught);
        await time.advance(1);
        const seen = (await player.look(10)).entities.find(({ type, index }) => type === 'npc' && index === toy(key)!.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Pick-up');
        await time.advance(3);
        catches.mockReset();
        turns = false;
        return { gained: xp() - before, lines: said.mock.calls.map(([line]) => line) };
    };

    it('gives the toy back to whoever catches it, unwound', async () => {
        expect(await chase('rs:toy_mouse', true)).toEqual({ gained: 15, lines: ['You catch the mouse.'] });
        expect(held()).toEqual([gameId('rs:toy_mouse')]);
        expect(toy('rs:toy_mouse')).toBeUndefined();
        expect(await chase('rs:toy_doll', true)).toEqual({ gained: 15, lines: [] });
        expect(held()).toEqual([gameId('rs:toy_doll')]);
        // The soldier takes no skill
        expect(await chase('rs:toy_soldier', false)).toEqual({ gained: 0, lines: [] });
        expect(held()).toEqual([gameId('rs:toy_soldier')]);
    });

    it('lets a missed mouse run on, for the same XP, and a missed doll for none', async () => {
        for (const [key, gained] of [
            ['rs:toy_mouse', 15],
            ['rs:toy_doll', 0],
        ] as const) {
            expect(await chase(key, false)).toEqual({ gained, lines: [] });
            expect(held()).toEqual([]);
            expect(toy(key)).toBeDefined();
            toy(key)!.despawn();
        }
    });
});
