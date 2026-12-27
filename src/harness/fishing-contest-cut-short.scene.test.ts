import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { type ContestState, QUEST_ID, Stage, isDone, stageOf, stateOf } from '@plugins/quests/fishing-contest/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { Fighter } from './util/cut-short';
import { atFeet, fillPack } from './util/full-pack';

/**
 * Fishing Contest cut short: gone at every stage, between fee and place, at the smell, with the line out and before the judging; out by the gate;
 * packs without room; and two who see the stranger in two places. plans/server/review/quest-fishing-contest.md.
 */
describe('Fishing Contest, cut short', () => {
    const PLAY = 900_000;
    const CONTINUE = 'Click here to continue';
    const WITH_BONZO = new Position(2640, 3437, 0);
    const WITH_VESTRI = new Position(2821, 3487, 0);
    const BY_PIPES = new Position(2638, 3444, 0);
    const INSIDE_GATE = new Position(2642, 3441, 0);
    const OUTSIDE_GATE = new Position(2643, 3441, 0);
    const PIPES_SPOT = { x: 2637, y: 3444 };
    const INVENTORY = 3;
    const FRESH: ContestState = { garlicInPipe: false, paid: false, caught: [], strangerGone: false };

    let scene: Scene;
    let time: Lockstep;
    let hero: Fighter;
    let friend: PlayerChannel;

    const them = (): Player => scene.world.findPlayer(scene.username)!;
    const held = (key: string) => hero.player.inventory.amount(gameId(key));
    const set = (progress: QuestKey, state: Partial<ContestState> = {}, who = hero.player) => {
        const quest = who.getQuest(QUEST_ID);
        Object.assign(quest, { progress, complete: progress === 'complete' });
        Object.assign(quest.metadata, { ...FRESH, ...state });
        who.sendQuestVarps(QUEST_ID);
    };
    const carries = (stacks: Record<string, number>) => {
        hero.player.inventory.clear();
        Object.entries(stacks).forEach(([key, amount]) => hero.player.giveItem({ itemId: gameId(key), amount }));
    };
    const until = async (done: () => boolean | Promise<boolean>, most = 40) => {
        for (let wait = 0; wait < most && !(await done()); wait++) {
            await time.advance(1);
        }
        expect(await done()).toBe(true);
    };
    const put = async (at: Position, who = hero.player) => {
        who.interfaceState.closeAllSlots();
        who.teleport(at.copy());
        await time.advance(2);
    };
    const leavesAndComesBack = async () => {
        await hero.isTakenOut();
        await hero.comesBack();
    };
    const box = async () => (await new Conversation(hero.channel, time).text()).join(' ');
    /** Reads on until a box has this in it, and leaves that box open. */
    const readsTo = async (last: string, choices: string[] = []) => {
        const talk = new Conversation(hero.channel, time);
        const left = [...choices];
        for (let step = 0; step < 60 && !(await box()).includes(last); step++) {
            const shown = await talk.text();
            const choice = left.find(each => shown.includes(each));
            if (choice) {
                left.splice(left.indexOf(choice), 1);
            }
            await talk.click(choice ?? CONTINUE).catch(() => time.advance(1));
        }
        expect(await box()).toContain(last);
        await time.advance(1);
        return talk;
    };
    const talksTo = async (name: string, last: string, choices: string[] = []) => {
        await hero.clicks('Talk-to', entity => entity.type === 'npc' && entity.name === name);
        return readsTo(last, choices);
    };
    const baits = () => hero.clicks('Bait', ({ name, at }) => name === 'Fishing spot' && at.x === PIPES_SPOT.x && at.y === PIPES_SPOT.y);
    const stranger = async (channel: PlayerChannel): Promise<string[]> =>
        (await channel.look(20)).entities
            .filter(({ type, name }) => type === 'npc' && name === 'Sinister Stranger')
            .map(({ at }) => (at.x === 2631 && at.y === 3435 ? 'by the willow' : 'by the pipes'));

    beforeAll(async () => {
        scene = await Scene.create({ seed: 12, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const at = { x: WITH_BONZO.x, y: WITH_BONZO.y, level: 0 };
        const skills = { fishing: 40 };
        scene.placePlayer({ at, skills });
        scene.placeSecondPlayer({ at, skills });
        const begun = await scene.begin();
        ({ time, player: friend } = begun);
        hero = new Fighter(scene, time, begun.second!);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is kept at every stage, with the garlic, the fee, the catch and the stranger',
        async () => {
            const kept: ContestState = {
                garlicInPipe: true,
                paid: true,
                caught: ['rs:raw_giant_carp', 'rs:raw_sardine'],
                strangerGone: true,
            };
            for (const at of Object.values(Stage)) {
                set(at, kept);
                await leavesAndComesBack();
                expect([stageOf(hero.player), stateOf(hero.player)]).toEqual([at, kept]);
                expect((await hero.channel.varp(12)).value).toBe(21);
            }
        },
        PLAY,
    );

    it(
        'shows the stranger to each where he is for them, once',
        async () => {
            set(Stage.fishesByPipes, { strangerGone: true });
            set(Stage.fishesByWillow, {}, them());
            await put(WITH_BONZO);
            await put(WITH_BONZO, them());
            expect([await stranger(hero.channel), await stranger(friend)]).toEqual([['by the willow'], ['by the pipes']]);
        },
        PLAY,
    );

    it(
        'has the place it has paid for when gone in between, and the better one when gone at the smell',
        async () => {
            set(Stage.hasPass, { garlicInPipe: true });
            carries({ 'rs:coins': 5, 'rs:fishing_rod': 1, 'rs:red_vine_worm': 1 });
            await talksTo('Bonzo', "It's time to roll!", ["I'll enter the competition please."]);
            await leavesAndComesBack();
            expect([stageOf(hero.player), stateOf(hero.player).paid, held('rs:coins')]).toEqual([Stage.hasPass, true, 0]);
            await talksTo('Bonzo', 'WHAT is that GHASTLY smell???');
            await leavesAndComesBack();
            expect([stageOf(hero.player), stateOf(hero.player).strangerGone]).toEqual([Stage.fishesByWillow, false]);
            // At his spot he smells it after all
            await put(BY_PIPES);
            await baits();
            await readsTo('Your fishing competition spot is now beside the pipes.');
            expect(stageOf(hero.player)).toBe(Stage.fishesByPipes);
        },
        PLAY,
    );

    it(
        'has worm and no fish, or fish and no worm, when gone with the line out',
        async () => {
            set(Stage.fishesByPipes, { garlicInPipe: true, paid: true, strangerGone: true });
            carries({ 'rs:fishing_rod': 1, 'rs:red_vine_worm': 1 });
            await put(BY_PIPES);
            await baits();
            await time.advance(2);
            await leavesAndComesBack();
            const caught = held('rs:raw_giant_carp');
            expect([held('rs:red_vine_worm') + caught, stateOf(hero.player).caught.length]).toEqual([1, caught]);
        },
        PLAY,
    );

    it(
        'is judged when back, gone after the third catch and before the table; and wins with the trophy at the feet of whoever has no room',
        async () => {
            set(Stage.fishesByPipes, {
                garlicInPipe: true,
                paid: true,
                caught: ['rs:raw_giant_carp', 'rs:raw_giant_carp'],
                strangerGone: true,
            });
            fillPack(hero.player);
            hero.player.inventory.set(0, { itemId: gameId('rs:fishing_rod'), amount: 1 });
            hero.player.inventory.set(1, { itemId: gameId('rs:red_vine_worm'), amount: 1 });
            await put(BY_PIPES);
            await baits();
            await readsTo("Okay folks, time's up!");
            await leavesAndComesBack();
            expect([stageOf(hero.player), stateOf(hero.player).caught.length, held('rs:raw_giant_carp')]).toEqual([
                Stage.fishesByPipes,
                3,
                1,
            ]);
            await baits();
            await readsTo('We have a new winner!');
            // The carp leaves its slot to the trophy
            expect([stageOf(hero.player), held('rs:raw_giant_carp'), held('rs:fishing_trophy')]).toEqual([Stage.hasWon, 0, 1]);
            fillPack(hero.player);
            await put(WITH_BONZO);
            await (await talksTo('Bonzo', "Don't worry, I have a spare!")).click(CONTINUE);
            await until(() => atFeet(hero.player, 'rs:fishing_trophy') === 1, 5);
        },
        PLAY,
    );

    it(
        'gives Bonzo what was caught here, and keeps the fish they came with',
        async () => {
            set(Stage.fishesByWillow, { paid: true, caught: ['rs:raw_shrimp', 'rs:raw_sardine'] });
            carries({});
            for (const key of ['rs:raw_shrimp', 'rs:raw_shrimp', 'rs:raw_shrimp', 'rs:raw_sardine', 'rs:raw_sardine']) {
                hero.player.giveItem({ itemId: gameId(key), amount: 1 });
            }
            await put(WITH_BONZO);
            await (await talksTo('Bonzo', 'You hand over your catch.')).click(CONTINUE);
            await readsTo('And the winner is...');
            expect([held('rs:raw_shrimp'), held('rs:raw_sardine'), stageOf(hero.player)]).toEqual([2, 1, Stage.hasPass]);
        },
        PLAY,
    );

    it(
        'is out of it by the gate, and pays nothing to come back',
        async () => {
            set(Stage.fishesByPipes, { garlicInPipe: true, paid: true, caught: ['rs:raw_giant_carp'], strangerGone: true });
            carries({});
            await put(INSIDE_GATE);
            const opens = () => hero.clicks('Open', ({ name, at }) => name === 'Gate' && at.x === 2642 && at.y === 3441);
            await opens();
            await (await readsTo('Good luck!', ["Actually I'll go back and catch some more."])).click(CONTINUE);
            await time.advance(4);
            expect([hero.player.position.x, stageOf(hero.player)]).toEqual([2642, Stage.fishesByPipes]);
            await opens();
            await (await readsTo("Ok, I'll see you again.", ["Yes I'll compete again another day."])).click(CONTINUE);
            await until(() => hero.player.position.x === 2643, 6);
            expect([stageOf(hero.player), stateOf(hero.player)]).toEqual([Stage.hasPass, { ...FRESH, garlicInPipe: true, paid: true }]);
        },
        PLAY,
    );

    it(
        'asks a level of 10 of whoever would be a friend, and gives a lost pass again',
        async () => {
            set(Stage.notStarted);
            carries({});
            await put(WITH_VESTRI);
            const { fishing } = hero.player.skills;
            const exp = fishing.exp;
            fishing.exp = 0;
            const toFriends = [
                'I was wondering what was down those stairs?',
                'Why not?',
                "If you were my friend I wouldn't mind it.",
                "Well, let's be friends!",
            ];
            await talksTo('Vestri', 'You do not meet all of the requirements', toFriends);
            fishing.exp = exp;
            await put(WITH_VESTRI);
            fillPack(hero.player);
            await talksTo('Vestri', 'You got the Fishing Contest Pass!', [...toFriends, 'And how am I meant to do that?']);
            expect([stageOf(hero.player), atFeet(hero.player, 'rs:fishing_pass')]).toEqual([Stage.hasPass, 1]);
            carries({});
            await put(WITH_VESTRI);
            await talksTo('Vestri', 'Try not to lose that one.', ['I need another competition pass.']);
            expect(held('rs:fishing_pass')).toBe(1);
        },
        PLAY,
    );

    it(
        'lets a winner who has lost trophy and pass both have them again, and be done',
        async () => {
            set(Stage.hasWon, { strangerGone: true });
            carries({});
            await put(WITH_VESTRI);
            await talksTo('Vestri', 'Try not to lose that one.', ['I need another competition pass.']);
            expect([held('rs:fishing_pass'), stageOf(hero.player)]).toEqual([1, Stage.hasWon]);

            // With the pass in the bank he has none to give
            hero.player.inventory.clear();
            hero.player.bank.add({ itemId: gameId('rs:fishing_pass'), amount: 1 });
            await put(WITH_VESTRI);
            await talksTo('Vestri', "You'd better go get it then hadn't you?");
            hero.player.bank.clear();
            carries({ 'rs:fishing_pass': 1 });

            await put(OUTSIDE_GATE);
            await hero.clicks('Open', ({ name, at }) => name === 'Gate' && at.x === 2642 && at.y === 3441);
            await (await readsTo('Talk to Bonzo')).click(CONTINUE);
            await until(() => hero.player.position.x <= INSIDE_GATE.x, 8);
            await put(WITH_BONZO);
            await (await talksTo('Bonzo', "Don't worry, I have a spare!")).click(CONTINUE);
            await until(() => held('rs:fishing_trophy') === 1, 5);

            await put(WITH_VESTRI);
            await (await talksTo('Vestri', "It's even more shiny and gold than I thought possible...")).click(CONTINUE);
            await until(() => isDone(hero.player), 5);
        },
        PLAY,
    );

    it.each([
        ['Vestri', new Position(2820, 9882, 0), new Position(2820, 3486, 0)],
        ['Austri', new Position(2876, 9878, 0), new Position(2877, 3482, 0)],
    ])(
        "lets out by %s's stairs whoever has not begun it and logs in under the mountain, and halts them on the way down",
        async (dwarf, below, above) => {
            set(Stage.notStarted);
            await put(below);
            await leavesAndComesBack();
            expect(hero.player.position.equals(below)).toBe(true);
            await hero.clicks('Climb-up', ({ type, name }) => type === 'object' && name === 'Stairs');
            await until(() => hero.player.position.equals(above), 12);
            await hero.clicks('Climb-down', ({ type, name }) => type === 'object' && name === 'Stairs');
            await until(async () => (await box()).includes('Hoi there! Halt!'), 12);
            expect(await box()).toContain(dwarf);
            expect(hero.player.position.y).toBeLessThan(6400);
        },
        PLAY,
    );

    it(
        'is done once, by the last box alone, and the trophy goes with it',
        async () => {
            set(Stage.hasWon, { strangerGone: true });
            carries({ 'rs:fishing_trophy': 1 });
            await put(WITH_VESTRI);
            const last = "It's even more shiny and gold than I thought possible...";
            await talksTo('Vestri', last);
            await leavesAndComesBack();
            expect([stageOf(hero.player), held('rs:fishing_trophy')]).toEqual([Stage.hasWon, 1]);
            await (await talksTo('Vestri', last)).click(CONTINUE);
            await until(() => isDone(hero.player), 5);
            expect(held('rs:fishing_trophy')).toBe(0);
        },
        PLAY,
    );
});
