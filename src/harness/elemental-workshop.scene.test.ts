import { gameId } from '@engine/config/item-keys';
import { type WorkshopState, hasBegun, isDone, stateOf } from '@plugins/quests/elemental-workshop/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal } from './talk';
import type { Lockstep } from './time';
import { type Entry, keepJournal } from './util/journal';
import { Walker } from './util/walker/walker';

/**
 * Elemental Workshop I on foot and by the client: from Seers' Village's bank to the house, the smithy's wall and the workshop, by its water, air,
 * fire and earth to the bench, up the stairs, and out. What must be so: plans/server/review/quest-elemental-workshop.md, whose numbers the tests
 * name.
 */
describe('Elemental Workshop I', () => {
    const PLAY = 1_800_000;
    const BY_BANK = [2725, 3491] as const;
    const BY_BOOKCASE = [2715, 3481] as const;
    const BEFORE_WALL = [2710, 3494] as const;
    const BOOKCASE = { x: 2716, y: 3481 };
    const WALL = { x: 2710, y: 3495 };
    const STAIRS_UP = { x: 2714, y: 9887 };
    const WEST_CONTROL = { x: 2713, y: 9908 };
    const EAST_CONTROL = { x: 2726, y: 9908 };
    const WATER_LEVER = { x: 2722, y: 9906 };
    const AIR_LEVER = { x: 2734, y: 9887 };
    const BELLOWS = { x: 2734, y: 9882 };
    const TROUGH = { x: 2716, y: 9871 };
    const FURNACE = { x: 2725, y: 9874 };
    const BENCH = { x: 2717, y: 9887 };
    const HATCH = { x: 2719, y: 9890 };
    const AMONG_ROCKS = [2696, 9879] as const;
    const FINISHED = 1 << 20;
    const ELEMENTAL = 4910;
    const ROCKS = 4911;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];

    const of = (kind: Entry['what']) => journal.filter(({ what }) => what === kind).map(({ detail }) => detail);
    const varp = async (): Promise<number> => (await player.varp(299)).value;
    const state = (): WorkshopState => stateOf(walker.me);
    const page = async (): Promise<string> => {
        const { text, clipped } = await readJournal(player, time, 'Elemental Workshop I');
        expect(clipped).toEqual([]);
        await walker.closeScreen();
        return text;
    };
    /** What a click comes to: the lines and sounds of it. */
    const comesOf = async (act: () => Promise<unknown>) => {
        journal.splice(0);
        await act();
        return { lines: of('line'), sounds: of('sound') };
    };
    /** What the client shows on a tile, whose thing changes for this player alone. */
    const shown = async ({ x, y }: { x: number; y: number }): Promise<string[]> =>
        (await player.look(25)).entities
            .filter(({ type, at }) => type === 'object' && at.x === x && at.y === y)
            .map(({ name }) => name ?? '');
    const offers = async ({ x, y }: { x: number; y: number }, option: string): Promise<boolean> =>
        (await player.look(25)).entities.some(
            ({ type, at, options }) => type === 'object' && at.x === x && at.y === y && options.includes(option),
        );
    const box = (lines: string[]): string => lines.join(' / ');

    beforeAll(async () => {
        scene = await Scene.create({ seed: 21, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const item = (key: string, amount = 1) => ({ itemId: gameId(key), amount });
        scene.placePlayer({
            at: { x: BY_BANK[0], y: BY_BANK[1] },
            skills: { hitpoints: 99, attack: 99, strength: 99, defence: 99, mining: 20, smithing: 20, crafting: 20 },
            settings: { runEnabled: true },
            equipment: { main_hand: gameId('rs:rune_scimitar') },
            inventory: [
                item('rs:knife'),
                item('rs:thread'),
                item('rs:hammer'),
                item('rs:bronze_pickaxe'),
                ...Array.from({ length: 4 }, () => item('rs:coal')),
            ],
        } as Parameters<Scene['placePlayer']>[0]);
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'finds the book, which is not cut before it is read; reading it begins the quest (1, 2, 3)',
        async () => {
            expect(await page()).toContain('I can start this quest by reading a');
            await walker.go(...BY_BOOKCASE);
            expect(box(await walker.use('Bookcase', 'Search', { near: BOOKCASE }))).toContain(
                "You find a book titled 'The Elemental Shield'.",
            );
            expect(box(await walker.use('Bookcase', 'Search', { near: BOOKCASE }))).toContain('as you have a copy in your backpack.');
            expect(walker.count('rs:battered_book')).toBe(1);

            const early = await comesOf(() => walker.combine('rs:knife', 'rs:battered_book'));
            expect(early.lines).toEqual(["You don't want to damage the book."]);
            await walker.item('rs:battered_book', 'Read');
            await walker.window();
            expect(box(await walker.screen())).toContain('Book of the elemental shield');
            await walker.closeScreen();
            expect([hasBegun(walker.me), await varp()]).toEqual([true, 2]);

            const cut = await comesOf(() => walker.combine('rs:knife', 'rs:battered_book'));
            expect(cut.lines).toEqual(['You make a small cut in the spine of the book.', 'Inside you find a small, old, battered key.']);
            expect(['rs:battered_book', 'rs:slashed_book', 'rs:battered_key'].map(key => walker.count(key))).toEqual([0, 1, 1]);
            expect(await varp()).toBe(6);
            expect(await page()).toContain('I found a key hidden under the leather binding.');
        },
        PLAY,
    );

    it(
        'is let through the wall by the key alone, and speaks at the foot of the stairs once (4, 5)',
        async () => {
            await walker.go(...BEFORE_WALL);
            const opens = await comesOf(() => walker.use('Odd looking wall', 'Open', { near: WALL }));
            expect(opens.lines).toEqual(['You see a small hole in the wall but no way to open it.']);
            const wrong = await comesOf(() => walker.useOn('rs:hammer', 'Odd looking wall', 'object', { near: WALL }));
            expect(wrong.lines).toEqual(["You can't unlock the door with that."]);
            await walker.useOn('rs:battered_key', 'Odd looking wall', 'object', { near: WALL });
            expect(walker.at.y).toBeGreaterThan(WALL.y);
            expect(await shown(WALL)).toContain('Odd looking wall');

            const down = await walker.use('Staircase', 'Climb-down', { quiet: 3 });
            expect(box(down)).toContain('Now to explore this area thoroughly, to find what forgotten secrets it contains.');
            expect([walker.at.x, walker.at.y]).toEqual([2716, 9888]);
            await walker.climb('Climb-up', STAIRS_UP);
            // From within it opens without the key
            await walker.use('Odd looking wall', 'Open', { near: WALL });
            expect(walker.at.y).toBeLessThanOrEqual(WALL.y);
            await walker.useOn('rs:battered_key', 'Odd looking wall', 'object', { near: WALL });
            expect(await walker.use('Staircase', 'Climb-down', { quiet: 3 })).toEqual([]);
            expect(await varp()).toBe(8198);
            expect(await page()).toContain('There is obviously lots to do here.');
        },
        PLAY,
    );

    it(
        'finds the bowl, the leather and the needle, each once, and nothing in another crate (6)',
        async () => {
            const search = async (what: string, near: { x: number; y: number }) =>
                (await comesOf(() => walker.use(what, 'Search', { near }))).lines;
            expect(await search('Boxes', { x: 2724, y: 9894 })).toEqual(['You find a stone bowl.']);
            expect(await search('Boxes', { x: 2724, y: 9894 })).toEqual(["It's empty."]);
            expect(await search('Crate', { x: 2717, y: 9894 })).toEqual(['You find some leather.']);
            expect(await search('Crate', { x: 2716, y: 9892 })).toEqual(["It's empty."]);
            await walker.go(2702, 9887, 1);
            expect(await search('Crate', { x: 2700, y: 9887 })).toEqual(['You find a needle.']);
            expect(['rs:a_stone_bowl', 'rs:leather', 'rs:needle'].map(key => walker.count(key))).toEqual([1, 1, 1]);
        },
        PLAY,
    );

    const turns = (near: { x: number; y: number }) => comesOf(() => walker.use('Water controls', 'Turn', { near }));

    it(
        'turns the eastern control only while the western one is red, and has the wheel turn by both (7)',
        async () => {
            await walker.go(2719, 9904, 2);
            expect((await turns(WEST_CONTROL)).lines).toEqual(['You turn the handle.']);
            await turns(EAST_CONTROL);
            expect([state().west, state().east]).toEqual([true, false]);
            const reset = await comesOf(() => walker.use('Lever', 'Pull', { near: WATER_LEVER }));
            expect(reset.lines).toEqual(['You pull the lever.', 'You hear the sound of the flow gates resetting.']);
            expect([state().west, state().east]).toEqual([false, false]);

            await turns(EAST_CONTROL);
            await turns(WEST_CONTROL);
            const starts = await comesOf(() => walker.use('Lever', 'Pull', { near: WATER_LEVER }));
            expect(starts.lines).toEqual(['You pull the lever.', 'You hear the sound of a water wheel starting up.']);
            expect(starts.sounds).toContain(1547);
            expect((await turns(WEST_CONTROL)).lines).toEqual(['Now that the water wheel is running, the valve seems locked off.']);
            expect((await varp()) & 0b111000).toBe(0b111000);
        },
        PLAY,
    );

    it(
        'mends the bellows, which then pump (8)',
        async () => {
            await walker.go(2733, 9886, 1);
            const leaks = await comesOf(() => walker.use('Lever', 'Pull', { near: AIR_LEVER }));
            expect(leaks.lines).toEqual([
                'You pull the lever.',
                'The bellows pump air out of the hole.',
                'Looks like they need fixing. You reset the lever.',
            ]);
            const mended = await comesOf(() => walker.use('Bellows', 'Fix', { near: BELLOWS }));
            expect(mended.lines).toEqual(['You stitch the leather over the hole in the bellows.']);
            expect(['rs:thread', 'rs:leather', 'rs:needle'].map(key => walker.count(key))).toEqual([0, 0, 1]);
            const pumps = await comesOf(() => walker.use('Lever', 'Pull', { near: AIR_LEVER }));
            expect(pumps.lines).toEqual(['You pull the lever.', 'The bellows pump air down the pipe.']);
            // At work they offer no Fix
            expect(await offers(BELLOWS, 'Fix')).toBe(false);
        },
        PLAY,
    );

    it(
        'lights the furnace with lava from the trough (9)',
        async () => {
            await walker.go(2718, 9873, 2);
            const filled = await comesOf(() => walker.useOn('rs:a_stone_bowl', 'Lava trough', 'object', { near: TROUGH }));
            expect(filled.lines).toEqual(['You fill the bowl with hot lava.']);
            const lit = await comesOf(() => walker.useOn('rs:a_stone_bowl:2889', 'Furnace', 'object', { near: FURNACE, quiet: 7 }));
            expect(lit.lines).toEqual(['You empty the lava into the furnace.', 'The furnace bursts to life.']);
            expect([state().furnaceLit, walker.count('rs:a_stone_bowl')]).toEqual([true, 1]);
        },
        PLAY,
    );

    it(
        'wakes a rock, one at a time, and takes the ore from who it was (10)',
        async () => {
            await walker.go(...AMONG_ROCKS, 1);
            const rocks = async () => (await player.look(20)).entities.filter(({ type, id }) => type === 'npc' && id === ROCKS).length;
            const before = await rocks();
            expect(before).toBeGreaterThan(5);
            const { at } = (await walker.seen('Elemental rock', 'npc'))!;
            await walker.useNpc('Elemental rock', 'Mine', { quiet: 1 });
            for (let n = 0; n < 10 && !(await walker.seen(ELEMENTAL, 'npc')); n++) {
                await walker.step();
            }
            expect(await walker.seen(ELEMENTAL, 'npc')).toBeDefined();
            await walker.fight(ELEMENTAL);
            await walker.take('rs:elemental_ore');
            expect(walker.count('rs:elemental_ore')).toBe(1);
            // Lies there again soon after, on its own tile
            await walker.step(12);
            expect((await player.look(20)).entities.some(({ id, at: now }) => id === ROCKS && now.x === at.x && now.y === at.y)).toBe(true);
        },
        PLAY,
    );

    it(
        'smelts the ore and makes the shield, and is done (11, 12, 13)',
        async () => {
            await walker.go(2723, 9874, 2);
            const smelted = await comesOf(() => walker.useOn('rs:elemental_ore', 'Furnace', 'object', { near: FURNACE, quiet: 6 }));
            expect(smelted.lines).toEqual([
                'You place the elemental ore and four heaps of coal into the furnace.',
                'You retrieve a bar of elemental metal.',
            ]);
            expect(['rs:elemental_ore', 'rs:coal', 'rs:elemental_metal'].map(key => walker.count(key))).toEqual([0, 0, 1]);
            expect(await page()).toContain('All I need to do now is make the shield.');

            await walker.go(2717, 9889, 2);
            expect(box(await walker.use('Door', 'Open', { near: HATCH }))).toContain("You're unable to open the locked hatch.");
            expect(box(await walker.useOn('rs:hammer', 'Door', 'object', { near: HATCH }))).toContain(
                'You try to stuff the object into the keyhole.',
            );
            await walker.item('rs:elemental_metal', 'Use');
            const bench = (await walker.seen('Workbench', 'object', { near: BENCH }))!;
            await player.click(bench.ref, 'Use');
            await walker.window();
            const scroll = box(await walker.screen());
            for (const line of [
                'You have completed the Elemental Workshop I Quest!',
                '1 Quest Point,',
                '5000 Crafting XP,',
                'elemental shields.',
            ]) {
                expect(scroll).toContain(line);
            }
            await walker.closeScreen();
            expect([isDone(walker.me), walker.count('rs:elemental_shield')]).toEqual([true, 1]);
            expect((await varp()) & FINISHED).toBe(FINISHED);
            expect(await page()).toContain('QUEST COMPLETE!');
            await walker.item('rs:elemental_shield', 'Wield');
            await walker.step(2);
            expect(walker.me.isItemEquipped('rs:elemental_shield')).toBe(true);
        },
        PLAY,
    );

    it(
        'stops the water, and the air with it, and goes home (7, 14)',
        async () => {
            await walker.go(2721, 9904, 2);
            const stops = await comesOf(() => walker.use('Lever', 'Pull', { near: WATER_LEVER }));
            expect(stops.lines).toEqual(['You pull the lever.', 'You hear the sound of a water wheel coming to a standstill.']);
            expect([state().wheelTurns, state().bellowsPump, state().furnaceLit]).toEqual([false, false, true]);
            await walker.climb('Climb-up', STAIRS_UP);
            await walker.use('Odd looking wall', 'Open', { near: WALL });
            await walker.go(...BY_BANK, 1);
        },
        PLAY,
    );
});
