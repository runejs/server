import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { FLOCKS, type Flock, Sheep, Stage, isDone, stageOf, stateOfSheep } from '@plugins/quests/sheep-herder/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal } from './talk';
import type { Lockstep } from './time';
import { drivesOneOf } from './util/herd';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/**
 * Sheep Herder from the councillor's worry to his thanks, on foot and by the client: the suit, the prod out of the barn, and one sheep of each kind
 * driven to the gate from where its flock stands. What must be so: plans/server/review/quest-sheep-herder.md, whose numbers the tests name.
 */
describe('Sheep Herder', () => {
    const PLAY = 1_800_000;
    const WITH_HALGRIVE = [2617, 3298] as const;
    const WITH_ORBON = [2614, 3305] as const;
    const OUTSIDE = [2593, 3361] as const;
    /** The gate's own tiles, before its leaves: here stands whoever tries it from outside. */
    const AT_GATE = 2594;
    const INSIDE = [2597, 3361] as const;
    const Moves = { prods: 799, feedsFurnace: 899, falls: 253 };
    const Sound = { cattleprod: 756, furnace: 2725 };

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
        const { text, clipped } = await readJournal(player, time, 'Sheep Herder');
        expect(clipped).toEqual([]);
        await walker.closeScreen();
        return text;
    };
    const nameOf = (flock: Flock): string => `Sick-looking sheep (${FLOCKS.indexOf(flock) + 1})`;
    const those = (flock: Flock): Npc[] => scene.world.findNpcsByKey(flock.sheep).filter(({ exists }) => exists);
    const isBeforeGate = ([x, y]: [number, number]): boolean => x >= 2592 && x <= 2594 && y >= 3360 && y <= 3363;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 60, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 2617, y: 3296 },
            skills: { hitpoints: 99, defence: 99 },
            settings: { runEnabled: true },
            inventory: [{ itemId: gameId('rs:coins'), amount: 150 }, gameId('rs:bronze_sword'), gameId('rs:iron_ore')],
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'leaves the sheep and the pen alone before it is asked (1, 9), and is asked at the church (14)',
        async () => {
            const declined = said(await walker.talk('Councillor Halgrive', ["What's wrong?", "That's not a job for me."]));
            expect(declined).toContain('time is of the essence.');
            expect(await page()).toContain('I can start this quest by speaking to Councillor Halgrive');

            await walker.go(2608, 3342, 2);
            journal.splice(0);
            await walker.useNpc(nameOf(FLOCKS[0]), 'Prod');
            expect(lines()).toEqual(["The sheep looks extremely ill and you haven't any reason to interfere with it."]);
            await walker.go(...OUTSIDE);
            const kept = said(await walker.use('Gate', 'Open'));
            expect(kept).toContain('You cannot enter without protective clothing.');
            expect([walker.at.x, stage()]).toEqual([AT_GATE, 0]);

            await walker.go(...WITH_HALGRIVE, 2);
            const asked = said(await walker.talk('Councillor Halgrive', ["What's wrong?", 'I can do that for you.']));
            expect(asked).toContain('The councillor gives you some poisoned sheep feed.');
            expect([stage(), walker.count('rs:sheep_feed'), await varp(60)]).toEqual([Stage.needsSuit, 1, 1]);
            expect(said(await walker.talk('Councillor Halgrive'))).toContain("I'll do my best sir.");
            expect(await page()).toContain('I need to get some protective clothing from Dr Orbon who');
        },
        PLAY,
    );

    it(
        'buys the suit in the church (16), and is let in with it on alone (9)',
        async () => {
            await walker.go(...WITH_ORBON, 2);
            expect(said(await walker.talk('Doctor Orbon', ["Sorry doc, that's too much."]))).toContain(
                'I cannot possibly sell it for less.',
            );
            const sold = said(await walker.talk('Doctor Orbon', ["Ok, I'll take it."]));
            expect(sold).toContain('He hands over a protective suit.');
            expect(['rs:coins', 'rs:plague_jacket', 'rs:plague_trousers'].map(key => walker.count(key))).toEqual([50, 1, 1]);
            expect([stage(), await varp(60)]).toEqual([Stage.herdsSheep, 2]);
            expect(said(await walker.talk('Doctor Orbon'))).toContain('they could infect the entire town');

            await walker.go(...OUTSIDE);
            expect(said(await walker.use('Gate', 'Open'))).toContain("I'm not going in without decent protective clothing.");
            expect(walker.at.x).toBe(AT_GATE);
            await walker.item('rs:plague_jacket', 'Wear');
            await walker.item('rs:plague_trousers', 'Wear');
            await walker.step(2);
            await walker.use('Gate', 'Open');
            expect(walker.at.x).toBe(2595);
            expect(said(await walker.talk('Farmer Brumty'))).toContain('you use the cattle prod from the barn over there');
            await walker.take('rs:cattleprod');
        },
        PLAY,
    );

    it(
        'says what it lacks to a sheep (2, 6, 7)',
        async () => {
            const [first] = FLOCKS;
            await walker.go(2608, 3342, 2);
            expect(said(await walker.useNpc(nameOf(first), 'Prod'))).toMatch(/with my hands!.*appropriate tool/);
            await walker.item('rs:bronze_sword', 'Wield');
            await walker.step(2);
            expect(said(await walker.useNpc(nameOf(first), 'Prod'))).toMatch(/I need to make it move!.*appropriate tool/);
            expect(said(await walker.useOn('rs:cattleprod', nameOf(first), 'npc'))).toContain("I'd do better to equip the cattleprod");
            expect(said(await walker.useOn('rs:sheep_feed', nameOf(first), 'npc'))).toContain(
                "I don't think I should kill the sheep outside the",
            );
            await walker.item('rs:cattleprod', 'Equip');
            await walker.step(2);
        },
        PLAY,
    );

    it.each(FLOCKS.map((flock, kind) => [nameOf(flock), flock, kind] as const))(
        'drives %s to the gate, a tile a prod, feeds it in the pen and burns its bones (3, 4, 10 to 13)',
        async (name, flock, kind) => {
            journal.splice(0);
            // One that has strolled up to the gate by itself as the prod lands is over it, and there is nothing left to drive
            const hasLeapt = (): boolean => ticksOf(journal, 'line', 'obligingly').length > 0;
            const { from, driven } = await drivesOneOf(walker, player, time, those(flock), isBeforeGate, hasLeapt);
            // The better half of the way by the prod: the rest it may go of its own
            expect(driven).toBeGreaterThanOrEqual((Math.abs(from.x - 2593) + Math.abs(from.y - 3361)) / 2);
            expect(ticksOf(journal, 'gesture', Moves.prods).length).toBeGreaterThan(0);
            expect(ticksOf(journal, 'sound', Sound.cattleprod)).toEqual(ticksOf(journal, 'gesture', Moves.prods));

            for (let tries = 0; tries < 20 && !hasLeapt(); tries++) {
                // It may have thought better of it at the very gate: then it is fetched again, or another
                await drivesOneOf(walker, player, time, those(flock), isBeforeGate, hasLeapt);
                if (!hasLeapt()) {
                    await walker.useNpc(name, 'Prod', { quiet: 3 });
                }
            }
            const [leapt] = ticksOf(journal, 'line', 'The sheep obligingly jumps over the gate and into the enclosure.');
            const itsProd = ticksOf(journal, 'gesture', Moves.prods)
                .filter(tick => tick <= leapt)
                .at(-1)!;
            expect(leapt - itsProd).toBe(3);
            expect(stateOfSheep(walker.me, flock)).toBe(Sheep.penned);

            await walker.go(...INSIDE, 1);
            // On its place in the pen, or up to three tiles aside where somebody stands on that: Farmer Brumty strolls in as well
            const [x0, y1] = flock.pen;
            const penned = those(flock).find(({ position }) => position.y === y1 && position.x >= x0 && position.x <= x0 + 3)!;
            expect(penned).toBeDefined();
            const x1 = penned.position.x;
            expect(said(await walker.useNpc(name, 'Prod', { near: { x: x1, y: y1 } }))).toContain('The sheep is already in the enclosure.');
            const falls: number[] = [];
            const plays = penned.playAnimation.bind(penned);
            penned.playAnimation = animation => {
                falls.push(animation as number);
                plays(animation);
            };
            const fed = said(await walker.useOn('rs:sheep_feed', name, 'npc', { near: { x: x1, y: y1 } }));
            expect(fed).toContain('You watch as the sheep collapses dead onto the floor.');
            await walker.step(4);
            expect([falls, penned.exists, walker.count('rs:sheep_feed')]).toEqual([[Moves.falls], false, 1]);
            await walker.take(flock.bones);
            expect(await page()).toContain('Now I must incinerate its bones.');

            journal.splice(0);
            await walker.useOn(flock.bones, 'Incinerator', 'object');
            await walker.step(4);
            const [put] = ticksOf(journal, 'line', 'You put the remains into the furnace.');
            expect(ticksOf(journal, 'gesture', Moves.feedsFurnace)).toEqual([put]);
            expect(ticksOf(journal, 'sound', Sound.furnace)).toEqual([put]);
            expect(ticksOf(journal, 'line', 'The remains burn to dust.')).toEqual([put + 4]);
            expect([walker.count(flock.bones), stateOfSheep(walker.me, flock)]).toEqual([0, Sheep.burnt]);
            expect(((await varp(61)) >> (1 + 3 * kind)) & 7).toBe(6);
            if (kind === 0) {
                expect(said(await walker.useOn('rs:iron_ore', 'Incinerator', 'object'))).toContain(
                    'It is not suitable for crafting or smithing.',
                );
            }
            await walker.go(...OUTSIDE);
        },
        PLAY,
    );

    it(
        'is thanked and paid (18), and has no more to do with sheep (1, 5)',
        async () => {
            expect(await varp(61)).toBe(7020);
            expect(await page()).toContain('reward he has promised me for my hard work.');
            await walker.go(...WITH_HALGRIVE, 2);
            const paid = said(await walker.talk('Councillor Halgrive'));
            expect(paid).toContain('please accept this further 3000 coins as a reward.');
            await walker.step(2);
            const scroll = said(await walker.screen());
            expect(scroll).toContain('You have completed the Sheep Herder Quest!');
            expect(scroll).toContain('3100 coins');
            await walker.closeScreen();
            expect([isDone(walker.me), walker.count('rs:coins'), await varp(60)]).toEqual([true, 3150, 3]);
            expect(said(await walker.talk('Councillor Halgrive'))).toContain('Sadly some more diseased sheep have appeared');
            await walker.go(...WITH_ORBON, 2);
            expect(said(await walker.talk('Doctor Orbon'))).toContain('I hear you managed to dispose of those sheep.');
            await walker.go(2608, 3342, 2);
            expect(said(await walker.useNpc(nameOf(FLOCKS[0]), 'Prod'))).toContain("You've already completed the Sheep Herder quest.");
        },
        PLAY,
    );
});
