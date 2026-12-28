import { gameId } from '@engine/config/item-keys';
import { FULL_RUN_ENERGY } from '@engine/world/actor/player/player';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { SentToPlayer } from './util/sent';
import { Walker } from './util/walker/walker';

/**
 * Haunted Mine, on foot and by clicks along the way of OSRS recording 1768 (ticks 4993 to 6105): the zealot, the tunnels and ladders, the
 * fungus sent through the points, the valve, the lift and the dark stairs. What must be so is
 * plans/server/review/haunted-mine-should-be-so.md, made from the sources before the quest was built.
 */
describe('Haunted Mine', () => {
    const STAGE_VARP = 382;
    const BITS_VARP = 383;
    const BOARD = 144;
    const START = 221;
    const PLAY = 1_200_000;

    const Sound = { pick: 2581, overCart: 2453, points: 1612, cartAway: 1602, valve: 1541, lift: 1610 } as const;
    const SPLASH = 68;
    const Moves = { pickpocket: 881, overCart: 840, crawls: 844, climbs: 828 } as const;
    /** Bits of varp 383, as the 435 cache's varbits have them. */
    const Bit = { b: 1, a: 2, c: 3, d: 4, j: 7, unlocked: 9, water: 10, near: 11, far: 12, key: 21 } as const;
    /** Which of the levers that matter are over when the cart comes through. */
    const RIGHT = { b: true, a: true, c: false, d: false, j: false } as const;
    const LEVERS = {
        b: { x: 2785, y: 4517 },
        a: { x: 2784, y: 4517 },
        c: { x: 2786, y: 4517 },
        d: { x: 2786, y: 4515 },
        j: { x: 2769, y: 4533 },
    } as const;

    const PATH_CART = { x: 3445, y: 3236 };
    const TUNNELS = { first: { x: 3440, y: 3232 }, north: { x: 3430, y: 3233 }, south: { x: 3429, y: 3225 } };
    const NEAR_CART = { x: 2778, y: 4506 };
    const FAR_CART = { x: 2774, y: 4537 };
    const POINTS_BOARD = { x: 2769, y: 4522 };
    const VALVE = { x: 2808, y: 4496 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];
    let sent: SentToPlayer;

    const stage = async () => (await player.varp(STAGE_VARP)).value;
    const has = async (bit: number) => (((await player.varp(BITS_VARP)).value >> bit) & 1) === 1;
    const heard = (line: string): boolean => ticksOf(journal, 'line', line).length > 0;
    const where = () => [walker.at.x, walker.at.y];
    /** Down or up a ladder by its own tile. */
    const ladder = async (way: 'Climb-down' | 'Climb-up', x: number, y: number, to: [number, number]) => {
        await walker.go(x, y, 2);
        await walker.climb(way, { x, y });
        expect(Math.max(Math.abs(walker.at.x - to[0]), Math.abs(walker.at.y - to[1]))).toBeLessThanOrEqual(1);
    };
    const crawl = async (option: 'Crawl down' | 'Crawl through', near: { x: number; y: number }, to: [number, number]) => {
        await walker.go(near.x, near.y, 2);
        await walker.use('Cart tunnel', option, { near });
        expect(where()).toEqual(to);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 383, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 3443, y: 3256 },
            skills: { attack: 80, strength: 80, defence: 90, hitpoints: 99, agility: 40, crafting: 40 },
            settings: { runEnabled: true, autoRetaliateEnabled: false },
            quests: { 'rs:priest_in_peril': 'complete' },
            inventory: ['rs:tinderbox', 'rs:chisel'].map(gameId),
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
        sent = new SentToPlayer(walker.me, scene.world);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(
        'begins with the zealot, whose pocket is worth nothing until he has spoken of his key',
        async () => {
            await walker.useNpc('Zealot', 'Pickpocket');
            expect(heard("I doubt he's got much of value on him.")).toBe(true);
            const said = await walker.talk('Zealot', [
                'I follow the path of Saradomin.',
                'I come seeking challenges and quests.',
                'What quest is that then?',
                'Is there any other way into the mines?',
                'Where is the second entrance to the mines?',
                'I must be going now.',
            ]);
            expect(said).toContain(
                "Zealot Further, Zamorak's then ruler upon the land ordered the slaughter of anyone within the mines and that the mines be sealed.",
            );
            expect(await stage()).toBe(1);
            expect(await has(Bit.key)).toBe(true);
            journal.splice(0);
            await walker.useNpc('Zealot', 'Pickpocket');
            const [picked] = ticksOf(journal, 'line', "You pick the zealot's pocket and retrieve a small silvery key.");
            expect([ticksOf(journal, 'gesture', Moves.pickpocket), ticksOf(journal, 'sound', Sound.pick)]).toEqual([[picked], [picked]]);
            expect(walker.count('rs:zealot_s_key')).toBe(1);
        },
        PLAY,
    );

    it(
        'is entered over a cart, and by the tunnels',
        async () => {
            await walker.go(3447, 3236, 1);
            await walker.use('Mine cart', 'Climb over', { near: PATH_CART });
            expect(walker.at.x).toBe(3444);
            const [over] = ticksOf(journal, 'gesture', Moves.overCart);
            expect(ticksOf(journal, 'sound', Sound.overCart)).toEqual([over]);
            await crawl('Crawl down', TUNNELS.first, [3436, 9637]);
            expect(await stage()).toBe(3);
            await crawl('Crawl through', { x: 3404, y: 9631 }, [3429, 3233]);
            await crawl('Crawl down', TUNNELS.south, [3409, 9623]);
        },
        PLAY,
    );

    it(
        'has the fungus grow where only the cart can take it on from',
        async () => {
            await ladder('Climb-down', 3422, 9625, [2782, 4569]);
            await ladder('Climb-down', 2798, 4567, [2734, 4503]);
            await ladder('Climb-down', 2725, 4486, [2789, 4486]);
            await walker.use('Mine cart', 'Search', { near: NEAR_CART });
            expect(heard('The cart is empty.')).toBe(true);
            await walker.go(2793, 4495, 2);
            await walker.use('Glowing fungus', 'Pick', { near: { x: 2793, y: 4493 } });
            expect(heard('You pull the fungus from the water. It is very cold to the touch.')).toBe(true);
            expect(walker.count('rs:glowing_fungus')).toBe(1);
            await walker.go(2779, 4507, 2);
            await walker.useOn('rs:glowing_fungus', 'Mine cart', 'object', { near: NEAR_CART });
            expect(heard('You place the glowing fungus in the mine cart.')).toBe(true);
            expect(await has(Bit.near)).toBe(true);
        },
        PLAY,
    );

    it(
        'sends the cart to the far side as recorded, once the points are right',
        async () => {
            for (const lever of ['b', 'a', 'c', 'd', 'j'] as const) {
                await walker.go(LEVERS[lever].x, LEVERS[lever].y, 3);
                // The first pull throws them all
                for (let pulls = 0; pulls < 3 && ((await has(0)) === false || (await has(Bit[lever])) !== RIGHT[lever]); pulls++) {
                    journal.splice(0);
                    await walker.use('Lever', 'Pull', { near: LEVERS[lever] });
                    const [pulled] = ticksOf(journal, 'line', 'You pull the lever. The old points creak into place.');
                    expect(ticksOf(journal, 'sound', Sound.points)).toEqual([pulled]);
                }
            }
            await walker.go(POINTS_BOARD.x, POINTS_BOARD.y, 2);
            await walker.use('Points settings', 'Check', { near: POINTS_BOARD });
            await walker.window();
            sent.cameras.splice(0);
            sent.sounds.splice(0);
            journal.splice(0);
            await player.click(`widget:${(BOARD << 16) | START}`);
            /** When the player themselves sees the board, by the world's tick. */
            const boards: number[] = [];
            for (let tick = 0; tick < 11; tick++) {
                await walker.step();
                if ((await player.interfaces()).interfaces.screen === BOARD) {
                    // The clock has gone on by the time the client is asked
                    boards.push(scene.world.currentTick - 1);
                }
            }
            expect(await walker.outcome([], 3)).toEqual(['Harness I wonder if that cart is anywhere useful now?']);

            const [{ tick: start }] = sent.cameras;
            // Shut for the cart to be seen: t5354 to 5356, and from t5359 on
            expect(boards.map(tick => tick - start).filter(tick => tick > 0)).toEqual([4, 5]);
            // 1768, t5353 to 5364: each move of the camera by the ticks since START
            expect(
                sent.cameras.map(({ tick, kind, x, y, height, base, scale }) => [tick - start, kind, x, y, height, base, scale]),
            ).toEqual([
                [0, 'move', 2777, 4511, 400, 0, 100],
                [0, 'look', 2778, 4506, 100, 0, 100],
                [1, 'move', 2777, 4514, 400, 1, 10],
                [1, 'look', 2778, 4509, 100, 1, 10],
                [4, 'move', 2776, 4539, 400, 0, 100],
                [4, 'look', 2779, 4535, 100, 0, 100],
                [6, 'look', 2776, 4535, 100, 1, 10],
            ]);
            expect(sent.cameraResets.map(tick => tick - start)).toEqual([11]);
            expect(sent.sounds.filter(({ id }) => id === Sound.cartAway).map(({ tick }) => tick - start)).toEqual([1, 6]);
            expect(await has(Bit.near)).toBe(false);
            expect(await has(Bit.far)).toBe(true);
            await walker.closeScreen();
        },
        PLAY,
    );

    it(
        'has the fungus on the far side, by another way in',
        async () => {
            await ladder('Climb-up', 2789, 4486, [2725, 4486]);
            await ladder('Climb-up', 2734, 4503, [2798, 4567]);
            await ladder('Climb-up', 2782, 4569, [3422, 9625]);
            await crawl('Crawl through', { x: 3408, y: 9623 }, [3428, 3225]);
            await crawl('Crawl down', TUNNELS.north, [3405, 9631]);
            await ladder('Climb-down', 3413, 9633, [2773, 4577]);
            await ladder('Climb-down', 2797, 4599, [2733, 4535]);
            await ladder('Climb-down', 2710, 4540, [2774, 4540]);
            await walker.use('Mine cart', 'Search', { near: FAR_CART, choices: ['Take it.'] });
            expect(walker.count('rs:glowing_fungus')).toBe(1);
            expect(await has(Bit.far)).toBe(false);
            await ladder('Climb-up', 2774, 4540, [2710, 4540]);
            await ladder('Climb-down', 2732, 4529, [2796, 4529]);
        },
        PLAY,
    );

    it(
        'has a lift that wants water, and a ghost that shuts it off again',
        async () => {
            await walker.go(2807, 4497, 1);
            await walker.use('Water Valve', 'Turn', { near: VALVE });
            expect(heard('The valve seems to be locked in position. There is a small keyhole in the side.')).toBe(true);
            expect(await stage()).toBe(4);
            journal.splice(0);
            await walker.useOn('rs:zealot_s_key', 'Water Valve', 'object', { near: VALVE });
            const [opened] = ticksOf(journal, 'line', 'You open the valve. Water begins to flow through the lift mechanism.');
            expect(ticksOf(journal, 'line', 'The key unlocks the valve.')).toEqual([opened]);
            expect(ticksOf(journal, 'sound', Sound.valve)).toEqual([opened]);
            expect([await has(Bit.unlocked), await has(Bit.water)]).toEqual([true, true]);

            // By the corner the ghost rises in, and no further: it shuts the valve twenty-seven ticks later (t5788 to 5815)
            await walker.go(2802, 4514, 1);
            let rose = 0;
            for (let wait = 0; wait < 10 && !(await walker.seen('Mischievous Ghost', 'npc')); wait++) {
                await walker.step();
            }
            expect(await walker.seen('Mischievous Ghost', 'npc')).toBeDefined();
            for (; rose < 40 && (await has(Bit.water)); rose++) {
                await walker.step();
            }
            expect(rose).toBeGreaterThanOrEqual(22);
            expect(rose).toBeLessThanOrEqual(28);
            expect(heard('You hear the sound of a valve being turned.')).toBe(true);

            await walker.go(2805, 4497, 2);
            await walker.use('Water Valve', 'Turn', { near: VALVE });
            expect(await has(Bit.water)).toBe(true);
        },
        PLAY,
    );

    it(
        'rides the lift down into the water, and wades ashore as recorded',
        async () => {
            journal.splice(0);
            sent.sounds.splice(0);
            // Rested first, as tip.it's guide of 22 July 2006 has it ("Make sure you have 80%+ energy left"): at a walk the ghost wins
            walker.me.setRunEnergy(FULL_RUN_ENERGY);
            walker.me.settings.runEnabled = true;
            // Past the ghost's corner again, and straight on: sixteen ticks of its twenty-seven at a run, as the recording's player did it
            await walker.go(2807, 4493);
            expect(await has(Bit.water)).toBe(true);
            await walker.use('Lift', 'Go down in', { near: { x: 2807, y: 4492 }, quiet: 6 });
            expect(where()).toEqual([2725, 4452]);
            expect(await stage()).toBe(5);
            const [fell] = ticksOf(journal, 'line', 'You get in the lift. Now powered, the lift descends further into the mines...');
            expect(ticksOf(journal, 'sound', Sound.lift)).toEqual([fell]);
            // t5810 to 5815
            expect(ticksOf(journal, 'line', '...plunging you straight into the middle of a chamber flooded with water.')).toEqual([
                fell + 2,
            ]);
            const ashore = journal
                .filter(({ what, tick }) => what === 'step' && tick >= fell)
                .map(({ tick, detail }) => [tick - fell, detail]);
            expect(ashore).toEqual([
                [2, '2725,4455'],
                [3, '2725,4454'],
                [4, '2725,4453'],
                [5, '2725,4452'],
            ]);
            expect(
                ticksOf(journal, 'line', "It's unlikely any of your light sources will dry off until you leave this dank cave."),
            ).toEqual([fell + 5]);
            expect(heard('The water soaks your tinderbox!')).toBe(true);
            expect([walker.count('rs:tinderbox'), walker.count('rs:damp_tinderbox')]).toEqual([0, 1]);
        },
        PLAY,
    );

    it(
        'goes up again from the bank, as recorded, and not from further off',
        async () => {
            const UP = { near: { x: 2726, y: 4456 }, quiet: 6 };
            await walker.go(2722, 4450);
            journal.splice(0);
            await walker.use('Lift', 'Go up in', UP);
            // 1846 t5571
            expect(where()).toEqual([2722, 4450]);
            expect(journal.filter(({ what }) => what === 'line')).toEqual([]);

            await walker.go(2725, 4452);
            journal.splice(0);
            sent.graphics.splice(0);
            sent.sounds.splice(0);
            await walker.use('Lift', 'Go up in', UP);
            expect(where()).toEqual([2807, 4493]);
            const steps = journal.filter(({ what }) => what === 'step');
            const [{ tick: first }] = steps;
            // 1846 t5577 to 5580, and up in the next
            expect(steps.map(({ tick, detail }) => [tick - first, detail])).toEqual([
                [0, '2725,4453'],
                [1, '2725,4454'],
                [2, '2725,4455'],
                [3, '2725,4456'],
            ]);
            expect(ticksOf(journal, 'sound', Sound.lift).map(tick => tick - first)).toEqual([1]);
            // The splash with the sound, both at t5578
            const [{ tick: heardAt }] = sent.sounds.filter(({ id }) => id === Sound.lift);
            expect(sent.graphics.filter(({ id }) => id === SPLASH).map(({ tick, x, y }) => [tick - heardAt, x, y])).toEqual([
                [0, 2725, 4453],
            ]);

            // And down again, without water in its works
            journal.splice(0);
            await walker.use('Lift', 'Go down in', { near: { x: 2807, y: 4492 }, quiet: 6 });
            expect(heard('The lift descends further into the mines...')).toBe(true);
            expect(where()).toEqual([2725, 4452]);
        },
        PLAY,
    );

    it(
        'is dark below without the fungus, and lit with it',
        async () => {
            await walker.go(2745, 4437, 1);
            // Somebody who has none
            const slot = walker.me.inventory.findIndex(gameId('rs:glowing_fungus'));
            walker.me.removeItem(slot);
            expect(await walker.use('Stairs', 'Walk-down', { near: { x: 2746, y: 4436 } })).toEqual([
                "Harness It's kind of dark down here. I should probably find some form of light before going further.",
            ]);
            expect([where(), await stage()]).toEqual([[2730, 4563], 6]);
            await walker.use('Stairs', 'Walk-up');
            expect(where()).toEqual([2750, 4437]);
            // Nor does another light help
            walker.me.giveItem('rs:torch');
            await walker.go(2745, 4437, 1);
            expect((await walker.use('Stairs', 'Walk-down', { near: { x: 2746, y: 4436 } })).join(' ')).toContain(
                "Hey - my light source isn't working!",
            );
            expect(where()).toEqual([2730, 4563]);
            walker.me.removeFirstItem('rs:torch');
            await walker.use('Stairs', 'Walk-up');

            walker.me.giveItem('rs:glowing_fungus');
            await walker.go(2745, 4437, 1);
            await walker.use('Stairs', 'Walk-down', { near: { x: 2746, y: 4436 } });
            expect([where(), await stage()]).toEqual([[2811, 4454], 7]);
        },
        PLAY,
    );
});
