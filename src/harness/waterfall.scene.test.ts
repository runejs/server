import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { SentToPlayer } from './util/sent';
import { Walker } from './util/walker/walker';

/**
 * Waterfall Quest by clicks, on foot within each place, the way the film of 18 March 2007 goes (D80JSlBEC6I): Almera, the raft, Hadley's books,
 * Golrie, Glarial's tomb, and behind the falls. What must be so is plans/server/review/waterfall-should-be-so.md, made from the sources before
 * the quest was built.
 */
describe('Waterfall Quest', () => {
    const VARP = 65;
    const PLAY = 1_200_000;
    const COMPLETE_JINGLE = 154;
    const Sound = { splash: 2496 } as const;

    const Town = {
        almeras: { x: 2524, y: 3500, level: 0 },
        hadleys: { x: 2523, y: 3418, level: 0 },
        gnomeVillage: { x: 2535, y: 3150, level: 0 },
    } as const;
    const RAFT = { x: 2510, y: 3494 };
    const ROCK = { x: 2512, y: 3468 };
    const TREE = { x: 2512, y: 3465 };
    const WASHED_UP = [2527, 3413];
    const PILLARS = [2562, 2569].flatMap(x => [9910, 9912, 9914].map(y => ({ x, y })));
    const RUNES = ['rs:air_rune', 'rs:earth_rune', 'rs:water_rune'];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    const DOOR = 62;
    let journal: Entry[];
    let sent: SentToPlayer;

    const stage = async () => (await player.varp(VARP)).value;
    const where = () => [walker.at.x, walker.at.y];
    const goesTo = async (place: keyof typeof Town) => {
        const { x, y, level } = Town[place];
        walker.me.teleport(new Position(x, y, level));
        await walker.step(4);
    };
    /** The ticks at which each of these lines came, from the first of them. */
    const cameAt = (...lines: string[]): number[] => {
        const ticks = lines.map(line => ticksOf(journal, 'line', line)[0]);
        return ticks.map(tick => tick - ticks[0]);
    };
    const heard = (line: string): boolean => ticksOf(journal, 'line', line).length > 0;
    const listens = () => {
        journal.splice(0);
        sent.sounds.splice(0);
        sent.graphics.splice(0);
        sent.locs.splice(0);
    };
    const takesRaft = async () => {
        await goesTo('almeras');
        await walker.go(RAFT.x, RAFT.y, 2);
        listens();
        return walker.use('Log raft', 'Board', { quiet: 14 });
    };
    /** Raft, rope and rope again, to the ledge. */
    const toTheLedge = async () => {
        await takesRaft();
        await walker.useOn('rs:rope', 'Rock', 'object', { near: ROCK, quiet: 12 });
        await walker.useOn('rs:rope', 'Dead tree', 'object', { near: TREE });
        expect(where()).toEqual([2511, 3463]);
    };
    const throughUpperDoor = () => walker.useOn('rs:a_key:298', 'Door', 'object', { near: { x: 2566, y: 9901 } });

    beforeAll(async () => {
        scene = await Scene.create({ seed: 65, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: Town.almeras,
            skills: { attack: 70, strength: 70, defence: 70, hitpoints: 99, prayer: 43 },
            settings: { runEnabled: true, autoRetaliateEnabled: false },
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
        sent = new SentToPlayer(walker.me, scene.world);
        // The giants and spiders are not what is tried here: nobody dies of them
        scene.world.tickComplete.subscribe(() => walker.me.skills.setHitpoints(99));
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(
        'begins with Almera, whose raft nobody takes before',
        async () => {
            expect(await takesRaft()).toEqual(["You're not sure if the raft is safe to use. Best to leave it alone."]);
            await walker.go(2522, 3498, 3);
            await walker.talk('Almera', ['How can I help?']);
            expect(await stage()).toBe(1);
        },
        PLAY,
    );

    it(
        'strands the raft by Hudon, line by line as on the film, and he speaks first',
        async () => {
            const said = await takesRaft();
            expect(
                cameAt(
                    'You board the small raft',
                    'and you push off down stream.',
                    'The raft is pulled down stream by strong currents.',
                    'You crash into a small land mound',
                ),
            ).toEqual([0, 3, 6, 9]);
            expect(said).toContain("Hudon Don't play nice with me, I know you're looking for the treasure too.");
            expect(heard('Hudon is refusing to leave the waterfall')).toBe(true);
            expect(where()).toEqual([2512, 3481]);
            expect(await stage()).toBe(2);
        },
        PLAY,
    );

    it(
        'has whoever swims for the rock washed ashore below, unhurt',
        async () => {
            listens();
            await walker.use('Rock', 'Swim to', { near: ROCK, quiet: 12 });
            const [, under, ashore] = cameAt(
                'It looks like a long distance, but you swim out into the water.',
                'The current is too strong, you feel yourself being pulled under',
                'You are washed downstream but feel lucky to be alive.',
            );
            expect(ashore - under).toBe(4);
            // One step on the mound at the most, and then they are in the water, wherever they stood
            const nth = (line: string) => journal.findIndex(({ what, detail }) => what === 'line' && String(detail).startsWith(line));
            const swum = journal
                .slice(nth('It looks like a long distance'), nth('The current is too strong'))
                .filter(({ what }) => what === 'step')
                .map(({ detail }) => detail);
            expect(swum.slice(-3)).toEqual(['2512,3474', '2512,3473', '2512,3472']);
            expect(swum.length).toBeLessThanOrEqual(4);
            expect(where()).toEqual(WASHED_UP);
            expect(ticksOf(journal, 'hurt')).toEqual([]);
        },
        PLAY,
    );

    it(
        'has the book on Baxtorian upstairs at Hadley’s',
        async () => {
            await walker.go(2517, 3428, 3);
            await walker.talk('Hadley', ['Can you tell me what happened to the elf king?', 'Thanks then, goodbye.']);
            await walker.climb('Climb-up');
            await walker.use('Bookcase', 'Search', { near: { x: 2520, y: 3426 }, quiet: 12 });
            expect(heard("You find a book named 'Book on Baxtorian'")).toBe(true);
            await walker.item('rs:book_on_baxtorian', 'Read');
            await walker.step(3);
            expect(await walker.screen()).toEqual(expect.arrayContaining(['Book on Baxtorian']));
            await walker.closeScreen();
            expect(await stage()).toBe(3);
        },
        PLAY,
    );

    it(
        'has Golrie give his pebble for his key',
        async () => {
            await goesTo('gnomeVillage');
            await walker.climb('Climb-down', { x: 2533, y: 3155 });
            await walker.go(2515, 9574, 1);
            // He strolls about in there, and hears nobody at his gate from farther off than five tiles
            const golrie = scene.world.npcList.find(npc => npc?.exists && npc.key === 'rs:golrie')!;
            const isNear = () => Math.max(Math.abs(golrie.position.x - 2515), Math.abs(golrie.position.y - 9575)) <= 4;
            let heard: string[] = [];
            for (let tries = 0; tries < 10 && !heard.length; tries++) {
                for (let wait = 0; wait < 300 && !isNear(); wait++) {
                    await walker.step();
                }
                heard = await walker.use('Door', 'Open', { near: { x: 2515, y: 9575 } });
            }
            expect(heard).toContain('Harness Hello, are you okay?');
            await walker.go(2548, 9564, 2);
            await walker.use('Crate', 'Search', { near: { x: 2548, y: 9565 }, quiet: 12 });
            expect(walker.count('rs:a_key')).toBe(1);
            await walker.go(2515, 9574, 1);
            listens();
            await walker.useOn('rs:a_key', 'Door', 'object', { near: { x: 2515, y: 9575 }, quiet: 12 });
            expect(walker.at.y).toBeGreaterThan(9575);
            expect(ticksOf(journal, 'sound', DOOR)).toHaveLength(1);
            // He speaks again once the junk has been looked through and the key given back, three ticks each
            const said = [...(await walker.talk('Golrie')), ...(await walker.outcome([], 12))];
            expect(said).toContain('Harness Could I take this old pebble?');
            expect(said[said.length - 1]).toBe('Harness OK... Take care Golrie.');
            expect([walker.count('rs:glarial_s_pebble'), walker.count('rs:a_key')]).toEqual([1, 0]);
            await walker.use('Door', 'Open', { near: { x: 2515, y: 9575 } });
            expect(walker.at.y).toBeLessThanOrEqual(9575);
        },
        PLAY,
    );

    it(
        'opens Glarial’s tomb to whoever comes in peace alone, as on the film',
        async () => {
            await goesTo('hadleys');
            await walker.go(2558, 3446, 2);
            listens();
            await walker.use("Glarial's tombstone", 'Read', { quiet: 18 });
            expect(
                cameAt(
                    'The grave is covered in elven script.',
                    'Some of the writing is in common tongue, it reads:',
                    'Here lies Glarial, wife of Baxtorian,',
                    'true friend of nature in life and death.',
                    'May she now rest knowing',
                    'only visitors with peaceful intent can enter.',
                ),
            ).toEqual([0, 3, 6, 9, 12, 15]);

            walker.me.giveItem('rs:air_rune');
            await walker.useOn('rs:glarial_s_pebble', "Glarial's tombstone", 'object', { quiet: 12 });
            expect(heard('But nothing happens.')).toBe(true);
            walker.me.removeFirstItem('rs:air_rune');
            await walker.useOn('rs:glarial_s_pebble', "Glarial's tombstone", 'object', { quiet: 12 });
            expect(where()).toEqual([2555, 9844]);
            expect(await stage()).toBe(4);

            await walker.go(2531, 9844, 2);
            // The hand and its sound in one tick, both ways
            for (const [chest, option, gesture, sound] of [
                ['Closed chest', 'Open', 536, 52],
                ['Open chest', 'Shut', 535, 51],
                ['Closed chest', 'Open', 536, 52],
            ] as const) {
                listens();
                await walker.use(chest, option);
                const [reached] = ticksOf(journal, 'gesture', gesture);
                expect(reached).toBeDefined();
                expect(ticksOf(journal, 'sound', sound)).toEqual([reached]);
            }
            await walker.use('Open chest', 'Search');
            expect(walker.count('rs:glarial_s_amulet')).toBe(1);
            await walker.go(2542, 9813, 2);
            await walker.use("Glarial's tomb", 'Search', { quiet: 12 });
            expect(walker.count('rs:glarial_s_urn')).toBe(1);
        },
        PLAY,
    );

    it(
        'has the rope over the rock as recorded, and down the tree to the ledge',
        async () => {
            walker.me.giveItem('rs:rope');
            await takesRaft();
            await walker.useOn('rs:rope', 'Rock', 'object', { near: ROCK, quiet: 12 });
            // OSRS 1533, t3162 to 3170: thrown, a tick on the rock roped with seven pieces to the bank, one gone each tick from the
            // next, and the rock bare again with the last
            const [thrown] = sent.graphics.filter(({ id }) => id === 67);
            expect([thrown.x, thrown.y]).toEqual([2512, 3474]);
            const pieces = sent.locs.filter(({ id, kind }) => id === 1998 && kind === 'set');
            expect(pieces.map(({ tick, y }) => [tick - thrown.tick, y])).toEqual([1, 2, 3, 4, 5, 6, 7].map(piece => [1, ROCK.y + piece]));
            const gone = sent.locs.filter(({ id, kind }) => id === 1998 && kind === 'remove');
            expect(gone.map(({ tick, y }) => [tick - thrown.tick, y])).toEqual(
                [7, 6, 5, 4, 3, 2, 1].map((piece, n) => [2 + n, ROCK.y + piece]),
            );
            expect(where()).toEqual([2513, 3468]);
            expect(walker.count('rs:rope')).toBe(1);

            // Climbed without a rope, it throws them into the river
            listens();
            await walker.use('Dead tree', 'Climb', { near: TREE, quiet: 12 });
            expect(cameAt('You slip and tumble over the water fall.', 'You are washed up by the river side.')).toEqual([0, 3]);
            const [slips] = ticksOf(journal, 'line', 'You slip and tumble');
            expect(ticksOf(journal, 'sound', Sound.splash)).toEqual([slips]);
            expect(journal.filter(({ what }) => what === 'hurt')).toEqual([{ tick: slips + 3, what: 'hurt', detail: 8 }]);
            expect(where()).toEqual(WASHED_UP);

            await toTheLedge();
            await walker.use('Barrel', 'Get in', { quiet: 12 });
            expect(heard('The barrel falls off the ledge.')).toBe(true);
            expect(where()).toEqual(WASHED_UP);
        },
        PLAY,
    );

    it(
        'floods whoever has not Glarial’s amulet, and lets in whoever has',
        async () => {
            walker.me.removeFirstItem('rs:glarial_s_amulet');
            await toTheLedge();
            listens();
            await walker.use('Ledge', 'Open', { quiet: 12 });
            expect(where()).toEqual(WASHED_UP);
            expect(sent.sounds.filter(({ id }) => id === Sound.splash)).toHaveLength(1);
            expect(journal.filter(({ what }) => what === 'hurt').map(({ detail }) => detail)).toEqual([8]);

            walker.me.giveItem('rs:glarial_s_amulet');
            await toTheLedge();
            await walker.use('Ledge', 'Open', { quiet: 12 });
            expect(where()).toEqual([2575, 9861]);
            expect(await stage()).toBe(5);
        },
        PLAY,
    );

    it(
        'has the key, the doors, and the pillars that take their runes',
        async () => {
            await walker.go(2589, 9887, 2);
            await walker.use('Crate', 'Search', { near: { x: 2589, y: 9888 }, quiet: 12 });
            expect(walker.count('rs:a_key:298')).toBe(1);
            await walker.go(2568, 9892, 1);
            listens();
            await walker.use('Door', 'Open', { near: { x: 2568, y: 9893 } });
            expect(heard('The door is locked.')).toBe(true);
            await walker.useOn('rs:a_key:298', 'Door', 'object', { near: { x: 2568, y: 9893 } });
            await walker.go(2566, 9900, 1);
            await throughUpperDoor();
            expect(walker.at.y).toBeGreaterThan(9901);
            expect(await stage()).toBe(6);

            RUNES.forEach(rune => walker.me.giveItem({ itemId: gameId(rune), amount: 10 }));
            await walker.useOn(RUNES[0], 'Pillar', 'object', { near: PILLARS[0] });
            listens();
            await walker.useOn(RUNES[0], 'Pillar', 'object', { near: PILLARS[0] });
            expect(heard('You remember putting that type of rune there.')).toBe(true);
            expect(walker.count(RUNES[0])).toBe(9);

            // One is not enough
            listens();
            await walker.useOn('rs:glarial_s_amulet', 'Statue of Glarial', 'object', { quiet: 12 });
            expect(heard('A large boulder hits you on the head!')).toBe(true);
            expect([walker.count('rs:glarial_s_amulet'), await stage()]).toEqual([1, 6]);

            for (const [n, pillar] of PILLARS.entries()) {
                for (const rune of n === 0 ? RUNES.slice(1) : RUNES) {
                    await walker.useOn(rune, 'Pillar', 'object', { near: pillar });
                }
            }
            expect(RUNES.map(rune => walker.count(rune))).toEqual([4, 4, 4]);
        },
        PLAY,
    );

    it(
        'raises the ground for the amulet, and floods whoever takes the treasure for nothing',
        async () => {
            listens();
            await walker.useOn('rs:glarial_s_amulet', 'Statue of Glarial', 'object', { quiet: 12 });
            expect(
                cameAt(
                    'You place the amulet around the neck of the statue.',
                    'You hear a loud rumble from beneath...',
                    'The ground raises up before you!',
                ),
            ).toEqual([0, 3, 6]);
            expect(where()).toEqual([2603, 9914]);
            expect([walker.count('rs:glarial_s_amulet'), await stage()]).toEqual([0, 8]);

            await walker.use('Chalice of Eternity', 'Take treasure', { quiet: 14 });
            expect(where()).toEqual(WASHED_UP);
        },
        PLAY,
    );

    it(
        'gives the treasure for Glarial’s ashes, once one has come back by the same door',
        async () => {
            walker.me.giveItem('rs:glarial_s_amulet');
            await toTheLedge();
            await walker.use('Ledge', 'Open', { quiet: 12 });
            await walker.go(2568, 9892, 1);
            await walker.useOn('rs:a_key:298', 'Door', 'object', { near: { x: 2568, y: 9893 } });
            await walker.go(2566, 9900, 1);
            await throughUpperDoor();
            await walker.step(4);
            expect(where()).toEqual([2604, 9901]);
            await walker.go(2603, 9912, 1);

            const { attack, strength } = walker.me.skills;
            const before = [attack.exp, strength.exp];
            sent.jingles.splice(0);
            await walker.useOn('rs:glarial_s_urn', 'Chalice of Eternity', 'object', { quiet: 12 });
            expect(await stage()).toBe(10);
            expect([attack.exp - before[0], strength.exp - before[1]]).toEqual([13_750, 13_750]);
            expect(await walker.screen()).toEqual(
                expect.arrayContaining(['1 Quest Point', '13,750 Strength XP', '13,750 Attack XP', '2 diamonds', '2 gold bars']),
            );
            expect(sent.jingles.map(({ id }) => id)).toContain(COMPLETE_JINGLE);
            await walker.closeScreen();
            expect(
                ['rs:diamond', 'rs:gold_bar', 'rs:mithril_seeds', 'rs:glarial_s_urn', 'rs:glarial_s_urn:297'].map(item =>
                    walker.count(item),
                ),
            ).toEqual([2, 2, 40, 0, 1]);
            await walker.use('Chalice of Eternity', 'Take treasure');
            expect(heard('The chalice only contains some old ashes.')).toBe(true);
            await walker.go(2604, 9902, 1);
            await walker.use('Door', 'Open', { near: { x: 2604, y: 9900 }, quiet: 12 });
            expect(where()).toEqual([2566, 9901]);
        },
        PLAY,
    );
});
