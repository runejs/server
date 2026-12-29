import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { Gate } from '@plugins/quests/fishing-contest/ground';
import { Stage, isDone, stageOf, stateOf } from '@plugins/quests/fishing-contest/stages';
import { STRANGER } from '@plugins/quests/fishing-contest/stranger';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/**
 * Fishing Contest on foot and by the client: from Vestri's stairs to McGrubor's Wood for worms, to Hemenster, once to lose and once to win, and
 * back to go down those stairs. What must be so: plans/server/review/quest-fishing-contest.md, whose numbers the tests name.
 */
describe('Fishing Contest', () => {
    const PLAY = 1_800_000;
    const WITH_VESTRI = [2821, 3487] as const;
    const STAIRS_DOWN = { x: 2820, y: 3484 };
    const RAILING = { x: 2662, y: 3500 };
    const BEFORE_RAILING = [2661, 3500] as const;
    const BY_VINES = [2632, 3497] as const;
    const BEFORE_GATE = [2643, 3441] as const;
    const GATE = { x: 2642, y: 3441 };
    const WITH_BONZO = [2640, 3437] as const;
    const BY_PIPES = [2638, 3443] as const;
    const BY_WILLOW = [2632, 3436] as const;
    const CASTS = 622;
    const Sound = { gate: 67, whistle: 1567 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];

    const stage = (): number => stageOf(walker.me);
    const said = (lines: string[]): string => lines.join(' / ');
    const varp = async (id: number): Promise<number> => (await player.varp(id)).value >>> 0;
    const lines = (): string[] => journal.filter(({ what }) => what === 'line').map(({ detail }) => String(detail));
    const page = async (): Promise<string> => {
        const { text, clipped } = await readJournal(player, time, 'Fishing Contest');
        expect(clipped).toEqual([]);
        await walker.closeScreen();
        return text;
    };
    /** Where the client shows the stranger: once, wherever that is. */
    const stranger = async (): Promise<string[]> =>
        (await player.look(20)).entities
            .filter(({ type, name }) => type === 'npc' && name === 'Sinister Stranger')
            .map(({ at }) => `${at.x},${at.y}`);
    const leavesOpen = (): number[] =>
        [2643, 2644].flatMap(x =>
            walker.me.instance.getTileModifications(new Position(x, 3442, 0)).mods.spawnedObjects.map(({ objectId }) => objectId),
        );
    const fishesAt = async (near: { x: number; y: number }): Promise<string> =>
        said(await walker.useNpc('Fishing spot', 'Bait', { near, quiet: 6 }));
    const WILLOW_SPOT = { x: 2630, y: 3435 };
    const PIPES_SPOT = { x: 2637, y: 3444 };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 11, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: WITH_VESTRI[0], y: WITH_VESTRI[1] },
            skills: { hitpoints: 99, defence: 99, fishing: 10 },
            settings: { runEnabled: true },
            inventory: [{ itemId: gameId('rs:coins'), amount: 20 }, ...['rs:spade', 'rs:fishing_rod', 'rs:garlic', 'rs:logs'].map(gameId)],
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is kept from the stairs by Vestri (2), and befriends him (1)',
        async () => {
            const halted = said(
                await walker.use('Stairs', 'Climb-down', { near: STAIRS_DOWN, choices: ["Oh, sorry, I hadn't realised it was private."] }),
            );
            expect(halted).toContain('Hoi there! Halt!');
            expect(walker.at.y).toBeLessThan(6400);
            expect(await page()).toContain('I can start this quest by speaking to the Dwarves at the');
            const trusted = said(
                await walker.talk('Vestri', [
                    'I was wondering what was down those stairs?',
                    'Why not?',
                    "If you were my friend I wouldn't mind it.",
                    "Well, let's be friends!",
                    'And how am I meant to do that?',
                ]),
            );
            expect(trusted).toContain('Go to Hemenster and do us proud!');
            expect([stage(), walker.count('rs:fishing_pass'), await varp(11)]).toEqual([Stage.hasPass, 1, 1]);
            expect(said(await walker.talk('Vestri'))).toContain('Maybe old Jack can give you a few tips.');
        },
        PLAY,
    );

    it(
        "digs worms out of McGrubor's Wood (11), and hears of them from Grandpa Jack (20)",
        async () => {
            await walker.go(2653, 3451, 3);
            const hinted = said(
                await walker.talk('Grandpa Jack', [
                    'Are you entering the fishing competition?',
                    "I don't suppose you could give me any hints?",
                ]),
            );
            expect(hinted).toContain('The best sort of bait for them is red vine worms.');
            await walker.go(...BEFORE_RAILING);
            await walker.use('Loose Railing', 'Squeeze-through', { near: RAILING });
            await walker.go(...BY_VINES, 1);
            for (let dug = 0; dug < 4; dug++) {
                await walker.use('Vine', 'Check');
            }
            expect(walker.count('rs:red_vine_worm')).toBe(4);
            await walker.go(RAILING.x, RAILING.y, 1);
            await walker.use('Loose Railing', 'Squeeze-through', { near: RAILING });
        },
        PLAY,
    );

    it(
        'shows Morris the pass, and is through in the ticks recorded (4)',
        async () => {
            await walker.go(...BEFORE_GATE);
            journal.splice(0);
            const { ref } = (await walker.seen('Gate', 'object', { near: GATE }))!;
            await clickInView(player, time, ref, 'Open');
            const shown: string[] = [];
            for (let tick = 0; tick < 12 && !(await walker.isTalking()); tick++) {
                await walker.step();
            }
            shown.push(...(await walker.outcome([], 1)));
            expect(said(shown)).toContain('Talk to Bonzo to enter the competition.');
            const [opened] = ticksOf(journal, 'sound', Sound.gate);
            expect(ticksOf(journal, 'step', `${GATE.x},`)).toEqual([opened]);
            await walker.step(4);
            expect([walker.at.x, leavesOpen()]).toEqual([GATE.x, []]);
            expect((await walker.seen('Gate', 'object', { near: GATE }))?.id).toBe(Gate.right);
        },
        PLAY,
    );

    it(
        'is called to pay at the first cast (7), has its place by the willow (6), and loses with what bites there (12, 14)',
        async () => {
            await walker.go(...BY_WILLOW, 1);
            const { ref } = (await walker.seen('Fishing spot', 'npc', { near: WILLOW_SPOT }))!;
            await clickInView(player, time, ref, 'Bait');
            const called: string[] = [];
            // To his table by themselves, where he goes on
            called.push(...(await walker.outcome(["I'll enter the competition please."], 8)));
            expect(said(called)).toContain('Hey, you need to pay to enter the competition first!');
            expect(said(called)).toContain('Your fishing competition spot is beside the willow tree.');
            expect([stage(), walker.count('rs:coins'), await varp(12)]).toEqual([Stage.fishesByWillow, 15, 4]);
            expect(said(await walker.useNpc('Bonzo', 'Pay'))).toContain("You've already paid");
            expect(await page()).toContain('next to the willow tree');

            await walker.go(...BY_PIPES, 1);
            expect(await fishesAt(PIPES_SPOT)).toContain('I like to savour the aroma coming from these pipes.');
            await walker.go(...BY_WILLOW, 1);
            for (const catches of [1, 2, 3]) {
                journal.splice(0);
                const heard = await fishesAt(WILLOW_SPOT);
                expect(lines()).toContain('You catch a sardine.');
                const [cast] = ticksOf(journal, 'gesture', CASTS);
                expect(ticksOf(journal, 'line', 'You catch a sardine.')).toEqual([cast + 3]);
                if (catches === 3) {
                    // The third is the last (13), and they are judged at his table
                    expect(ticksOf(journal, 'sound', Sound.whistle)).toEqual([cast + 3]);
                    expect(heard).toContain("Okay folks, time's up!");
                    expect(heard).toMatch(/And the winner is\.\.\. (The stranger in black!|local favourite - Big Dave!)/);
                }
            }
            expect([stage(), walker.count('rs:raw_sardine'), walker.count('rs:red_vine_worm'), await varp(12)]).toEqual([
                Stage.hasPass,
                0,
                1,
                0,
            ]);
        },
        PLAY,
    );

    it(
        'puts other things and garlic up the pipe (8, 9), and sees the stranger go over to the willow',
        async () => {
            await walker.go(...BY_PIPES, 1);
            expect(said(await walker.use('Wall Pipe', 'Search'))).toContain("Ewww - it's a smelly sewage pipe.");
            expect(said(await walker.useOn('rs:logs', 'Wall Pipe', 'object'))).toContain("I really don't see the point");
            expect(said(await walker.useOn('rs:garlic', 'Wall Pipe', 'object'))).toContain('You stash the garlic in the pipe.');
            expect(said(await walker.use('Wall Pipe', 'Search'))).toContain('I shoved some garlic up here.');
            expect([walker.count('rs:garlic'), await varp(12)]).toEqual([0, 1]);
            expect(await stranger()).toHaveLength(1);

            await walker.go(...WITH_BONZO, 1);
            const placed = said(await walker.talk('Bonzo', ["I'll enter the competition please."]));
            expect(placed).toContain('WHAT is that GHASTLY smell???');
            expect(placed).toContain('Your fishing competition spot is now beside the pipes.');
            expect([stage(), walker.count('rs:coins'), await varp(12)]).toEqual([Stage.fishesByPipes, 10, 21]);
            await walker.step(20);
            expect(await stranger()).toEqual(['2631,3435']);
            expect(scene.world.findNpcsByKey(STRANGER).filter((npc: Npc) => npc.exists)).toHaveLength(2);
        },
        PLAY,
    );

    it(
        'wins with a carp from the pipes (12 to 14), and needs no more of them',
        async () => {
            await walker.go(...BY_WILLOW, 1);
            expect(await fishesAt(WILLOW_SPOT)).toContain('I think you will find that is my spot.');
            await walker.go(...BY_PIPES, 1);
            journal.splice(0);
            await fishesAt(PIPES_SPOT);
            expect(lines()).toContain('You catch a giant carp.');
            await walker.go(...WITH_BONZO, 1);
            const won = said(await walker.talk('Bonzo', ['I have this big fish. Is it enough to win?']));
            expect(won).toContain("Well, we'll just wait till time is up.");
            expect(won).toContain('You are given the Hemenster fishing trophy!');
            expect([stage(), walker.count('rs:raw_giant_carp'), walker.count('rs:fishing_trophy')]).toEqual([Stage.hasWon, 0, 1]);
            expect(said(await walker.talk('Bonzo'))).toContain("I think I'll keep them to myself.");
            await walker.go(...BY_PIPES, 1);
            expect(await fishesAt(PIPES_SPOT)).toContain('You have already won the fishing competition!');
            expect(await page()).toContain('back to the Dwarf at the side of');
            await walker.go(GATE.x, GATE.y);
            await walker.use('Gate', 'Open', { near: GATE });
            expect(walker.at.x).toBe(GATE.x + 1);
        },
        PLAY,
    );

    it(
        'brings Vestri the trophy, is let in (17), and comes out at the other end (18, 19)',
        async () => {
            await walker.go(...WITH_VESTRI, 3);
            const { fishing } = walker.me.skills;
            const before = fishing.exp;
            expect(said(await walker.talk('Vestri'))).toContain("It's even more shiny and gold than I thought possible...");
            await walker.step(2);
            const scroll = said(await walker.screen());
            expect(scroll).toContain('You have completed the Fishing Competition Quest!');
            expect(scroll).toContain('Access to Tunnel shortcut');
            await walker.closeScreen();
            expect(said(await walker.outcome([], 4))).toContain('Why the tunnel of course!');
            expect([isDone(walker.me), walker.count('rs:fishing_trophy'), fishing.exp - before]).toEqual([true, 0, 2437.5]);
            expect([await varp(11), stateOf(walker.me).strangerGone]).toEqual([5, true]);
            expect(said(await walker.talk('Vestri'))).toContain('Welcome, oh great Fishing Champion!');

            await walker.use('Stairs', 'Climb-down', { near: STAIRS_DOWN });
            expect(walker.at).toEqual({ x: 2820, y: 9882, level: 0 });
            await walker.go(2876, 9878, 1);
            await walker.use('Stairs', 'Climb-up', { near: { x: 2876, y: 9880 } });
            expect(walker.at).toEqual({ x: 2877, y: 3482, level: 0 });
            await walker.use('Stairs', 'Climb-down', { near: { x: 2876, y: 3480 } });
            expect(walker.at).toEqual({ x: 2876, y: 9878, level: 0 });
        },
        PLAY,
    );
});
