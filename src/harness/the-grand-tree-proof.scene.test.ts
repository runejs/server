import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { ROOTS_AT } from '@plugins/quests/the-grand-tree/roots';
import {
    DEMON,
    GLOUGH,
    GLOUGHS_KEY,
    ORDER,
    PLANS,
    QUEST_ID,
    ROCK,
    Stage,
    TWIGS,
    answersFemi,
    isDone,
    stageOf,
} from '@plugins/quests/the-grand-tree/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal } from './talk';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/**
 * The Grand Tree from the wreck on Karamja to its end, on foot and by the client: the password and the foreman, Femi's cart, Anita's key, the
 * plans and the twigs, Glough's demon, the last rock, and what the King opens: the mine, the glider and the spirit tree.
 */
describe('The Grand Tree, from the wreck of the glider', () => {
    const PLAY = 1_800_000;
    const WRECK = { x: 2917, y: 3058 };
    const IN_THE_TREE = [2466, 3494] as const;
    const TREE_LADDER = { x: 2466, y: 3495 };
    const GLOUGHS_LADDER = { x: 2476, y: 3463 };
    const NARNODE = 'King Narnode Shareen';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];

    const said = (lines: string[]): string => lines.join(' / ');
    const varp = async (): Promise<number> => (await player.varp(150)).value >>> 0;
    const at = async () => [stageOf(walker.me), await varp()];
    const page = async (): Promise<string> => {
        const { text, clipped } = await readJournal(player, time, 'The Grand Tree');
        expect(clipped).toEqual([]);
        await walker.closeScreen();
        return text;
    };
    const toKing = () => walker.go(...IN_THE_TREE, 1);
    const climbsTree = async (way: 'Climb-up' | 'Climb-down') => {
        for (let level = 0; level < 3; level++) {
            await walker.climb(way, TREE_LADDER);
        }
    };
    const toGloughs = async () => {
        await walker.go(GLOUGHS_LADDER.x, GLOUGHS_LADDER.y - 1, 1);
        await walker.climb('Climb-up', GLOUGHS_LADDER);
    };
    const experience = () => (['agility', 'attack', 'magic'] as const).map(skill => walker.me.skills[skill].exp);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 151, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const worn = (key: string) => ({ itemId: gameId(key), amount: 1 });
        scene.placePlayer({
            at: WRECK,
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99, agility: 30 },
            settings: { runEnabled: true, autoRetaliateEnabled: true },
            equipment: {
                main_hand: worn('rs:abyssal_whip'),
                off_hand: worn('rs:rune_kiteshield'),
                head: worn('rs:rune_full_helm'),
                torso: worn('rs:rune_platebody'),
                legs: worn('rs:rune_platelegs'),
            },
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
        walker.me.setQuestProgress(QUEST_ID, Stage.outOfPrison);
        answersFemi(walker.me, 'helped');
        await walker.step(2);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is let into the shipyard for the password',
        async () => {
            await walker.go(2944, 3041);
            const held = said(
                await walker.use('Gate', 'Open', {
                    near: { x: 2945, y: 3041 },
                    choices: ['Glough sent me.', 'Ka.', 'Lu.', 'Min.'],
                    quiet: 6,
                }),
            );
            expect(held).toContain("I'm trying to open the gate!");
            expect(held).toContain('Sorry to have kept you.');
            expect(walker.at.x).toBeGreaterThanOrEqual(2945);
            // Shut again behind them
            expect(scene.world.findObjectAtLocation(walker.me, 2438, new Position(2945, 3041, 0)).object).toBeTruthy();
        },
        PLAY,
    );

    it(
        'has the order for the lumber of the foreman, in his office',
        async () => {
            await walker.go(2998, 3043, 2);
            const asked = said(await walker.talk('Foreman', ['Sadly his wife is no longer with us!', 'He loves worm holes.', 'Anita.']));
            expect(asked).toContain("in that case we'd better go to my office.");
            expect(asked).toContain("Tell me again why you're here.");
            expect(asked).toContain('The foreman has given you the lumber order.');
            expect(walker.at.x).toBeLessThan(2976);
            expect([walker.count(ORDER), ...(await at())]).toEqual([1, Stage.hasOrder, 90]);
            await walker.item(ORDER, 'Read');
            await walker.window();
            expect(await walker.screen()).toContain('Order for 30 Karamja battleships');
            await walker.closeScreen();
            await walker.go(2946, 3041);
            await walker.use('Gate', 'Open', { near: { x: 2945, y: 3041 } });
            expect(walker.at.x).toBe(2944);
        },
        PLAY,
    );

    it(
        'comes past the guards in the back of the cart',
        async () => {
            // The guides of 2006 say to bring a teleport for the way back: as that to Ardougne would
            walker.me.teleport(new Position(2662, 3305, 0));
            await walker.step(3);
            await walker.go(2461, 3381, 1);
            expect(said(await walker.use('Gate', 'Open', { near: { x: 2459, y: 3383 } }))).toContain('we have orders not to let you in.');
            expect(walker.at.y).toBeLessThan(3383);
            const hidden = said(await walker.talk('Femi'));
            expect(hidden).toContain('Jump in the back of the cart.');
            expect(hidden).toContain("OK, traveller, you'd better get going.");
            expect([walker.at.x, walker.at.y]).toEqual([2459, 3409]);
            expect((await walker.seen('Cart', 'object'))?.at).toEqual(expect.objectContaining({ x: 2458, y: 3410 }));
            expect(said(await walker.talk('Femi', ['Can I help?']))).toContain('I can manage from here.');
        },
        PLAY,
    );

    it(
        'is not believed, and hears from Charlie where the key is',
        async () => {
            await toKing();
            expect(said(await walker.talk(NARNODE))).toContain("That's an absurd accusation!");
            await climbsTree('Climb-up');
            await walker.go(2466, 3496);
            expect(said(await walker.talk('Charlie'))).toContain("left his chest keys at his girlfriend's.");
            expect(await at()).toEqual([Stage.heardOfKey, 100]);
            await climbsTree('Climb-down');
        },
        PLAY,
    );

    it(
        "has Glough's key of Anita, and his plans out of the chest",
        async () => {
            await walker.go(2390, 3512, 3);
            await walker.climb('Climb-up');
            expect(said(await walker.talk('Anita'))).toContain('Please give this key to Glough, he left it here last night.');
            expect(walker.count(GLOUGHS_KEY)).toBe(1);
            await walker.climb('Climb-down');
            await toGloughs();
            expect(said(await walker.use('Closed chest', 'Open'))).toContain('The chest is locked.');
            expect(said(await walker.useOn(GLOUGHS_KEY, 'Closed chest', 'object'))).toContain('You have found a scroll!');
            expect([walker.count(PLANS), ...(await at())]).toEqual([1, Stage.foundPlans, 110]);
            await walker.item(PLANS, 'Read');
            await walker.window();
            expect(await walker.screen()).toContain('Troops board three fleets of battleships at Karamja.');
            await walker.closeScreen();
            await walker.climb('Climb-down', GLOUGHS_LADDER);
        },
        PLAY,
    );

    it(
        'is given the twigs for them, and spells TUZO on the pillars',
        async () => {
            await toKing();
            const given = said(await walker.talk(NARNODE));
            expect(given).toContain('You give the King the invasion plans.');
            expect(given).toContain('The King has given you some twigs lashed together.');
            expect([walker.count(PLANS), ...TWIGS.map(twig => walker.count(twig)), ...(await at())]).toEqual([
                0,
                1,
                1,
                1,
                1,
                Stage.gotTwigs,
                120,
            ]);
            await toGloughs();
            await walker.use('Tree', 'Climb-up', { near: { x: 2484, y: 3464 } });
            expect(walker.at).toEqual({ x: 2486, y: 3465, level: 2 });
            expect(said(await walker.use('Trapdoor', 'Open'))).toContain("The trapdoor won't open.");
            for (const [place, twig] of TWIGS.entries()) {
                const heard = said(await walker.useOn(twig, 'Pillar', 'object', { near: { x: 2485 + place, y: 3467 } }));
                expect(heard.includes('ancient pulley system')).toBe(place === 3);
            }
            expect(await at()).toEqual([Stage.openedTrapdoor, 130]);
        },
        PLAY,
    );

    it(
        "walks into Glough's trap, and kills his demon",
        async () => {
            journal.splice(0);
            await walker.use('Trapdoor', 'Open', { quiet: 1 });
            for (let wait = 0; wait < 40 && !(await walker.isTalking()); wait++) {
                await walker.step();
            }
            const trap = said(await walker.outcome([], 1));
            for (let wait = 0; wait < 10 && !scene.world.findNpcsByKey(DEMON).length; wait++) {
                await walker.step();
            }
            expect(trap).toContain('You really are becoming a headache!');
            expect(trap).toContain('Fool...meet my little friend!');
            const [footsteps] = ticksOf(journal, 'line', 'You can hear footsteps approaching.');
            const [speaks] = journal.filter(({ what, tick }) => what === 'opens' && tick > footsteps).map(({ tick }) => tick);
            // Eighteen ticks: the eleven seconds of the film iIf98JWB9JI (13 May 2007), 0:10 to 0:21
            expect(speaks - footsteps).toBe(18);
            expect(ticksOf(journal, 'sound', 1584)).toHaveLength(1);
            const [glough] = scene.world.findNpcsByKey(GLOUGH).filter(({ position }) => position.y > 6400);
            const [demon] = scene.world.findNpcsByKey(DEMON);
            expect([glough.exists, demon.exists]).toEqual([true, true]);
            await walker.fight('Black Demon');
            await walker.step(2);
            expect([glough.exists, demon.exists, ...(await at())]).toEqual([false, false, Stage.beatDemon, 140]);
        },
        PLAY,
    );

    it(
        'has the King hear of it, and finds the last rock under a root',
        async () => {
            await walker.go(2465, 9896, 1);
            // Seven ticks from his call to the guard's answer
            const told = said([...(await walker.talk(NARNODE)), ...(await walker.outcome([], 12))]);
            expect(told).toContain("It's Glough! He set a demon on me!");
            expect(told).toContain('Guard!');
            expect(told).toContain('We found Glough hiding under a horde of Daconia rocks!');
            expect(told).toContain('Help us search, we have little time!');
            expect(await at()).toEqual([Stage.searchesRoots, 150]);
            const nth = Number(walker.me.getQuest(QUEST_ID).metadata.root);
            expect(nth).toBeGreaterThan(0);
            // Every other first, each of which can be walked up to and searched, and has nothing
            const others = new Set(ROOTS_AT.filter(at => at !== ROOTS_AT[nth]));
            expect(others.size).toBe(14);
            for (const at of others) {
                const [x, y] = at.split(',').map(Number);
                await walker.go(x, y, 2);
                walker.chat.splice(0);
                await walker.use('Root', 'Search', { near: { x, y } });
                expect([at, walker.chat.join()]).toEqual([at, expect.stringMatching(/don't find anything|nothing/)]);
            }
            expect([walker.count(ROCK), ...(await at())]).toEqual([0, Stage.searchesRoots, 150]);
            const [x, y] = ROOTS_AT[nth].split(',').map(Number);
            await walker.go(x, y, 2);
            expect(said(await walker.use('Root', 'Search', { near: { x, y } }))).toContain("You've found a Daconia Rock!");
            expect(walker.count(ROCK)).toBe(1);
        },
        PLAY,
    );

    it(
        'brings it to the King, and is thanked',
        async () => {
            const before = experience();
            await walker.go(2465, 9896, 1);
            const thanked = said(await walker.talk(NARNODE));
            expect(thanked).toContain('You give the King the Daconia rock.');
            expect(thanked).toContain('You too, your highness!');
            await walker.step(2);
            expect([isDone(walker.me), walker.count(ROCK), await varp()]).toEqual([true, 0, 160]);
            expect(experience().map((now, nth) => now - before[nth])).toEqual([7900, 18_400, 2150]);
            const scroll = said(await walker.screen());
            expect(scroll).toContain('You have completed the Grand Tree Quest!');
            expect(scroll).toContain('18,400 Attack XP');
            expect(ticksOf(journal, 'jingle').length).toBeGreaterThan(0);
            await walker.closeScreen();
            expect(await page()).toContain('the Grand Tree is safe');
        },
        PLAY,
    );

    it(
        'pushes through the roots to the mine, and back',
        async () => {
            await walker.go(2467, 9903);
            await walker.use('Roots', 'Push');
            expect(walker.at.y).toBe(9905);
            await walker.use('Roots', 'Push');
            expect(walker.at.y).toBe(9903);
        },
        PLAY,
    );

    it(
        'flies to Al Kharid and back, and goes by the spirit tree',
        async () => {
            await walker.go(2464, 9896, 1);
            await walker.climb('Climb-up', { x: 2463, y: 9897 });
            await toKing();
            await climbsTree('Climb-up');
            await walker.go(2465, 3500, 1);
            const flies = async (pilot: string, button: number) => {
                await walker.talk(pilot, ['Can you take me on the glider?']);
                await walker.window();
                await walker.press(138, button);
                await walker.step(6);
                expect(await walker.screen()).toEqual([]);
            };
            await flies('Captain Errdo', 30);
            expect([Math.abs(walker.at.x - 3284), Math.abs(walker.at.y - 3211), walker.at.level].every(off => off <= 1)).toBe(true);
            await flies('Captain Dalbur', 27);
            expect(walker.at.level).toBe(3);
            await climbsTree('Climb-down');
            await walker.go(2461, 3444, 1);
            const talked = said(
                await walker.use('Spirit tree', 'Talk-to', { choices: ['Where can I go?', 'Battlefield of Khazard.'], quiet: 5 }),
            );
            expect(talked).toContain('You friend of gnome people, you friend of mine.');
            expect(walker.at).toEqual({ x: 2555, y: 3259, level: 0 });
        },
        PLAY,
    );
});
