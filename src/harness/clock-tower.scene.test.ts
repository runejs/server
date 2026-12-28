import { findNpc } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { hitpointsOf } from '@plugins/combat/core/combat-state';
import { Loc } from '@plugins/quests/clock-tower/cage';
import { RAT } from '@plugins/quests/clock-tower/rats';
import { Stage, isDone, stageOf, stateOf } from '@plugins/quests/clock-tower/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal } from './talk';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/**
 * Clock Tower from Brother Kojo's question to his reward, on foot and by the client: the four cellars, the cage with its levers and rats, and a
 * cog on each floor of the tower. What must be so: plans/server/review/quest-clock-tower.md, whose numbers the tests name.
 */
describe('Clock Tower', () => {
    const PLAY = 900_000;
    const LEVER_DOWN = 834;
    const Sound = { lever: 2400, grate: 69 };
    const WITH_KOJO = [2569, 3248] as const;
    const CELLAR_LADDER = { x: 2566, y: 3242 };
    const LADDER_UP = { x: 2566, y: 9642 };
    const STAIRCASE = { x: 2572, y: 3240 };
    const BY_THE_LEVERS = [2592, 9661] as const;
    const GATE = { x: 2595, y: 9657 };
    const GATE_OPEN = { x: 2596, y: 9657 };
    const BACK_GATE = { x: 2579, y: 9656 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];

    const stage = (): number => stageOf(walker.me);
    const said = (lines: string[]): string => lines.join(' / ');
    const varp = async (): Promise<number> => (await player.varp(10)).value >>> 0;
    const at = async () => [stage(), await varp()];
    const lines = (): string[] => journal.filter(({ what }) => what === 'line').map(({ detail }) => String(detail));
    const page = async (): Promise<string> => {
        const { text, clipped } = await readJournal(player, time, 'Clock Tower');
        expect(clipped).toEqual([]);
        await walker.closeScreen();
        return text;
    };
    /** What stands on a tile for the client: its numbers. */
    const seenOn = async ({ x, y }: { x: number; y: number }) =>
        (await player.look(20)).entities
            .filter(entity => entity.type === 'object' && entity.at.x === x && entity.at.y === y)
            .map(({ id }) => id);
    const standsOpen = () =>
        walker.me.instance
            .getTileModifications(new Position(GATE_OPEN.x, GATE_OPEN.y, 0))
            .mods.spawnedObjects.some(({ objectId }) => objectId === Loc.gateLeaf);
    const rats = () => scene.world.findNpcsByKey(RAT).filter(({ exists }) => exists);
    const cogOnSpindle = async (cog: string, near: { x: number; y: number }) => {
        journal.splice(0);
        await walker.useOn(`rs:${cog}_cog`, 'Clock spindle', 'object', { near });
        return lines();
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 10, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 2572, y: 3252 },
            skills: { hitpoints: 99, defence: 99, attack: 90, strength: 90 },
            settings: { runEnabled: true },
            inventory: [gameId('rs:bucket_of_water')],
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'keeps its cogs from whoever has not been asked (1), and is taken up at the third asking (20)',
        async () => {
            await walker.go(...WITH_KOJO, 2);
            const declined = said(await walker.talk('Brother Kojo', ['Not now old monk.']));
            expect(declined).toContain('Do you happen to know the time?');
            expect(declined).toContain('Come back and let me know if you change your mind.');
            expect(await page()).toContain('I can start this quest by talking to Brother Kojo at the');

            await walker.climb('Climb-down', CELLAR_LADDER);
            await walker.go(2583, 9616, 2);
            journal.splice(0);
            await walker.reachFor('rs:red_cog');
            expect([lines(), walker.count('rs:red_cog')]).toEqual([['You must speak to Brother Kojo to begin this quest.'], 0]);
            await walker.go(LADDER_UP.x, LADDER_UP.y + 1, 1);
            await walker.climb('Climb-up', LADDER_UP);
            expect(await at()).toEqual([0, 0]);

            await walker.go(...WITH_KOJO, 2);
            const asked = said(await walker.talk('Brother Kojo', ['How much reward are we talking?', 'OK old monk, what can I do?']));
            expect(asked).toContain('I assure you I will give you a fair reward');
            expect(asked).toMatch(/thank you kind (sir|madam)!/);
            expect(asked).toContain('the cellar is full of strange beasts!');
            expect(await at()).toEqual([Stage.looksForCogs, 1]);
            expect(said(await walker.talk('Brother Kojo'))).toContain('Place one cog on a pole');
        },
        PLAY,
    );

    it(
        'carries one cog at a time (2) to its own spindle, and to no other (9, 10)',
        async () => {
            await walker.climb('Climb-down', CELLAR_LADDER);
            await walker.go(2583, 9616, 2);
            await walker.take('rs:red_cog');
            await walker.go(2611, 9639, 2);
            journal.splice(0);
            await walker.reachFor('rs:black_cog');
            // Before anything about its heat (3)
            expect(lines()).toEqual(['The cogs are too heavy to carry more than one at a time.']);

            await walker.go(LADDER_UP.x + 1, LADDER_UP.y + 1, 1);
            expect(await cogOnSpindle('red', { x: 2570, y: 9642 })).toEqual(["The cog doesn't seem to fit."]);
            await walker.climb('Climb-up', LADDER_UP);
            expect(await cogOnSpindle('red', { x: 2567, y: 3241 })).toEqual(["The cog doesn't seem to fit."]);
            expect([walker.count('rs:red_cog'), stage()]).toEqual([1, Stage.looksForCogs]);
            expect(await cogOnSpindle('red', { x: 2568, y: 3243 })).toEqual(['The cog fits perfectly.']);
            expect([walker.count('rs:red_cog'), ...(await at())]).toEqual([0, Stage.placedOne, 2]);
            expect(said(await walker.talk('Brother Kojo'))).toContain("Come see me when you've done the other three.");
        },
        PLAY,
    );

    it(
        'cools the black cog with water before it can be taken (4, 5)',
        async () => {
            await walker.climb('Climb-down', CELLAR_LADDER);
            await walker.go(2611, 9639, 2);
            expect(said(await walker.reachFor('rs:black_cog'))).toContain('The cog is red hot from the flames.');
            expect([walker.count('rs:black_cog'), walker.count('rs:bucket_of_water')]).toEqual([0, 1]);
            // Used from some way off, it is walked to first
            await walker.go(2606, 9639, 2);
            const from = walker.at;
            expect(said(await walker.reachFor('rs:black_cog', 'rs:bucket_of_water'))).toContain('You pour water over the cog.');
            expect(walker.at).not.toEqual(from);
            expect([walker.count('rs:black_cog'), walker.count('rs:bucket_of_water'), walker.count('rs:bucket')]).toEqual([0, 0, 1]);
            await walker.take('rs:black_cog');
            await walker.go(LADDER_UP.x + 1, LADDER_UP.y + 1, 1);
            expect(await cogOnSpindle('black', { x: 2570, y: 9642 })).toEqual(['The cog fits perfectly.']);
            expect(await at()).toEqual([Stage.placedTwo, 3]);
            const text = await page();
            expect(text).toContain('I have successfully placed the Black Cog on its spindle');
            expect(text).toContain("I haven't placed the White Cog on its spindle yet");
        },
        PLAY,
    );

    it(
        'opens the cage by one lever of the two, and shuts it again (13, 14)',
        async () => {
            await walker.go(2564, 9661, 1);
            await walker.take('rs:rat_poison');
            await walker.go(...BY_THE_LEVERS, 1);
            const gateWas = await seenOn(GATE);
            expect(gateWas).toContain(Loc.gate);
            await walker.use('Lever', 'Pull', { near: { x: 2593, y: 9661 } });
            expect([await seenOn(GATE), standsOpen()]).toEqual([gateWas, false]);
            expect(await seenOn({ x: 2593, y: 9661 })).toContain(Loc.idleLeverPulled);

            journal.splice(0);
            await walker.use('Lever', 'Pull', { near: { x: 2591, y: 9661 } });
            const [pulled] = ticksOf(journal, 'gesture', LEVER_DOWN);
            expect(ticksOf(journal, 'sound', Sound.lever)).toEqual([pulled]);
            expect([standsOpen(), (await seenOn(GATE)).includes(Loc.gate)]).toEqual([true, false]);
            expect(await seenOn({ x: 2591, y: 9661 })).toContain(Loc.cageLeverPulled);

            await walker.use('Lever', 'Pull', { near: { x: 2591, y: 9661 } });
            expect([standsOpen(), await seenOn(GATE)]).toEqual([false, gateWas]);
        },
        PLAY,
    );

    it(
        'does not open from outside (15), and gives way at the back once the rats have died of their supper (16 to 19)',
        async () => {
            await walker.go(GATE.x + 1, GATE.y, 1);
            journal.splice(0);
            await walker.use('Gate', 'Open', { near: GATE });
            expect(lines()).toEqual(["The door doesn't seem to open from here..."]);

            await walker.go(...BY_THE_LEVERS, 1);
            await walker.use('Lever', 'Pull', { near: { x: 2591, y: 9661 } });
            await walker.go(2590, 9656, 2);

            await walker.go(BACK_GATE.x + 1, BACK_GATE.y, 1);
            journal.splice(0);
            await walker.use('Gate', 'Go-through', { near: BACK_GATE });
            expect(lines()).toEqual(['This door does not seem to be openable.']);

            await walker.go(2586, 9653, 2);
            const eaters = rats();
            expect(eaters.length).toBeGreaterThan(8);
            const fell = new Map<Npc, number>();
            const fellAt = new Map<Npc, { x: number; y: number }>();
            /** The client draws one figure a tile: of two that fall on one, one would never be seen to. */
            const shared: string[] = [];
            const gone = new Map<Npc, number>();
            const falls = findNpc(RAT)!.combatAnimations!.death;
            for (const rat of eaters) {
                const plays = rat.playAnimation.bind(rat);
                rat.playAnimation = animation => {
                    // One the player has struck down falls the same way, with nothing left
                    if (animation === falls && hitpointsOf(rat) > 0) {
                        fell.set(rat, scene.world.currentTick);
                        fellAt.set(rat, { x: rat.position.x, y: rat.position.y });
                        if (eaters.some(other => other !== rat && other.exists && other.position.equals(rat.position))) {
                            shared.push(`${rat.position.x},${rat.position.y}`);
                        }
                    }
                    plays(animation);
                };
                const kill = rat.kill.bind(rat);
                rat.kill = respawn => {
                    gone.set(rat, scene.world.currentTick);
                    kill(respawn);
                };
            }
            /** How far each is from its supper when it is laid, and how near it comes before it makes for the gate. */
            const SUPPER = { x: 2586, y: 9654 };
            const fromSupper = ({ position: { x, y } }: Npc): number => Math.max(Math.abs(x - SUPPER.x), Math.abs(y - SUPPER.y));
            const comes = new Map<Npc, number[]>(eaters.map(rat => [rat, []]));
            const watch = scene.world.tickComplete.subscribe(() => {
                if (stateOf(walker.me).ratsPoisoned) {
                    comes.forEach((away, rat) => away.length < 6 && away.push(fromSupper(rat)));
                }
            });
            journal.splice(0);
            await walker.useOn('rs:rat_poison', 'Food trough', 'object');
            await walker.step(16);
            watch.unsubscribe();
            const far = [...comes.values()].filter(([first]) => first > 1);
            expect(far.length).toBeGreaterThan(4);
            expect(far.filter(away => Math.min(...away) < away[0]).length).toBeGreaterThan(far.length / 2);
            // And from there all run on, however many are in one another's way (rune-js-cutscenes' CT-2: three of eleven had stood still)
            const beside = [...fellAt.values()].filter(({ x, y }) => Math.max(Math.abs(x - SUPPER.x), Math.abs(y - SUPPER.y)) <= 1);
            expect(beside.length).toBeLessThan(2);
            const fed = [
                'The rats swarm towards the poisoned food...',
                '...and devour it hungrily.',
                'You see them smashing against the gates in a panic.',
                'They seem to be dying.',
            ];
            const [served] = ticksOf(journal, 'line', fed[0]);
            expect(fed.map(line => ticksOf(journal, 'line', line))).toEqual(fed.map(() => [served]));
            expect(walker.count('rs:rat_poison')).toBe(0);
            // The journal counts the player's own ticks, from when they came in, and the rats fall by the world's: between two ticks that one is on already
            const ahead = scene.world.currentTick - 1 - walker.me.tickQueue.currentTick;
            const ends = [...gone]
                .filter(([rat]) => fell.has(rat))
                .map(([rat, tick]) => [fell.get(rat)! - ahead - served, tick - fell.get(rat)!]);
            expect(ends.length).toBeGreaterThan(6);
            expect(shared).toEqual([]);
            for (const [lived, lay] of ends) {
                expect([11, 12]).toContain(lived);
                expect(lay).toBe(2);
            }
            expect(stateOf(walker.me).ratsPoisoned).toBe(true);
            expect(await varp()).toBe(3 + 16);

            await walker.go(BACK_GATE.x, BACK_GATE.y, 1);
            journal.splice(0);
            const read = said(await walker.use('Gate', 'Go-through', { near: BACK_GATE }));
            expect(read).toContain('loose of its hinges. You pick it up and go through.');
            expect(ticksOf(journal, 'sound', Sound.grate)).toHaveLength(1);
            expect(walker.at.x).toBeLessThan(BACK_GATE.x);
        },
        PLAY,
    );

    it(
        'takes the white cog up through the trapdoor to the second floor',
        async () => {
            await walker.take('rs:white_cog');
            await walker.climb('Climb-up', { x: 2575, y: 9655 });
            expect(walker.at.y).toBeLessThan(6400);
            await walker.go(STAIRCASE.x, STAIRCASE.y - 1, 2);
            await walker.climb('Climb-up', STAIRCASE);
            await walker.climb('Climb-up', STAIRCASE);
            expect(walker.at.level).toBe(2);
            expect(await cogOnSpindle('white', { x: 2567, y: 3241 })).toEqual(['The cog fits perfectly.']);
            expect(await at()).toEqual([Stage.placedThree, 4 + 16]);
        },
        PLAY,
    );

    it(
        "finds the blue cog behind the wall that turns, and is paid for the clock's four (22, 24)",
        async () => {
            await walker.climb('Climb-down', STAIRCASE);
            await walker.climb('Climb-down', STAIRCASE);
            await walker.go(...WITH_KOJO, 2);
            expect(said(await walker.talk('Brother Kojo'))).toContain('One left.');
            await walker.go(2621, 3260, 1);
            await walker.climb('Climb-down', { x: 2621, y: 3261 });
            await walker.go(2576, 9631);
            await walker.use('Wall', 'Push', { near: { x: 2575, y: 9631 } });
            expect(walker.at.x).toBeLessThanOrEqual(2575);
            await walker.take('rs:blue_cog');
            await walker.climb('Climb-up', { x: 2572, y: 9631 });
            await walker.go(STAIRCASE.x, STAIRCASE.y - 1, 2);
            await walker.climb('Climb-up', STAIRCASE);
            expect(await cogOnSpindle('blue', { x: 2569, y: 3240 })).toEqual(['The cog fits perfectly.']);
            expect(await at()).toEqual([Stage.placedAll, 5 + 16]);
            expect(await page()).toContain('I should speak to Brother Kojo and claim my reward');

            await walker.climb('Climb-down', STAIRCASE);
            await walker.go(...WITH_KOJO, 2);
            expect(said(await walker.talk('Brother Kojo'))).toContain('And as promised, here is your reward!');
            await walker.step(2);
            const scroll = said(await walker.screen());
            expect(scroll).toContain('You have completed the Clock Tower Quest!');
            expect(scroll).toContain('500 coins');
            await walker.closeScreen();
            expect([isDone(walker.me), walker.count('rs:coins'), await varp()]).toEqual([true, 500, 8 + 16]);
            expect(said(await walker.talk('Brother Kojo'))).toContain("It's just like new.");
            expect(await page()).toContain('Brother Kojo was grateful for all my help and rewarded me.');
        },
        PLAY,
    );

    it(
        'keeps its cogs from whoever is done (1)',
        async () => {
            await walker.climb('Climb-down', CELLAR_LADDER);
            await walker.go(2583, 9616, 2);
            journal.splice(0);
            await walker.reachFor('rs:red_cog');
            expect([lines(), walker.count('rs:red_cog')]).toEqual([['You have already completed this quest.'], 0]);
        },
        PLAY,
    );
});
