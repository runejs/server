import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import {
    ARMADYLS_PENDANT,
    ICE_ARROWS,
    LEVER,
    LIMPWURT_ROOT,
    LUCIEN,
    LUCIENS_PENDANT,
    QUEST_ID,
    SHINY_KEY,
    STAFF,
    Stage,
    WARRIOR,
    isDone,
    stageOf,
} from '@plugins/quests/temple-of-ikov/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/**
 * Temple of Ikov for Armadyl, from the Flying Horse Inn to Lucien's fall, on foot and by the client: the gate of fear, the bridge with and
 * without the boots, both levers, the arrows of ice, the Fire Warrior, Winelda's magic, the Guardians, and the house north of Varrock, to which
 * alone the player is carried.
 */
describe('Temple of Ikov, for Armadyl', () => {
    const PLAY = 1_500_000;
    const BOOTS = 'rs:boots_of_lightness';
    const BOW = 'rs:yew_shortbow';
    const CHESTS = [
        [2710, 9850],
        [2719, 9838],
        [2729, 9850],
        [2747, 9848],
        [2738, 9835],
        [2745, 9821],
    ] as const;
    const TRAP_LEVER = { x: 2665, y: 9855 };
    const WARRIORS_DOOR = { x: 2646, y: 9870 };
    const LUCIENS_DOOR = { x: 3176, y: 3481 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];

    const said = (lines: string[]): string => lines.join(' / ');
    const heard = (line: string): number[] => ticksOf(journal, 'line', line);
    const varp = async (): Promise<number> => (await player.varp(26)).value >>> 0;
    const at = async () => [stageOf(walker.me), await varp()];
    const hurts = (): (number | string)[] => journal.filter(({ what }) => what === 'hurt').map(({ detail }) => detail);
    const heals = (): void => walker.me.skills.setHitpoints(90);
    const page = async (): Promise<string> => {
        const { text, clipped } = await readJournal(player, time, 'Temple of Ikov');
        expect(clipped).toEqual([]);
        await walker.closeScreen();
        return text;
    };
    /** How the player stands, for a scene that is red. */
    const standing = (): string => {
        const { lock, delayManager, position, skills } = walker.me;
        const about = scene.world
            .findNearbyNpcs(position, 9, walker.me.instance.instanceId)
            .map(npc => `${npc.key} ${npc.position.x},${npc.position.y}`);
        return JSON.stringify({
            at: walker.at,
            locked: lock.locked,
            delayed: delayManager.isDelayed(),
            hitpoints: skills.hitpoints.level,
            about,
            chat: walker.chat.slice(-6),
        });
    };
    /** Onto the bridge from one end, and to wherever that leads. */
    const stepsOnBridge = async (from: readonly [number, number], to: readonly [number, number]): Promise<void> => {
        await walker.go(...from);
        journal.splice(0);
        await player.walkTo(...to);
        await walker.outcome([], 5);
    };
    const wears = async (key: string): Promise<void> => {
        await walker.item(key, 'Wear').catch(() => walker.item(key, 'Wield'));
        await walker.step(2);
        expect(walker.me.isItemEquipped(key)).toBe(true);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 26, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 2572, y: 3321 },
            skills: { hitpoints: 90, defence: 90, thieving: 42, ranged: 85, prayer: 50 },
            settings: { runEnabled: true, autoRetaliateEnabled: false },
            inventory: ['rs:lit_candle', BOOTS].map(gameId),
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
        // Ice spiders, lesser demons and skeletons all the way: whoever goes there eats
        const step = walker.step.bind(walker);
        walker.step = async (ticks = 1) => {
            for (let n = 0; n < ticks; n++) {
                await step();
                if (walker.me.skills.hitpoints.level < 50) {
                    heals();
                }
            }
        };
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is sent by Lucien for the staff, with his pendant',
        async () => {
            const sent = said(
                await walker.talk('Lucien', [
                    "I'm a mighty hero!",
                    "Why can't you get it yourself?",
                    "What's the reward?",
                    'That sounds like a laugh!',
                ]),
            );
            expect(sent).toContain('They have set up a magical barrier');
            expect(sent).toContain('I see you are the mercenary type.');
            expect(sent).toContain('Lucien has given you a pendant!');
            expect([walker.count(LUCIENS_PENDANT), ...(await at())]).toEqual([1, Stage.started, 10]);
            expect(said(await walker.talk('Lucien'))).toContain('My patience grows thin hero!');
            expect(await page()).toContain('so I can enter the chamber of fear.');
        },
        PLAY,
    );

    it(
        'enters the chamber of fear with the pendant on, and no sooner',
        async () => {
            await walker.go(2677, 3404, 1);
            await walker.climb('Climb-down', { x: 2677, y: 3405 });
            await walker.go(2662, 9814);
            journal.splice(0);
            await walker.use('Gate', 'Open', { near: { x: 2662, y: 9815 } });
            expect(heard('As you reach to open the door a great terror overcomes you!')).toHaveLength(1);
            expect([walker.at.y, ticksOf(journal, 'gesture', 846).length]).toEqual([9813, 1]);
            await wears(LUCIENS_PENDANT);
            await walker.go(2662, 9817);
        },
        PLAY,
    );

    it(
        'burns on the bridge with anything on, and is borne by it with the boots',
        async () => {
            heals();
            await stepsOnBridge([2652, 9828], [2647, 9828]);
            const [gives] = heard('The bridge gives way under your weight!');
            expect(hurts()).toContain(20);
            expect(ticksOf(journal, 'sound', 1630)).toEqual([gives]);
            expect(heard('Good thing that lava was shallow!')).toHaveLength(1);
            expect(walker.at).toEqual({ x: 2648, y: 9826, level: 0 });
            // The ledge has one way on: out of the dungeon, by a trapdoor that opens from below alone
            await walker.go(2637, 9809, 1);
            await walker.climb('Climb-up', { x: 2637, y: 9808 });
            await walker.go(2677, 3404, 1);
            await walker.climb('Climb-down', { x: 2677, y: 3405 });

            await wears(BOOTS);
            expect(walker.me.carryWeight).toBeLessThan(0);
            await stepsOnBridge([2652, 9828], [2646, 9828]);
            expect([walker.at.x <= 2647, heard('The bridge gives way')]).toEqual([true, []]);
            await walker.go(2638, 9820, 1);
            await walker.take(LEVER);
            await stepsOnBridge([2646, 9828], [2652, 9828]);
            expect([walker.at.x >= 2651, heard('The bridge gives way')]).toEqual([true, []]);
        },
        PLAY,
    );

    it(
        'opens the south gate by the lever in its bracket',
        async () => {
            await walker.go(2662, 9804);
            expect(said(await walker.use('Gate', 'Open', { near: { x: 2662, y: 9803 } }))).toContain("The door won't open!");
            await walker.go(2670, 9805, 1);
            expect(said(await walker.useOn(LEVER, 'Lever bracket', 'object'))).toContain('You fit the lever into the bracket.');
            expect(walker.count(LEVER)).toBe(0);
            journal.splice(0);
            expect(said(await walker.use('Lever', 'Pull', { near: { x: 2671, y: 9804 } }))).toContain(
                'You hear the clunking of some hidden machinery.',
            );
            const [pulled] = ticksOf(journal, 'gesture', 834);
            expect(ticksOf(journal, 'sound', 2400)).toEqual([pulled]);
            expect(ticksOf(journal, 'sound', 2402)).toEqual([pulled + 1, pulled + 2, pulled + 3]);
            await walker.go(2662, 9801);
        },
        PLAY,
    );

    it(
        'finds arrows of ice in one chest at a time',
        async () => {
            const { metadata } = walker.me.getQuest(QUEST_ID);
            metadata.arrowsIn = 1;
            for (const chest of [0, 1]) {
                heals();
                const [x, y] = CHESTS[chest];
                await walker.go(x, y, 2);
                // The arrows are had before the box says so, and the first blow shuts it: nobody is to strike while it is read
                for (const spider of scene.world.findNearbyNpcs(walker.me.position, 31).filter(({ key }) => key === 'rs:ice_spider')) {
                    scene.world.deregisterNpc(spider);
                }
                await walker.use('Closed chest', 'Open', { near: { x, y } });
                journal.splice(0);
                const found = said(await walker.use('Open chest', 'Search', { near: { x, y } }));
                if (chest === 0) {
                    expect(heard('You search the chest, but find nothing.')).toHaveLength(1);
                } else {
                    expect(found).toMatch(/You found (an ice arrow|some ice arrows)!/);
                    expect(ticksOf(journal, 'sound', 1628)).toHaveLength(1);
                }
            }
            const arrows = walker.count(ICE_ARROWS);
            expect(arrows).toBeGreaterThanOrEqual(1);
            expect(arrows).toBeLessThanOrEqual(5);
            // As many as anybody gathers there
            walker.me.giveItem({ itemId: gameId(ICE_ARROWS), amount: 80 });
        },
        PLAY,
    );

    it(
        'falls by the trapped lever, and pulls it unhurt once the trap is found',
        async () => {
            await walker.go(2665, 9854, 1);
            heals();
            journal.splice(0);
            await walker.use('Trapdoor', 'Open', { near: TRAP_LEVER });
            expect(heard("You try to open the trapdoor but it won't budge!")).toHaveLength(1);
            await walker.use('Lever', 'Pull', { near: TRAP_LEVER, quiet: 6 });
            const [pulled] = ticksOf(journal, 'gesture', 834);
            expect(ticksOf(journal, 'gesture', 768)).toEqual([pulled + 2]);
            expect(hurts()).toContain(20);
            expect(walker.at).toEqual({ x: 2682, y: 9854, level: 0 });
            await walker.use('Ladder', 'Climb-up', { near: { x: 2682, y: 9849 } });
            expect(walker.at).toEqual({ x: 2665, y: 9849, level: 0 });
            await walker.go(2665, 9854, 1);
            expect(said(await walker.use('Lever', 'Search for traps', { near: TRAP_LEVER }))).toContain('You disable the trap.');
            expect(await at()).toEqual([Stage.disabledTrap, 20]);
            await walker.use('Lever', 'Pull', { near: TRAP_LEVER });
            expect([walker.at.y > 9850, ...(await at())]).toEqual([true, Stage.pulledLever, 30]);
        },
        PLAY,
    );

    const warrior = (): Npc | undefined => scene.world.findNpcsByKey(WARRIOR).find(({ exists }) => exists);

    it(
        'is thrown from his door by the Fire Warrior, who laughs at anything but ice',
        async () => {
            await walker.go(2646, 9870);
            heals();
            journal.splice(0);
            const words: { tick: number; says: string }[] = [];
            await walker.use('Door', 'Open', { near: WARRIORS_DOOR, quiet: 1 });
            for (let tick = 0; tick < 6 && !warrior(); tick++) {
                await walker.step();
            }
            const him = warrior()!;
            const say = him.say.bind(him);
            him.say = line => {
                words.push({ tick: time.tick, says: line });
                say(line);
            };
            await walker.outcome([], 6);
            expect(words.map(({ says }) => says)).toEqual(expect.arrayContaining(['Amitus! Setitii!']));
            expect(ticksOf(journal, 'gesture', 846)).toHaveLength(1);
            const [smoke] = ticksOf(journal, 'sound', 1930);
            expect(ticksOf(journal, 'sound', 1629)).toEqual([smoke + 1]);
            expect(ticksOf(journal, 'sound', 2336)).toEqual([smoke + 4]);
            expect([walker.at.y, stageOf(walker.me)]).toEqual([9869, Stage.pulledLever]);
            expect(walker.me.camera.active).toBe(false);

            const laughs = said(await walker.useNpc('Fire Warrior of Lesarkus', 'Attack'));
            expect(laughs).toContain('Your puny weapons do nothing against me human!');
            const humble = said(await walker.talk('Fire Warrior of Lesarkus', ['A humble pilgrim.']));
            expect(humble).toContain('Temple is closed!');
        },
        PLAY,
    );

    it(
        'shoots him with ice, and has his door open',
        async () => {
            walker.me.giveItem(gameId(BOW));
            await wears(BOW);
            await wears(ICE_ARROWS);
            heals();
            await walker.fight('Fire Warrior of Lesarkus');
            await walker.step(3);
            expect(await at()).toEqual([Stage.beatWarrior, 40]);
            await walker.go(2646, 9870);
            await walker.use('Door', 'Open', { near: WARRIORS_DOOR });
            expect(walker.at.y).toBeGreaterThanOrEqual(9871);
        },
        PLAY,
    );

    it(
        'brings Winelda her roots, and is sent over the lava',
        async () => {
            await walker.go(2654, 9874, 2);
            const pestered = said(await walker.talk('Winelda', ['Yes we do!']));
            expect(pestered).toContain('Mocking us are we?');
            expect(pestered).toContain('Get Winelda 20 limpwurt roots for my pot.');
            expect(await at()).toEqual([Stage.metWinelda, 50]);
            expect(said(await walker.talk('Winelda'))).toContain('We needs 20 Limpwurt roots for pot.');
            for (let root = 0; root < 20; root++) {
                walker.me.giveItem(gameId(LIMPWURT_ROOT));
            }
            journal.splice(0);
            expect(said(await walker.talk('Winelda'))).toContain('Bubble, bubble, toil and trouble!');
            for (let tick = 0; tick < 20 && walker.me.camera.active; tick++) {
                await walker.step();
            }
            const [goes] = ticksOf(journal, 'gesture', 804);
            expect([ticksOf(journal, 'gesture', 803), ticksOf(journal, 'sound', 200)]).toEqual([[goes + 7], [goes]]);
            expect([walker.count(LIMPWURT_ROOT), ...(await at())]).toEqual([0, Stage.crossedLava, 60]);
            expect(walker.at).toEqual({ x: 2664, y: 9876, level: 0 });
        },
        PLAY,
    );

    it(
        'takes the key and is bathed by the Guardians, who will have Lucien fall',
        async () => {
            await walker.go(2629, 9860, 1);
            heals();
            await walker.take(SHINY_KEY);
            await walker.go(2643, 9891, 1);
            heals();
            // Off with Lucien's pendant, as everybody is told to (tip.it); the clicks of the equipment tab have scenes of their own
            walker.me.equipment.remove(walker.me.equipment.findIndex(gameId(LUCIENS_PENDANT)));
            await walker.use('Wall', 'Push', { near: { x: 2643, y: 9892 } });
            await walker.go(2643, 9897, 2);
            const bathed = said(
                await walker.talk(/^Guardian of Armadyl/, [
                    'I seek the Staff of Armadyl.',
                    'Lucien will give me a grand reward for it!',
                    "You're right, it's time for my yearly bath.",
                    "Ok! I'll help!",
                ]),
            );
            expect(bathed).toContain('The guardian splashes holy water over you.');
            expect(bathed).toContain('The guardian has given you a pendant.');
            expect([walker.count(ARMADYLS_PENDANT), ...(await at())]).toEqual([1, Stage.helpsArmadyl, 70]);
            expect(said(await walker.talk(/^Guardian of Armadyl/))).toContain('Hurry friend! Time is against us!');
            // Round the Guardian, who stands in the way
            await walker.go(2644, 9896);
            await walker.go(2638, 9905, 1).catch(error => {
                throw new Error(`${error.message}; ${standing()}`);
            });
            journal.splice(0);
            const refused = () => heard('You decide not to steal the staff').length;
            // The way is round the wall, and a Guardian who strolls may be in it for a while: clicked again, as anybody would
            for (let tries = 0; tries < 10 && refused() === 0; tries++) {
                const [staff] = (await player.look(10)).groundItems.filter(({ id }) => id === gameId(STAFF));
                await clickInView(player, time, staff.ref, 'Take').catch(() => null);
                await walker.outcome([], 3);
            }
            if (refused() === 0) {
                throw new Error(`Nobody told off for the staff from ${walker.at.x},${walker.at.y}; ${standing()}`);
            }
            expect([refused(), walker.count(STAFF)]).toEqual([1, 0]);
        },
        PLAY,
    );

    it(
        'leaves by the ladder and the shed with the shiny key',
        async () => {
            await walker.go(2643, 9893, 1);
            await walker.use('Wall', 'Push', { near: { x: 2643, y: 9892 } });
            heals();
            await walker.go(2659, 9891, 1);
            await walker.climb('Climb-up', { x: 2659, y: 9892 });
            expect(walker.at.y).toBeLessThan(3500);
            await walker.go(2657, 3496, 1);
            await walker.use('Door', 'Open', { near: { x: 2657, y: 3496 } });
            expect(walker.at.y).toBeGreaterThanOrEqual(3496);
        },
        PLAY,
    );

    it(
        'cannot raise a hand to Lucien without the pendant, and banishes him with it',
        async () => {
            walker.me.teleport(new Position(3176, 3483, 0));
            await walker.step(3);
            await walker.use('Door', 'Open', { near: LUCIENS_DOOR });
            expect(walker.at.y).toBeLessThanOrEqual(3481);
            const friend = said(await walker.useNpc('Lucien', 'Attack'));
            expect(friend).toContain("You don't want to attack me. I am your friend.");
            expect(friend).toContain('You decide not to attack Lucien. He is your friend.');
            await wears(ARMADYLS_PENDANT);
            const lucien = scene.world.findNpcsByKey(LUCIEN.atHouse)[0];
            const { ranged, fletching } = walker.me.skills;
            const before = [ranged.exp, fletching.exp];
            const { ref } = (await walker.seen('Lucien', 'npc'))!;
            await player.click(ref, 'Attack');
            const words: string[] = [];
            for (let tick = 0; tick < 200 && !isDone(walker.me); tick++) {
                if (await walker.isTalking()) {
                    words.push(...(await walker.outcome([], 2)));
                }
                await walker.step();
            }
            expect(`${said(words)}; ${standing()}`).toContain('You have defeated me for now! I shall reappear in the North!');
            await walker.step(8);
            expect([isDone(walker.me), lucien.exists, await varp()]).toEqual([true, false, 80]);
            const [shot, fletched] = [ranged.exp - before[0], fletching.exp - before[1]];
            // With what the arrows themselves have taught
            expect([shot >= 10_500, fletched]).toEqual([true, 8000]);
            const scroll = said(await walker.screen());
            expect(scroll).toContain('Temple of Ikov Quest completed for Armadyl!');
            await walker.closeScreen();
            expect(await page()).toContain('banished him from this plane!');
        },
        PLAY,
    );
});
