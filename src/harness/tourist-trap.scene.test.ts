import { gameId } from '@engine/config/item-keys';
import { getVarbitMorphIndex } from '@engine/util/varbits';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { locShownAs } from '@plugins/quests/personal-locs';
import { ANA_SPAWN } from '@plugins/quests/the-tourist-trap/ana';
import { isInCamp } from '@plugins/quests/the-tourist-trap/guards';
import { Stage, isDone, stageOf, stateOf } from '@plugins/quests/the-tourist-trap/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal } from './talk';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

const CLIMBS = 5039;
const CLIMBS_BADLY = 5043;
/** Of 47 cycles and of 50, in two ticks of 30 each. */
const LIFTS_BARREL = { id: 5050, delay: 13 };
const JUMPS_IN = { id: 5049, delay: 10 };
const SETS_DOWN = 5052;

/**
 * The Tourist Trap on foot and by the client: Irena, the captain and a bet on him, caught armed and out by the window, the slave's clothes, a pineapple
 * for a guard and what it costs, Ana in a barrel, up the shaft and out on the wagon. What must be so: plans/server/review/quest-the-tourist-trap.md.
 */
describe('The Tourist Trap', () => {
    const PLAY = 2_400_000;
    const GATE = { x: 3273, y: 3028 };
    const BY_GATE = [3272, 3028] as const;
    const IN_CELL = { x: 3285, y: 3034 };
    const BY_SLAVE = [3303, 3027] as const;
    const MINE_DOOR = { x: 3301, y: 3036 };
    const WAY_UP = { x: 3278, y: 9426 };
    const CAVE = { x: 3281, y: 9414 };
    const SHABIM = [3171, 3027] as const;
    const TENT = { x: 3169, y: 3046 };
    const CART_WEST = { x: 3303, y: 9417 };
    const CART_EAST = { x: 3318, y: 9430 };
    const BUCKET = { x: 3292, y: 9423 };
    const WINCH = { x: 3279, y: 3017 };
    const WAGON = { x: 3287, y: 3023 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];
    let played: jest.SpyInstance<void, Parameters<Player['playSound']>>;

    const stage = (): number => stageOf(walker.me);
    const said = (lines: string[]): string => lines.join(' / ');
    /**
     * Watches the rails tick by tick as something is done: there is one cart at all times, the map's or another, never none and never two; each other stands where
     * it starts before it rolls, and gets to where it is going. The map's alone is there while the
     * barrel is in the hands, and another from the tick it is out of them. Gives their kinds.
     */
    const watchesCart = async (at: { x: number; y: number }, does: () => Promise<void>, turnsAt: typeof at): Promise<string[]> => {
        const { object: cart } = scene.world.findObjectAtLocation(walker.me, 2684, new Position(at.x, at.y, 0));
        const seen: { isSetDown: boolean; isThere: boolean; others: { key: string; x: number; y: number }[] }[] = [];
        const step = walker.step.bind(walker);
        const steps = jest.spyOn(walker, 'step').mockImplementation(async (ticks = 1) => {
            for (let n = 0; n < ticks; n++) {
                await step();
                const others = scene.world.npcList
                    .filter(
                        npc => npc?.exists && npc.instanceId === walker.me.personalInstance.instanceId && npc.key.startsWith('rs:minecart'),
                    )
                    .map(npc => ({ key: npc!.key, x: npc!.position.x, y: npc!.position.y }));
                seen.push({
                    isSetDown: ticksOf(journal, 'gesture', SETS_DOWN).length > 0,
                    isThere: locShownAs(walker.me, cart!) !== null,
                    others,
                });
            }
        });
        journal.splice(0);
        await does();
        steps.mockRestore();
        expect(seen.filter(({ isThere, others }) => Number(isThere) + others.length !== 1)).toEqual([]);
        const kinds = [...new Set(seen.flatMap(({ others }) => others.map(({ key }) => key)))];
        kinds.forEach((key, nth) => {
            const way = seen.flatMap(({ others }) => others.filter(each => each.key === key)).map(({ x, y }) => ({ x, y }));
            const [from, to] = nth === 0 ? [at, turnsAt] : [turnsAt, at];
            expect([way[0], way[1], way.at(-1)]).toEqual([from, from, to]);
        });
        expect(seen.findIndex(({ others }) => others.length > 0)).toBe(seen.findIndex(({ isSetDown }) => isSetDown));
        return kinds;
    };
    const lines = (): string[] => journal.filter(({ what }) => what === 'line').map(({ detail }) => String(detail));
    const linesOf = async (act: () => Promise<unknown>): Promise<string[]> => {
        journal.splice(0);
        await act();
        return lines();
    };
    const page = async (): Promise<string> => {
        const { text, clipped } = await readJournal(player, time, 'The Tourist Trap');
        expect(clipped).toEqual([]);
        await walker.closeScreen();
        return text;
    };
    const gives = (key: string, amount = 1): void => {
        walker.me.giveItem({ itemId: gameId(key), amount });
    };
    const until = async (done: () => boolean, most = 60): Promise<void> => {
        for (let wait = 0; wait < most && !done(); wait++) {
            await walker.step();
        }
        expect(done()).toBe(true);
    };
    const at = (): number[] => [walker.at.x, walker.at.y, walker.at.level];
    const varbit = (id: number): number => Number(getVarbitMorphIndex(id, walker.me.metadata.configs));
    /** The gate, from either side. */
    const throughGate = async (): Promise<string[]> => linesOf(() => walker.use('Gate', 'Open', { near: GATE, quiet: 8 }));
    /** How each sound of the quest's own was played to them since the beginning. */
    const heard = (sound: string): unknown[][] => played.mock.calls.filter(([key]) => key === `rs:sound/${sound}`).map(([, ...how]) => how);
    const intoMine = async (): Promise<void> => {
        const before = heard('tt_down_stairs').length;
        await walker.go(MINE_DOOR.x, MINE_DOOR.y - 1, 1);
        await walker.use('Mine door entrance', 'Open', { near: MINE_DOOR });
        expect(at()).toEqual([3278, 9427, 0]);
        expect(heard('tt_down_stairs')).toHaveLength(before + 1);
    };
    const outOfMine = async (): Promise<void> => {
        const before = heard('tt_up_stairs').length;
        await walker.go(WAY_UP.x, WAY_UP.y + 1, 1);
        await walker.use('Mine door entrance', 'Open', { near: WAY_UP });
        expect(at()).toEqual([3301, 3036, 0]);
        expect(heard('tt_up_stairs')).toHaveLength(before + 1);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 440, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 3303, y: 3109 },
            skills: { hitpoints: 99, attack: 99, strength: 99, defence: 99, thieving: 99, agility: 99, smithing: 99, fletching: 99 },
            settings: { runEnabled: true },
            equipment: {
                main_hand: gameId('rs:rune_scimitar'),
                torso: gameId('rs:desert_shirt'),
                legs: gameId('rs:desert_robe'),
                feet: gameId('rs:desert_boots'),
            },
            inventory: ['rs:waterskin_4', 'rs:waterskin_4', 'rs:hammer', 'rs:bronze_bar', 'rs:bronze_bar', 'rs:bronze_bar'].map(gameId),
        } as Parameters<Scene['placePlayer']>[0]);
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
        played = jest.spyOn(walker.me, 'playSound');
        gives('rs:coins', 1000);
        gives('rs:feather', 100);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'begins with Irena, who weeps, and sends one after five sets of footprints and a scarf',
        async () => {
            expect(await page()).toContain('I can start this quest by speaking to Irena');
            const heard = said(
                await walker.talk('Irena', [
                    `What's the matter?`,
                    'When did she go into the desert?',
                    `I'll look for your daughter.`,
                    `Okay Irena, calm down. I'll get your daughter back for you.`,
                ]),
            );
            expect(heard).toContain('She was wearing a red silk scarf when she left.');
            expect(heard).toContain('they lead to the desert mining camp!');
            expect([stage(), varbit(2807)]).toEqual([Stage.started, 0]);
            expect(await page()).toContain('I need to head into the desert and search for Ana');

            await walker.go(3263, 3051, 2);
            expect(said(await walker.use('Cactus', 'Inspect', { near: { x: 3262, y: 3049 } }))).toContain('wearing a red scarf');
            expect(said(await walker.use('Footprints', 'Look at'))).toContain('heading off towards the South.');
            expect(said(await walker.use('Footprints', 'Search'))).toContain('five sets of footprints');
        },
        PLAY,
    );

    it(
        'has a mercenary bribed and a bet laid, and the captain called a coward until he fights for himself',
        async () => {
            await walker.go(...BY_GATE, 3);
            expect(said(await walker.use('Gate', 'Search', { near: GATE }))).toContain(`chained to the rocks`);
            expect(said(await throughGate())).toContain('This gate needs a key in order to be opened.');
            expect(said(await walker.useNpc('Mercenary Captain', 'Watch'))).toContain('a large metal key attached to his belt');

            const coins = walker.count('rs:coins');
            const heard = said(
                await walker.talk('Mercenary', [
                    'What are you guarding?',
                    'Perhaps these five gold coins will sweeten your mood?',
                    'What are you guarding?',
                    'Does the Captain order you to kill a lot of people?',
                    'Not to mention the senseless waste of human life.',
                    `It doesn't sound as if you respect your Captain much.`,
                    'Can I have a bet on that?',
                    `I'll bet 20 gold that I win.`,
                ]),
            );
            expect(heard).toContain('Like all cowards, he likes to be made to feel important.');
            expect(heard).toContain(`you'll get 30 gold back`);
            expect([walker.count('rs:coins') - coins, stateOf(walker.me).bet]).toEqual([-25, 20]);

            const quarrel = said(
                await walker.talk('Mercenary Captain', [
                    'Wow! A real captain!',
                    `I'd love to work for a tough guy like you!`,
                    `Can't I do something for a strong Captain like you?`,
                    `Sorry Sir, I don't think I can do that.`,
                    `It's a funny captain who can't fight his own battles!`,
                ]),
            );
            expect(quarrel).toContain('You approach the Mercenary Captain.');
            expect(quarrel).toContain('The guards gather around to watch the fight.');
            await walker.fight('Mercenary Captain');
            await walker.outcome();
            expect([stage(), walker.count('rs:metal_key')]).toEqual([Stage.killedCaptain, 1]);

            const won = said(await walker.talk('Mercenary'));
            expect(won).toContain('You have won 10 Gold pieces!');
            expect(walker.count('rs:coins') - coins).toBe(-15);
            expect(said(await walker.talk('Mercenary'))).toContain(`we've had enough of your sort!`);
        },
        PLAY,
    );

    it(
        'is thrown into the cell for the sword on them, and gets out by the window, over the rock, and up and down the cliff',
        async () => {
            await walker.go(...BY_GATE, 1);
            const called = await throughGate();
            expect(called).toContain('The guards search you thoroughly as you go through the gates.');
            await until(() => walker.at.x === IN_CELL.x && walker.at.y === IN_CELL.y);
            const heard = said(lines());
            expect(heard).toContain('Guard: Hey - you with the weapon!');
            expect(heard).toContain(`Guard: You're not allowed in here!`);
            expect(heard).toContain('Guard: Quick, men, get him!!');
            expect(heard).toContain('You are roughed up by the guards and manhandled into a cell.');
            expect(stage()).toBe(Stage.inCamp);
            // Out of the window with it in the hand, the next guard who looks that way has them in the cell again: every 25 to 100 ticks, from four tiles
            walker.me.unequipItem('main_hand');
            await walker.step();

            expect(said(await linesOf(() => walker.use('Prison door', 'Open')))).toContain('The door seems to be pretty locked.');
            expect(varbit(2801)).toBe(0);
            await walker.use('Cell wall window', 'Bend', { quiet: 8 });
            expect(varbit(2801)).toBe(1);
            await walker.use('Cell wall window', 'Escape', { quiet: 6 });
            expect(at()).toEqual([3283, 3034, 0]);
            await walker.use('Rock', 'Climb', { near: { x: 3281, y: 3037 }, quiet: 14 });
            expect(at()).toEqual([3279, 3037, 0]);
            journal.splice(0);
            await walker.use('Cliff', 'Climb-up', { near: { x: 3278, y: 3037 }, quiet: 14 });
            // The climb is seen to its end before they stand on the edge: 208 cycles are seven ticks, and of the bad one 288 are ten
            const climb = journal.findIndex(({ what, detail }) => what === 'gesture' && [CLIMBS, CLIMBS_BADLY].includes(Number(detail)));
            const onTop = journal.slice(climb + 1).find(({ what }) => what === 'gesture')!;
            expect(onTop.tick - journal[climb].tick).toBe(journal[climb].detail === CLIMBS ? 7 : 10);
            expect(at()).toEqual([3277, 3037, 0]);
            await walker.use('Cliff', 'Climb-down', { near: { x: 3273, y: 3039 }, quiet: 14 });
            expect(at()).toEqual([3269, 3039, 0]);
            expect(isInCamp(walker.me.position)).toBe(false);
        },
        PLAY,
    );

    it(
        'has the slave by the doors out of his chains, and his clothes for the desert ones',
        async () => {
            if (!walker.count('rs:metal_key')) {
                gives('rs:metal_key');
            }
            await walker.go(...BY_GATE, 1);
            await throughGate();
            await walker.go(...BY_SLAVE, 2);
            const plan = said(
                await walker.talk('Male slave', [
                    `I've just arrived.`,
                    'Oh yes, that sounds interesting.',
                    `What's that then?`,
                    'I can try to undo them for you.',
                    `It's funny you should say that...`,
                    `Yeah, okay, let's give it a go.`,
                    `Yes, I'll trade.`,
                ]),
            );
            expect(plan).toContain('These bracelets');
            for (let tries = 0; tries < 4 && stage() < Stage.freedSlave; tries++) {
                await walker.talk('Male slave', [`Yeah, okay, let's give it a go.`, `Yes, I'll trade.`]);
            }
            await until(() => stage() === Stage.hasClothes, 5);
            expect([...walker.me.equipment.items].filter(Boolean).map(item => item!.itemId)).toEqual(
                expect.arrayContaining(['rs:slave_shirt', 'rs:slave_robe', 'rs:slave_boots'].map(gameId)),
            );
            expect(varbit(2803)).toBe(1);
            expect(said(await walker.talk('Escaping slave'))).toContain('Not much to do here but mine all day long.');
        },
        PLAY,
    );

    it(
        'goes down as a slave, and hears of a guard who would do anything for a Tenti pineapple',
        async () => {
            // Up to it first: from the slave's side somebody may stand between, and the client offers nothing
            await walker.go(MINE_DOOR.x, MINE_DOOR.y - 1, 1);
            expect(said(await walker.use('Mine door entrance', 'Watch', { near: MINE_DOOR }))).toContain(
                'only slaves seem to go down there',
            );
            await intoMine();
            expect(stage()).toBe(Stage.inMine);
            await walker.go(3279, 9415, 2);
            expect(said(await walker.use('Mine cave', 'Walk through', { near: CAVE }))).toContain('move away from there!');
            const wish = said(
                await walker.talk('Guard', [
                    `I'd like to mine in a different area.`,
                    `Yes sir, you're quite right sir.`,
                    `What are the Tenti's?`,
                    'Yes sir, we understand each other perfectly.',
                ]),
            );
            expect(wish).toContain('I prefer my pineapples whole');
            expect(stage()).toBe(Stage.wantsPineapple);
            await outOfMine();
        },
        PLAY,
    );

    it(
        'has the plans out of Captain Siad’s chest while he talks of his days at sea',
        async () => {
            await walker.go(GATE.x + 2, GATE.y, 1);
            await throughGate();
            await walker.go(...SHABIM, 2);
            const deal = said(await walker.talk('Al Shabim', ['I am looking for a pineapple.', `Yes, I'm interested.`]));
            expect(deal).toContain('Bring us back the plans inside the chest');
            expect([stage(), walker.count('rs:bedabin_key')]).toEqual([Stage.hasBedabinKey, 1]);

            await walker.go(...BY_GATE, 1);
            await throughGate();
            await walker.go(3290, 3034, 1);
            await walker.climb('Climb-up');
            expect(walker.at.level).toBe(1);
            expect(said(await walker.use('Table', 'Search', { near: { x: 3286, y: 3033 } }))).toContain('You find a cell door key.');
            expect(said(await walker.use('Bookcase', 'Search', { near: { x: 3284, y: 3032 } }))).toContain('the subject of sailing');
            const caught = said(
                await walker.use('Chest', 'Open', {
                    near: { x: 3292, y: 3033 },
                    choices: [
                        'I wanted to have a chat?',
                        'You seem to have a lot of books!',
                        `So, you're interested in sailing?`,
                        'I could tell by the cut of your jib.',
                    ],
                    quiet: 6,
                }),
            );
            expect(caught).toContain('What are you doing in here?');
            expect(caught).toContain('his days as a salty sea dog');
            expect(said(await walker.use('Chest', 'Open', { near: { x: 3292, y: 3033 } }))).toContain('You take out the plans.');
            expect([stage(), walker.count('rs:technical_plans')]).toEqual([Stage.hasPlans, 1]);
            expect(said(await walker.talk('Captain Siad'))).toContain(`I don't have time to talk to you.`);
            await walker.climb('Climb-down');
        },
        PLAY,
    );

    it(
        'makes the first dart on the Bedabin’s anvil, and learns how to make more',
        async () => {
            await walker.go(GATE.x + 2, GATE.y, 1);
            await throughGate();
            await walker.go(...SHABIM, 2);
            const asked = said(await walker.talk('Al Shabim', [`Yes, I'm very interested.`, `Yes, I'm kind of curious.`]));
            expect(asked).toContain('You have the plans and all the items needed.');
            expect(stage()).toBe(Stage.mayUseAnvil);
            await walker.go(TENT.x, TENT.y - 1, 1);
            expect(said(await walker.use('Tent door', 'Walk-through', { near: TENT }))).toContain('here are the plans!');
            expect(at()).toEqual([TENT.x, TENT.y, 0]);
            for (let tries = 0; tries < 8 && !walker.count('rs:prototype_dart_tip'); tries++) {
                if (!walker.count('rs:bronze_bar')) {
                    gives('rs:bronze_bar');
                }
                await walker.useOn('rs:bronze_bar', 'An experimental anvil', 'object', { choices: [`Yes. I'd like to try.`], quiet: 13 });
            }
            expect([stage(), walker.count('rs:prototype_dart_tip')]).toEqual([Stage.madeTip, 1]);
            for (let tries = 0; tries < 8 && !walker.count('rs:prototype_dart'); tries++) {
                await walker.combine('rs:feather', 'rs:prototype_dart_tip');
            }
            expect([stage(), walker.count('rs:prototype_dart')]).toEqual([Stage.madeDart, 1]);
            await walker.use('Tent door', 'Walk-through', { near: TENT });
            expect(at()).toEqual([TENT.x, TENT.y - 1, 0]);

            await walker.go(...SHABIM, 2);
            const taught = said(await walker.talk('Al Shabim'));
            expect(taught).toContain('You can now construct darts.');
            expect(stage()).toBe(Stage.learnedDarts);
            const carried = ['rs:prototype_dart', 'rs:technical_plans', 'rs:bedabin_key', 'rs:bronze_dart', 'rs:tenti_pineapple'];
            expect(carried.map(key => walker.count(key))).toEqual([0, 0, 0, 6, 1]);
        },
        PLAY,
    );

    it(
        'gives the guard his pineapple, rides the cart, and has Ana in a barrel, against her will',
        async () => {
            await walker.go(...BY_GATE, 1);
            await throughGate();
            await intoMine();
            await walker.go(3279, 9415, 2);
            expect(said(await walker.talk('Guard'))).toContain('Oh yes, this is great.');
            expect([stage(), walker.count('rs:tenti_pineapple')]).toEqual([Stage.gavePineapple, 0]);
            await walker.use('Mine cave', 'Walk through', { near: CAVE });
            expect(at()).toEqual([3286, 9415, 0]);

            await walker.go(CART_WEST.x - 1, CART_WEST.y, 2);
            await walker.use('Barrel', 'Search', { near: { x: 3303, y: 9418 }, choices: ['Yeah, cool!'] });
            expect(walker.count('rs:barrel')).toBe(1);
            expect(said(await linesOf(() => walker.use('Barrel', 'Search', { near: { x: 3303, y: 9415 } })))).toContain(
                'You can only manage one of these at a time.',
            );
            for (let tries = 0; tries < 5 && walker.at.x < 3310; tries++) {
                await walker.use('Mine Cart', 'Search', { near: CART_WEST, choices: ['Yes, of course.'], quiet: 14 });
            }
            expect([stage(), ...at()]).toEqual([Stage.rodeCart, 3319, 9431, 0]);

            await walker.go(3303, 9465, 2);
            expect(varbit(2805)).toBe(0);
            const met = said(await walker.talk('Ana', [`What's your name.`, 'Do you want to go back to Al Kharid?']));
            expect(met).toContain('I miss my Mum, her name is Irena');
            const again = said(
                await walker.talk('Ana', [
                    `Well, I'm working on it, have you got any suggestions?`,
                    'How does the rock get out?',
                    'Where would I get one of those barrels from?',
                    'I could try to sneak you out if you were in a barrel!',
                    `Well, we'll see, it might be the only way.`,
                ]),
            );
            expect(again).toContain('There is no way you are getting me into a barrel.');
            expect(said(await walker.useOn('rs:barrel', 'Ana', 'npc'))).toContain('I djont fit in dis bawwel');
            expect([stage(), walker.count('rs:barrel'), walker.count('rs:ana_in_a_barrel'), varbit(2805)]).toEqual([
                Stage.caughtAna,
                0,
                1,
                1,
            ]);
            expect(scene.world.findNpcsByKey(ANA_SPAWN)).toHaveLength(1);
            await walker.go(3319, 9431, 1);
            expect(said(await walker.use('Mine Cart', 'Search', { near: CART_EAST, choices: ['Yes, of course.'] }))).toContain(
                `There isn't enough space for both you and this barrel in the cart.`,
            );
        },
        PLAY,
    );

    it(
        'sends her ahead in the cart, finds her among the barrels, and has the guard help her onto the lift',
        async () => {
            const moves = jest.spyOn(walker.me, 'playAnimation');
            const sentAhead = await watchesCart(
                CART_EAST,
                () => walker.useOn('rs:ana_in_a_barrel', 'Mine Cart', 'object', { near: CART_EAST, quiet: 22 }).then(() => undefined),
                { x: 3318, y: 9421 },
            );
            expect(sentAhead).toEqual(['rs:minecart', 'rs:minecart:4981']);
            expect([stage(), walker.count('rs:ana_in_a_barrel'), stateOf(walker.me).ana]).toEqual([Stage.anaInCart, 0, 'mineCart']);
            for (let tries = 0; tries < 5 && walker.at.x > 3310; tries++) {
                await walker.use('Mine Cart', 'Search', { near: CART_EAST, choices: ['Yes, of course.'], quiet: 14 });
            }
            expect(at()).toEqual([3302, 9417, 0]);
            // Neither is held at its end: so each ends with a tick, or the barrel blinks out of the hands and the player out of the cart
            expect(moves.mock.calls.flat()).toEqual(expect.arrayContaining([LIFTS_BARREL, JUMPS_IN]));
            moves.mockRestore();
            expect(said(await walker.use('Barrel', 'Search', { near: { x: 3303, y: 9415 } }))).toContain(
                'You search the barrels and find Ana.',
            );
            expect([stage(), walker.count('rs:ana_in_a_barrel')]).toEqual([Stage.anaAcross, 1]);
            const helped = said(
                await walker.useOn('rs:ana_in_a_barrel', 'Winch bucket', 'object', {
                    near: BUCKET,
                    choices: ['Yes please.', 'I said you were very gregarious!'],
                }),
            );
            expect(helped).toContain('You creep!');
            expect(helped).toContain(`there's no one operating the lift up top`);
            expect([stage(), stateOf(walker.me).ana]).toEqual([Stage.anaOnLift, 'lift']);
        },
        PLAY,
    );

    it(
        'winds her up, sets her on the wagon, and has the driver frightened into leaving with both',
        async () => {
            await walker.go(3286, 9415, 1);
            await walker.use('Mine cave', 'Walk through', { near: { x: 3283, y: 9415 } });
            await outOfMine();
            await walker.go(3281, 3020, 2);
            expect(said(await walker.use('Winch', 'Operate', { near: WINCH, quiet: 14 }))).toContain('Get me OUT OF HERE!');
            expect([stage(), varbit(2808)]).toEqual([Stage.anaUp, 1]);
            expect([heard('tt_winching_loop'), heard('tt_knocking')]).toEqual([[[6]], [[]]]);
            expect(said(await walker.use('Barrel', 'Search', { near: { x: 3278, y: 3017 } }))).toContain('I feel sick!');
            expect([stage(), varbit(2808), walker.count('rs:ana_in_a_barrel')]).toEqual([Stage.anaFromWinch, 0, 1]);

            await walker.go(3286, 3026, 2);
            journal.splice(0);
            const shown: boolean[] = [];
            const sends = walker.me.sendQuestVarps.bind(walker.me);
            const varps = jest.spyOn(walker.me, 'sendQuestVarps').mockImplementation(quest => {
                sends(quest);
                shown.push(...(varbit(2809) ? [ticksOf(journal, 'gesture', SETS_DOWN).length > 0] : []));
            });
            expect(said(await walker.useOn('rs:ana_in_a_barrel', 'Wooden cart', 'object', { near: WAGON, quiet: 8 }))).toContain(
                'This was the last barrel to go on the cart',
            );
            varps.mockRestore();
            // Not seen on the wagon before she is out of the hands
            expect(shown[0]).toBe(true);
            expect([stage(), varbit(2809)]).toEqual([Stage.anaOnWagon, 1]);
            const jokes = said(
                await walker.talk('Mine cart driver', [
                    'Nice cart.',
                    `One wagon wheel says to the other, 'I'll see you around'.`,
                    `'One good turn deserves another'`,
                    'Fired... no, shot perhaps!',
                    'In for a penny in for a pound.',
                    `Well, you see, it's like this...`,
                    'Prison riot in ten minutes, get your cart out of here!',
                    `You can't leave me here, I'll get killed!`,
                ]),
            );
            expect(jokes).toContain(`you'd better jump in the cart then! Quickly!`);
            const ride = said(await walker.use('Wooden cart', 'Search', { near: WAGON, choices: [`Yes, I'll get on.`], quiet: 10 }));
            expect(ride).toContain('Before too long you are past the gates.');
            expect([stage(), varbit(2809), walker.count('rs:ana_in_a_barrel'), ...at()]).toEqual([Stage.escaped, 0, 1, 3258, 3029, 0]);
        },
        PLAY,
    );

    it(
        'brings Ana to her mother, who waves, and teaches two skills for it',
        async () => {
            // A blow shuts the scroll, and thirst is one
            gives('rs:waterskin_4');
            await walker.go(3304, 3111, 2);
            const [fletching, thieving] = (['fletching', 'thieving'] as const).map(skill => walker.me.skills.get(skill).exp);
            journal.splice(0);
            const reunion = said(await walker.talk('Irena', ['Fletching.', 'Thieving']));
            expect(reunion).toContain(`Hey great, there's my Mum!`);
            expect(reunion).toContain(`I'm sure we'll have a barrel of laughs!`);
            expect(reunion).toContain('Ana gives you a wrought iron key...');
            expect(reunion).toContain('Okay, now choose your second skill.');
            await until(() => isDone(walker.me), 30);
            expect(lines()).toContain('Ana spots Irena and waves...');
            expect((['fletching', 'thieving'] as const).map(skill => walker.me.skills.get(skill).exp)).toEqual([
                fletching + 4650,
                thieving + 4650,
            ]);
            expect([walker.count('rs:ana_in_a_barrel'), walker.count('rs:wrought_iron_key'), varbit(2807), varbit(2805)]).toEqual([
                0, 1, 1, 0,
            ]);
            await walker.window();
            const scroll = said(await walker.screen());
            expect(scroll).toContain('You have completed the Tourist Trap Quest!');
            expect(scroll).toContain('Ability to make throwing darts');
            await walker.closeScreen();
            expect(await page()).toContain('QUEST COMPLETE!');
            expect(said(await walker.talk('Irena'))).toContain('She is the adventurous type... a bit like yourself really!');
        },
        PLAY,
    );
});
