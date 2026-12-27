import { soundId } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Elkoy } from '@plugins/quests/tree-gnome-village/elkoy';
import { COMMANDER, NUMBERS, ORB, Stage, stageOf, xOf } from '@plugins/quests/tree-gnome-village/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal } from './talk';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/**
 * Tree Gnome Village up to the first orb, on foot and by the client: the maze to the King, out behind Elkoy, six logs, the three trackers, the
 * ballista off and on the mark, and over the broken wall to the chest.
 */
describe('Tree Gnome Village, to the first orb', () => {
    const PLAY = 1_200_000;
    const MOUTH = { x: 2504, y: 3192 };
    const BY_BOLREN = [2541, 3170] as const;
    const BOLREN = 'King Bolren';
    const MONTAI = 'Commander Montai';
    const BALLISTA_AT = [2509, 3214] as const;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];

    const said = (lines: string[]): string => lines.join(' / ');
    const varp = async (id: number): Promise<number> => (await player.varp(id)).value >>> 0;
    /** The quest's stage, varp 111, and the three trackers heard, out of varp 279. */
    const at = async () => [stageOf(walker.me), await varp(111), ((await varp(279)) >>> 12) & 7];
    const page = async (): Promise<string> => {
        const { text, clipped } = await readJournal(player, time, 'Tree Gnome Village');
        expect(clipped).toEqual([]);
        await walker.closeScreen();
        return text;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 111, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const worn = (key: string) => ({ itemId: gameId(key), amount: 1 });
        scene.placePlayer({
            at: MOUTH,
            skills: { attack: 90, strength: 90, defence: 90, hitpoints: 90 },
            settings: { runEnabled: true, autoRetaliateEnabled: true },
            equipment: { main_hand: worn('rs:rune_scimitar'), torso: worn('rs:rune_platebody'), legs: worn('rs:rune_platelegs') },
            inventory: Array.from({ length: 6 }, () => worn('rs:logs')),
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'finds the King through the maze, and is led out of it by Elkoy',
        async () => {
            expect(await page()).toContain('level 112 Warlord');
            await walker.go(...BALLISTA_AT, 1);
            expect(said(await walker.use('Ballista', 'Fire'))).toContain('The ballista is damaged.');
            await walker.go(2515, 3159, 1);
            await walker.use('Loose Railing', 'Squeeze-through', { near: { x: 2515, y: 3161 } });
            expect(walker.at.y).toBe(3161);
            await walker.go(...BY_BOLREN, 1);
            journal.splice(0);
            const asked = said(await walker.talk(BOLREN, ['Can I help at all?', 'I would be glad to help.']));
            expect(asked).toContain('The truth is my people are in grave danger.');
            expect(asked).toContain("We're out of the maze now.");
            expect(walker.at).toEqual({ ...MOUTH, level: 0 });
            expect(await at()).toEqual([Stage.started, 1, 0]);
            expect(await page()).toContain('Commander Montai');
        },
        PLAY,
    );

    it(
        'goes in with Elkoy and out again',
        async () => {
            const [outside, inside] = Object.values(Elkoy).map(key => scene.world.findNpcsByKey(key)[0]);
            expect([outside, inside].every(Boolean)).toBe(true);
            const led = said(await walker.talk('Elkoy', ['Yes please.']));
            expect(led).toContain('Do you need me to show you back to the village?');
            expect(led).toContain('Ok then, follow me. / Elkoy Please help us get our orb back.');
            expect(walker.at).toEqual({ x: 2515, y: 3159, level: 0 });
            await walker.talk('Elkoy', ['Yes please.']);
            expect(walker.at).toEqual({ ...MOUTH, level: 0 });
        },
        PLAY,
    );

    it(
        'brings Commander Montai six logs, and is sent after his trackers',
        async () => {
            await walker.go(2523, 3209, 2);
            expect(said(await walker.talk(MONTAI, ["Ok, I'll gather some wood."]))).toContain('Six loads of normal logs should do it.');
            expect(await at()).toEqual([Stage.heardMontai, 2, 0]);
            expect(said(await walker.talk(MONTAI))).toContain('You give six loads of logs to the commander.');
            expect([walker.count('rs:logs'), ...(await at())]).toEqual([0, Stage.gaveLogs, 3, 0]);
            expect(said(await walker.talk(MONTAI, ["I'll try my best."]))).toContain("I've sent out three tracker gnomes to gather them.");
            expect(await at()).toEqual([Stage.seeksTrackers, 4, 0]);
        },
        PLAY,
    );

    it(
        'shoots wide without the trackers, and finds the door shut',
        async () => {
            await walker.go(...BALLISTA_AT, 1);
            const wide = said(await walker.use('Ballista', 'Fire', { quiet: 8 }));
            expect(wide).toContain('You enter some random coordinates.');
            expect(wide).toContain('The huge spear completely misses the Khazard stronghold!');
            expect(await at()).toEqual([Stage.seeksTrackers, 4, 0]);
            await walker.go(2502, 3248, 1);
            expect(said(await walker.use('Door', 'Open', { near: { x: 2502, y: 3250 } }))).toContain(
                "I'll need to find another way to get in.",
            );
        },
        PLAY,
    );

    it(
        'hears the three trackers, the second through his bars',
        async () => {
            await walker.go(2497, 3236, 3);
            const third = said(await walker.talk('Tracker gnome 3'));
            const riddles = ['Less than my hands.', 'More than my head.', 'Less than our feet.', 'My legs and your legs'];
            expect(third).toContain(riddles[xOf(walker.me)]);
            expect(await at()).toEqual([Stage.seeksTrackers, 4, 4]);
            await walker.go(2502, 3262, 2);
            expect(said(await walker.talk('Tracker gnome 1'))).toContain('height coordinate.');
            // Through the door of the house he is held in, up to his bars
            await walker.go(2524, 3256);
            expect(said(await walker.talk('Tracker gnome 2'))).toContain('y coordinate.');
            expect(await at()).toEqual([Stage.seeksTrackers, 4, 7]);
        },
        PLAY,
    );

    it(
        'misses by a wrong x, and hits by the right one',
        async () => {
            await walker.go(...BALLISTA_AT, 1);
            const right = xOf(walker.me);
            // The spear is seen to fly: it comes down later than it is let go
            const spears: number[][] = [];
            const { outgoingPackets } = walker.me;
            const sends = outgoingPackets.sendProjectile.bind(outgoingPackets);
            outgoingPackets.sendProjectile = (...shot: Parameters<typeof sends>) => {
                const [from, dx, dy, id, , , lands, , letGo] = shot;
                spears.push([id, from.x + dx, from.y + dy, letGo, lands - letGo]);
                sends(...shot);
            };
            const missed = said(await walker.use('Ballista', 'Fire', { choices: [NUMBERS[(right + 1) % NUMBERS.length]], quiet: 8 }));
            outgoingPackets.sendProjectile = sends;
            expect(spears.filter(([id]) => id === 182)).toEqual([[182, 2509, 3254, 110, 210]]);
            expect(missed).toContain('You enter the height and y coordinates you got from the tracker gnomes.');
            expect(missed).toContain("Evidently that wasn't the right x coordinate.");
            const hit = said(await walker.use('Ballista', 'Fire', { choices: [NUMBERS[right]], quiet: 8 }));
            expect(hit).toContain('the front entrance is reduced to rubble.');
            expect(await at()).toEqual([Stage.firedBallista, 5, 7]);
            expect(await page()).toContain('orb of protection');
        },
        PLAY,
    );

    it(
        'climbs the broken wall, beats the commander, and takes the orb out of the chest upstairs',
        async () => {
            await walker.go(2509, 3250, 1);
            journal.splice(0);
            const [below, above] = [0, 1].map(
                floor => scene.world.findNpcsByKey(COMMANDER).find(({ position }) => position.level === floor)!,
            );
            const cries: string[] = [];
            for (const commander of [below, above]) {
                const says = commander.say.bind(commander);
                commander.say = words => {
                    cries.push(words);
                    return says(words);
                };
            }
            const isGone = async (commander: Npc) => {
                for (let wait = 0; wait < 150 && commander.exists; wait++) {
                    await walker.step();
                }
                expect(commander.exists).toBe(false);
            };
            expect(said(await walker.use('Crumbled wall', 'Climb-over', { quiet: 4 }))).toContain('The wall has been reduced to rubble.');
            expect(walker.at.y).toBeGreaterThan(3253);
            expect(ticksOf(journal, 'gesture', 839)).toHaveLength(1);
            // Struck back at by their own hand
            await isGone(below);
            expect(cries).toEqual(['What? How did you manage to get in here.', "I'll never let you take it."]);
            await walker.climb('Climb-up', { x: 2503, y: 3252 });
            await walker.use('Closed chest', 'Open', { near: { x: 2506, y: 3259 } });
            await isGone(above);
            expect(cries.at(-1)).toBe('Oi! You! Get out of there.');
            expect(said(await walker.use('Open chest', 'Search', { near: { x: 2506, y: 3259 } }))).toContain(
                "the gnomes' stolen orb of protection.",
            );
            expect([walker.count(ORB), ...(await at())]).toEqual([1, Stage.foundOrb, 6, 7]);
            await walker.use('Open chest', 'Search', { near: { x: 2506, y: 3259 } });
            expect(ticksOf(journal, 'line', 'You search the chest, but find nothing.')).toHaveLength(1);
            await walker.use('Open chest', 'Close', { near: { x: 2506, y: 3259 } });
            expect([ticksOf(journal, 'gesture', 535).length, ticksOf(journal, 'sound', soundId('rs:sound/chest_close')).length]).toEqual([
                1, 1,
            ]);
            expect(await walker.seen('Closed chest', 'object', { near: { x: 2506, y: 3259 } })).toBeDefined();
        },
        PLAY,
    );

    it(
        'goes out by the door, and shows the orb round',
        async () => {
            await walker.climb('Climb-down', { x: 2503, y: 3252 });
            await walker.use('Door', 'Open', { near: { x: 2502, y: 3250 } });
            expect(walker.at.y).toBeLessThan(3251);
            await walker.go(2523, 3209, 2);
            expect(said(await walker.talk(MONTAI))).toContain('Incredible, for a human you really are something.');
            await walker.go(2504, 3194, 1);
            const led = said(await walker.talk('Elkoy', ['Yes please.']));
            expect(led).toContain("You're our saviour.");
            expect(led).toContain('Take the orb to King Bolren');
            expect(walker.at).toEqual({ x: 2515, y: 3159, level: 0 });
        },
        PLAY,
    );
});
