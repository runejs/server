import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import { getVarbitMorphIndex } from '@engine/util/varbits';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { isInCamp } from '@plugins/quests/the-tourist-trap/guards';
import { QUEST_ID, Stage, type TouristTrapState, anasPlace, isDone, stageOf, stateOf } from '@plugins/quests/the-tourist-trap/stages';
import type { EntityView, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Fighter } from './util/cut-short';
import { fillPack, lyingAbout } from './util/full-pack';
import { keepJournal, ticksOf } from './util/journal';
import { standBeside } from './util/stand-beside';

/**
 * The Tourist Trap cut short: whoever comes without having been asked, strikes the captain first or insults him, loses Ana, the plans or the key, ends in
 * the prison, or leaves between two skills; and two in the camp at once. Section 5 of plans/server/review/quest-the-tourist-trap.md, row by row.
 */
describe('The Tourist Trap, cut short', () => {
    const PLAY = 900_000;
    const START = new Position(3303, 3110, 0);
    const BY_CART_EAST = new Position(3319, 9431, 0);
    const INSIDE_GATE = new Position(3275, 3028, 0);
    const OUTSIDE_GATE = new Position(3272, 3028, 0);
    const GATE = { x: 3273, y: 3028 };
    const CELL = [3285, 3034];
    const PRISON = [3288, 9437];
    const LONESOME = 168;
    const INVENTORY = 3;
    const MY_ANA = 'rs:unnamed_4984';

    let scene: Scene;
    let time: Lockstep;
    let hero: Fighter;
    let friend: PlayerChannel;

    const them = (): Player => scene.world.findPlayer(scene.username)!;
    const held = (key: string, who = hero.player) => who.inventory.amount(gameId(key));
    const varbit = (id: number, who = hero.player): number => Number(getVarbitMorphIndex(id, who.metadata.configs));
    const at = (who = hero.player) => [who.position.x, who.position.y];
    const set = (progress: QuestKey, state: Partial<TouristTrapState> = {}, who = hero.player) => {
        const quest = who.getQuest(QUEST_ID);
        Object.assign(quest, { progress, complete: progress === 'complete', metadata: { ...state } });
        who.sendQuestVarps(QUEST_ID);
    };
    const carries = (keys: string[], who = hero.player) => {
        who.inventory.clear();
        keys.forEach(key => who.giveItem({ itemId: gameId(key), amount: 1 }));
        who.sendQuestVarps(QUEST_ID);
    };
    const wears = (...keys: [slot: 'torso' | 'legs' | 'feet' | 'main_hand', key: string][]) => {
        hero.player.equipment.clear();
        keys.forEach(([slot, key]) => hero.player.equipment.set(SLOTS[slot], { itemId: gameId(key), amount: 1 }));
        hero.player.equipmentChanged();
    };
    const SLOTS = { main_hand: 3, torso: 4, legs: 7, feet: 10 };
    const asSlave = () => wears(['torso', 'rs:slave_shirt'], ['legs', 'rs:slave_robe'], ['feet', 'rs:slave_boots']);
    const put = async (to: Position, who = hero.player) => {
        who.interfaceState.closeAllSlots();
        who.teleport(to.copy());
        await time.advance(2);
    };
    const until = async (done: () => boolean, most = 60) => {
        for (let wait = 0; wait < most && !done(); wait++) {
            await time.advance(1);
        }
        expect(done()).toBe(true);
    };
    const isAt = ([x, y]: number[], who = hero.player) => who.position.x === x && who.position.y === y;
    const meets = async (key: string, who = hero) => {
        who.player.interfaceState.closeAllSlots();
        const [npc] = scene.world.findNpcsByKey(key);
        await standBeside(scene, time, npc, who.player);
        return ({ type, index }: EntityView): boolean => type === 'npc' && index === npc.worldIndex;
    };
    const talksTo = async (key: string) => hero.clicks('Talk-to', await meets(key));
    const thingAt =
        ({ x, y }: { x: number; y: number }) =>
        (entity: EntityView) =>
            entity.type === 'object' && entity.at.x === x && entity.at.y === y && !!entity.name;
    const picks = async (key: string, option: string) => {
        await hero.channel.openTab(INVENTORY);
        await time.advance(1);
        const item = (await hero.channel.look(0)).inventory.find(({ id }) => id === gameId(key))!;
        await hero.channel.click(item.ref, option);
    };
    const hearsOut = async (choices: string[] = []) => {
        let spoke = false;
        await hero.talksUntil(() => {
            const isOpen = hero.player.interfaceState.widgetOpen('chatbox');
            spoke ||= isOpen;
            return spoke && !isOpen;
        }, choices);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 441, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const skills = { hitpoints: 99, defence: 99, agility: 99, thieving: 99 };
        const from = { x: START.x, y: START.y, level: 0 };
        scene.placePlayer({ at: from, skills });
        scene.placeSecondPlayer({ at: from, skills });
        const begun = await scene.begin();
        ({ time, player: friend } = begun);
        hero = new Fighter(scene, time, begun.second!);
        expect(friend).toBeTruthy();
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'has nothing for whoever comes with the key and no quest (1)',
        async () => {
            set(Stage.notStarted);
            carries(['rs:metal_key']);
            await put(OUTSIDE_GATE);
            await hero.clicks('Open', thingAt(GATE));
            await until(() => isInCamp(hero.player.position), 10);
            await talksTo('rs:unnamed_4985');
            await time.advance(4);
            expect(hero.player.interfaceState.widgetOpen('chatbox')).toBe(false);
            // Nor is it a place for whoever is no slave: a guard has seen it
            await until(() => isAt(CELL), 40);
            await time.advance(2);
            expect(stageOf(hero.player)).toBe(Stage.notStarted);
        },
        PLAY,
    );

    it(
        'asks whoever strikes the captain first, and leaves them in the desert with nothing to drink',
        async () => {
            set(Stage.started);
            carries(['rs:waterskin_4', 'rs:waterskin_2']);
            await hero.clicks('Attack', await meets('rs:mercenary_captain'));
            await hearsOut([`Er, no thanks, I've had second thoughts about it.`]);
            const [captain] = scene.world.findNpcsByKey('rs:mercenary_captain');
            expect(captain.metadata.combat?.target ?? null).toBeNull();
            await hero.clicks('Attack', await meets('rs:mercenary_captain'));
            await hearsOut(['Yes, I can take him on!']);
            await until(() => hero.player.position.x < 3245, 40);
            expect([held('rs:waterskin_4'), held('rs:waterskin_2'), held('rs:waterskin_0')]).toEqual([0, 0, 1]);
            expect(stageOf(hero.player)).toBe(Stage.started);
        },
        PLAY,
    );

    it(
        'has the men lose patience over four insults',
        async () => {
            set(Stage.started);
            carries([]);
            for (let insult = 1; insult <= 3; insult++) {
                await talksTo('rs:mercenary_captain');
                await hero.talksUntil(() => stateOf(hero.player).timesPunished === insult, ['Hey ugly!']);
                await hearsOut();
                await time.advance(3);
                expect(hero.player.position.x).toBeGreaterThan(3255);
            }
            await talksTo('rs:mercenary_captain');
            await hero.talksUntil(() => stateOf(hero.player).timesPunished === 4, ['Hey ugly!']);
            await until(() => hero.player.position.x < 3245, 50);
        },
        PLAY,
    );

    it(
        'has Ana back at her rock when she is dropped, and the player in a cell (3)',
        async () => {
            set(Stage.caughtAna);
            asSlave();
            carries(['rs:ana_in_a_barrel']);
            expect([anasPlace(hero.player), varbit(2805)]).toEqual(['carried', 1]);
            await put(BY_CART_EAST);
            await picks('rs:ana_in_a_barrel', 'Drop');
            await hearsOut();
            await until(() => isAt(PRISON), 40);
            expect([anasPlace(hero.player), varbit(2805), held('rs:ana_in_a_barrel'), stageOf(hero.player)]).toEqual([
                'rock',
                0,
                0,
                Stage.caughtAna,
            ]);
        },
        PLAY,
    );

    it(
        'is let out of the prison for fifteen rocks, and not for fourteen (4)',
        async () => {
            const PRISON_GATE = { x: 3292, y: 9435 };
            await put(new Position(3291, 9435, 0));
            carries(Array(14).fill('rs:rock:1855'));
            await hero.clicks('Open', thingAt(PRISON_GATE));
            await hearsOut();
            expect([held('rs:rock:1855'), hero.player.position.x < 3293]).toEqual([14, true]);
            carries(Array(15).fill('rs:rock:1855'));
            await hero.clicks('Open', thingAt(PRISON_GATE));
            await hero.talksUntil(() => hero.player.position.x >= 3293);
            expect(held('rs:rock:1855')).toBe(0);
        },
        PLAY,
    );

    it(
        'does not teleport with her, nor get her out by the gate',
        async () => {
            set(Stage.anaFromWinch);
            asSlave();
            carries(['rs:ana_in_a_barrel', 'rs:varrock_teleport', 'rs:metal_key']);
            await put(INSIDE_GATE);
            await picks('rs:varrock_teleport', 'Break');
            await hearsOut();
            expect([at()[0] < 3300, held('rs:varrock_teleport')]).toEqual([true, 1]);
            await hero.clicks('Open', thingAt(GATE));
            await hearsOut();
            await until(() => isAt(CELL), 40);
            expect([anasPlace(hero.player), held('rs:ana_in_a_barrel')]).toEqual(['rock', 0]);
        },
        PLAY,
    );

    it(
        'opens the good mine with Ana’s key, and lets out whoever is in without it',
        async () => {
            const GOOD_GATE = { x: 3322, y: 9448 };
            set('complete');
            asSlave();
            carries([]);
            await put(new Position(3322, 9447, 0));
            await hero.clicks('Open', thingAt(GOOD_GATE));
            await time.advance(4);
            expect(hero.player.position.y).toBeLessThan(9449);
            carries(['rs:wrought_iron_key']);
            await hero.clicks('Open', thingAt(GOOD_GATE));
            await until(() => hero.player.position.y >= 9449, 10);
            carries([]);
            await time.advance(3);
            await hero.clicks('Open', thingAt(GOOD_GATE));
            await until(() => hero.player.position.y < 9449, 10);
        },
        PLAY,
    );

    it(
        'trips over the rock and is over it all the same, hurt; and is in the cart by the fourth try at the latest',
        async () => {
            const { skills } = hero.player;
            const journal = keepJournal(hero.player);
            const played = jest.spyOn(hero.player, 'playSound');
            const heard = (sound: string) => played.mock.calls.filter(([key]) => key === `rs:sound/${sound}`).map(([, ...how]) => how);
            /** How many ticks into a movement they are hurt, each time they made it. */
            const hurtInto = (movement: number) =>
                ticksOf(journal, 'gesture', movement).map(began => ticksOf(journal, 'hurt').find(tick => tick > began)! - began);
            const told = jest.spyOn(hero.player, 'sendMessage');
            const trips = () => told.mock.calls.filter(([line]) => String(line).startsWith('You scrape your hands')).length;
            skills.setLevel('agility', 1);
            set(Stage.inCamp);
            carries([]);
            hero.heal();
            const whole = skills.hitpoints.level;
            for (let climb = 0; climb < 12 && !trips(); climb++) {
                // Each try from before it: on its other side one stands two tiles off, and it cannot be reached
                await put(new Position(3282, 3037, 0));
                await hero.clicks('Climb', thingAt({ x: 3281, y: 3037 }));
                await until(() => hero.player.position.x === 3279 && !hero.player.lock.locked, 30);
            }
            expect([trips(), skills.hitpoints.level < whole]).toEqual([1, true]);
            // The thud is eleven cycles into the sound: as the knees come down, at 270 of 337
            expect([hurtInto(5042), heard('tt_fall_back')]).toEqual([[9], [[1, 259]]]);

            const CART = { x: 3303, y: 9417 };
            const falls = () => told.mock.calls.filter(([line]) => String(line).startsWith('You fail to fit yourself')).length;
            set(Stage.gavePineapple);
            asSlave();
            const [HEAD, EDGE] = [5046, 5047];
            const hasFallen = () => [HEAD, EDGE].every(movement => ticksOf(journal, 'gesture', movement).length > 0);
            let rides = 0;
            for (; rides < 3 || (rides < 20 && !hasFallen()); rides++) {
                told.mockClear();
                await put(new Position(3302, 9417, 0));
                for (let tries = 0; tries < 4 && hero.player.position.x < 3310; tries++) {
                    await hero.clicks('Search', thingAt(CART));
                    await hearsOut(['Yes, of course.']);
                    await until(() => !hero.player.lock.locked, 30);
                    await time.advance(2);
                }
                expect([hero.player.position.x, falls() <= 3]).toEqual([3319, true]);
                hero.player.interfaceState.closeAllSlots();
                hero.heal();
            }
            // On the feet at cycle 48, on the back at 149
            expect([new Set(hurtInto(HEAD)), new Set(hurtInto(EDGE))]).toEqual([new Set([2]), new Set([5])]);
            const fallsOnFeet = ticksOf(journal, 'gesture', HEAD).length;
            const fallsOnBack = ticksOf(journal, 'gesture', EDGE).length;
            expect(heard('tt_fall_back').filter(([, delay]) => delay === 37)).toHaveLength(fallsOnFeet);
            expect(heard('tt_fall_back').filter(([, delay]) => delay === 138)).toHaveLength(fallsOnBack);
            expect(heard('tt_cart_loop')).toEqual(Array.from({ length: rides }, () => [4]));
            skills.setLevel('agility', 99);
            told.mockRestore();
            played.mockRestore();
        },
        PLAY,
    );

    it(
        'is down outside who leaves the world on the slope, where no click leads off',
        async () => {
            const onSlope = [3271, 3039];
            set(Stage.inCamp);
            carries([]);
            await put(new Position(3274, 3039, 0));
            await hero.clicks('Climb-down', thingAt({ x: 3273, y: 3039 }));
            await until(() => isAt(onSlope));
            await hero.isTakenOut();
            await hero.comesBack();
            expect(at()).toEqual([3269, 3039]);
            await hero.channel.walkTo(3268, 3038);
            await until(() => isAt([3268, 3038]), 10);
        },
        PLAY,
    );

    it(
        'is out of the desert’s heat inside the camp, and hears its own song there',
        async () => {
            set(Stage.inCamp);
            asSlave();
            carries(['rs:waterskin_4']);
            await put(OUTSIDE_GATE);
            const songs = jest.spyOn(hero.player.outgoingPackets, 'playSong');
            await put(INSIDE_GATE);
            await time.advance(2);
            expect(songs.mock.calls.map(([song]) => song)).toEqual([LONESOME]);
            songs.mockRestore();
            await time.advance(200);
            expect([held('rs:waterskin_4'), isInCamp(hero.player.position)]).toEqual([1, true]);
        },
        PLAY,
    );

    it(
        'loses her to the wrong word with the driver, and is told so when it is tried again (6)',
        async () => {
            set(Stage.anaOnWagon, { ana: 'wagon' });
            carries([]);
            asSlave();
            await talksTo('rs:mine_cart_driver');
            await hero.talksUntil(
                () => anasPlace(hero.player) === 'rock',
                [
                    'Nice cart.',
                    `One wagon wheel says to the other, 'I'll see you around'.`,
                    `'One good turn deserves another'`,
                    'Fired... no, shot perhaps!',
                    'In for a penny in for a pound.',
                    `Well, you see, it's like this...`,
                    'Prison riot in ten minutes, get your cart out of here!',
                    'Good luck!',
                ],
            );
            await until(() => isAt(CELL), 40);
            expect(varbit(2809)).toBe(0);
        },
        PLAY,
    );

    it(
        'finds her where she was sent, though they left in between, and not with a full pack (7, 9)',
        async () => {
            const BARREL = { x: 3303, y: 9415 };
            set(Stage.anaInCart, { ana: 'mineCart' });
            asSlave();
            await put(new Position(3302, 9415, 0));
            await hero.isTakenOut();
            await hero.comesBack();
            expect(anasPlace(hero.player)).toBe('mineCart');
            fillPack(hero.player);
            await hero.clicks('Search', thingAt(BARREL));
            await hearsOut();
            expect([anasPlace(hero.player), held('rs:ana_in_a_barrel')]).toEqual(['mineCart', 0]);
            carries([]);
            await hero.clicks('Search', thingAt(BARREL));
            await hero.talksUntil(() => held('rs:ana_in_a_barrel') === 1);
            expect(stageOf(hero.player)).toBe(Stage.anaAcross);
        },
        PLAY,
    );

    it(
        'leaves her at her rock when they die with her, and nothing of her on the ground',
        async () => {
            set(Stage.escaped, { isOut: true });
            carries(['rs:ana_in_a_barrel']);
            const died = new Position(3262, 3040, 0);
            await put(died);
            await hero.dies();
            await time.advance(3);
            expect([anasPlace(hero.player), stateOf(hero.player).isOut, varbit(2805)]).toEqual(['rock', false, 0]);
            await put(died);
            expect(lyingAbout(hero.player, 'rs:ana_in_a_barrel')).toBe(0);
        },
        PLAY,
    );

    it(
        'has the key and the plans again from who gave them (2)',
        async () => {
            set(Stage.hasBedabinKey);
            carries([]);
            await talksTo('rs:al_shabim');
            await hero.talksUntil(() => held('rs:bedabin_key') === 1, [`I've lost the key!`]);
            set(Stage.madeTip);
            carries([]);
            await talksTo('rs:al_shabim');
            await hero.talksUntil(() => held('rs:bedabin_key') === 1, [`I've lost the key and the plans!`]);
            set(Stage.learnedDarts);
            carries([]);
            await talksTo('rs:al_shabim');
            await hero.talksUntil(() => held('rs:tenti_pineapple') === 1, ['I am looking for a pineapple.']);
        },
        PLAY,
    );

    it(
        'offers the skill that is left to whoever went after the first (10)',
        async () => {
            set(Stage.firstSkill);
            carries([]);
            const before = hero.player.skills.get('agility').exp;
            await put(START);
            await talksTo('rs:unnamed_4987');
            await hero.talksUntil(() => isDone(hero.player), ['Agility.']);
            expect(hero.player.skills.get('agility').exp).toBe(before + 4650);
        },
        PLAY,
    );

    it(
        'shows each player their own Ana, wagon and slave (8)',
        async () => {
            set(Stage.anaOnWagon, { ana: 'wagon' });
            set(Stage.rodeCart, {}, them());
            expect([varbit(2805), varbit(2809)]).toEqual([1, 1]);
            expect([varbit(2805, them()), varbit(2809, them())]).toEqual([0, 0]);
            await put(new Position(3303, 9465, 0));
            await put(new Position(3304, 9465, 0), them());
            await time.advance(2);
            const sees = async (channel: PlayerChannel) => (await channel.look(10)).entities.some(({ name }) => name === 'Ana');
            expect([await sees(hero.channel), await sees(friend)]).toEqual([false, true]);
            expect(scene.world.findNpcsByKey(MY_ANA)).toHaveLength(1);
        },
        PLAY,
    );
});
