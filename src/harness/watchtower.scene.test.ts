import { gameId } from '@engine/config/item-keys';
import { ALL_SHAMANS, Asked, Stage, countOf, has, isDone, stageOf, stateOf } from '@plugins/quests/watchtower/stages';
import {
    Crystal,
    MAGIC_POTION,
    NAILS,
    OGRE_POTION,
    OGS_GOLD,
    Part,
    RELIC,
    SKAVID_MAP,
    SPELL_SCROLL,
} from '@plugins/quests/watchtower/things';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal } from './talk';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/**
 * Watch Tower from the wizard's first word to his spell, on foot and by the client: the bushes, three chiefs and Gorad's tooth, the relic, the ogres' city with its
 * guards, the riddle, the skavids' caves and tongue, the shamans' enclave twice, their rock, and the lever.
 */
describe('Watch Tower', () => {
    const PLAY = 1_800_000;
    const AT_WALL = [2548, 3120] as const;
    const BY_LADDER = [2545, 3112] as const;
    const BY_OG = [2506, 3114] as const;
    const BY_BRANCH = [2501, 3087] as const;
    const BY_ROPE_BACK = [2511, 3089] as const;
    const TOBANS_CAVE = [2500, 2988] as const;
    const NORTH_WEST_GATE = [2505, 3062] as const;
    const SOUTH_EAST_GATE = [2549, 3029] as const;
    const BY_COUNTER = [2513, 3034] as const;
    const BY_LOW_WALL = [2506, 3012] as const;
    const BY_ENCLAVE = [2508, 3038] as const;
    const NORTH_CAVE = [2598, 9466] as const;
    const BY_ROCK = [2591, 9448] as const;
    /** The four caves of the talkers, and the scared one's, by the mouths that lead to them. */
    const CAVES = { scared: 2809, ig: 2806, ar: 2807, cur: 2808, nod: 2805, mad: 2810 } as const;
    const MOUTH_AT: Record<number, readonly [number, number]> = {
        2805: [2562, 3024],
        2806: [2524, 3070],
        2807: [2540, 3054],
        2808: [2553, 3054],
        2809: [2552, 3034],
        2810: [2529, 3013],
    };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];

    const said = (lines: string[]): string => lines.join(' / ');
    const heard = (line: string): number[] => ticksOf(journal, 'line', line);
    const stage = (): number => stageOf(walker.me);
    const page = async (): Promise<string> => {
        // A blow shuts it, as every window: whoever is struck in the enclave or the streets opens it once more
        for (let tries = 0; tries < 8; tries++) {
            const { text, clipped } = await readJournal(player, time, 'Watch Tower');
            expect(clipped).toEqual([]);
            await walker.closeScreen();
            if (text) {
                return text;
            }
            rests();
            await walker.step();
        }
        throw new Error('The journal was shut each time before it could be read');
    };
    const rests = () => walker.me.skills.setHitpoints(99);
    const goes = async ([x, y]: readonly [number, number], near = 1) => {
        await walker.go(x, y, near);
    };
    const goesUp = async (): Promise<string> => {
        await goes(BY_LADDER);
        const guard = await walker.use(2833, 'Climb-up');
        await walker.use(2796, 'Climb-up');
        expect(walker.at.level).toBe(2);
        return said(guard);
    };
    const goesDown = async () => {
        await walker.use(2797, 'Climb-down');
        await walker.use(17122, 'Climb-down');
        expect(walker.at.level).toBe(0);
    };
    const wizard = async (choices: string[] = []) => said(await walker.talk('Watchtower wizard', choices));
    const entersCity = async () => {
        await goes(NORTH_WEST_GATE, 0);
        await walker.use(2788, 'Open');
        expect(walker.at.x).toBeLessThan(2504);
    };
    const leavesCity = async () => {
        await goes([2503, 3062], 0);
        await walker.use(2788, 'Open');
        expect(walker.at.x).toBeGreaterThanOrEqual(2504);
    };
    const throughCave = async (mouth: number, inside: () => Promise<void>) => {
        await goes(MOUTH_AT[mouth], 1);
        await walker.use(mouth, 'Enter');
        expect([mouth, walker.at.y > 9000]).toEqual([mouth, true]);
        await inside();
        const exit = mouth + 12;
        await walker.use(exit, 'Leave').catch(async () => {
            await walker.step(5);
            await walker.use(exit, 'Leave');
        });
        expect([mouth, walker.at.y < 9000]).toEqual([mouth, true]);
    };
    const swingsToGrew = async () => {
        await goes(BY_BRANCH, 0);
        await walker.useOn('rs:rope', 'Branch', 'object');
        expect([walker.at.x, walker.at.y]).toEqual([2505, 3087]);
    };
    const swingsBack = async () => {
        await goes(BY_ROPE_BACK, 0);
        await walker.use(2324, 'Swing-on');
        expect([walker.at.x, walker.at.y]).toEqual([2511, 3096]);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 261, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 2553, y: 3122 },
            skills: {
                hitpoints: 99,
                attack: 99,
                strength: 99,
                defence: 99,
                prayer: 99,
                magic: 58,
                agility: 40,
                mining: 60,
                herblore: 40,
                thieving: 80,
            },
            settings: { runEnabled: true },
            equipment: { main_hand: { itemId: gameId('rs:rune_scimitar'), amount: 1 } },
            inventory: [
                ...['rs:rope', 'rs:rope', 'rs:bones_dragon', 'rs:gold_bar', 'rs:rune_pickaxe', 'rs:pestle_and_mortar'].map(key => ({
                    itemId: gameId(key),
                    amount: 1,
                })),
                ...['rs:vial:water', 'rs:guam_leaf', 'rs:bones_bat'].map(key => ({ itemId: gameId(key), amount: 1 })),
                { itemId: gameId('rs:death_rune'), amount: 1 },
                { itemId: gameId('rs:coins'), amount: 100 },
            ],
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
        // Whoever goes there takes food and prayers along: here they are whole again each tick, as the ogres, demons and dragons about are not what is looked at
        const step = walker.step.bind(walker);
        walker.step = async (ticks = 1) => {
            for (let n = 0; n < ticks; n++) {
                rests();
                await step();
            }
        };
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is no business of the tower guards; the wizard is come to by the wall, and asks for help',
        async () => {
            expect(await page()).toContain('I can start this quest by speaking to the');
            expect(said(await walker.use(2798, 'Search'))).toContain('I am not sure why I am searching this bush.');
            await goes(BY_LADDER);
            expect(said(await walker.use(2833, 'Climb-up'))).toContain(`That's private that is.`);
            await goes(AT_WALL, 1);
            await walker.use('Climbing rocks', 'Climb-up');
            expect(walker.at.level).toBe(1);
            await walker.use(2796, 'Climb-up');
            const talk = await wizard([`What's the matter?`, `So how come the spell doesn't work?`, `Can I be of help?`]);
            expect(talk).toContain('Try searching the surrounding area.');
            expect(stage()).toBe(Stage.started);
            expect(await page()).toContain('suggested I try searching the bushes near the');
            await goesDown();
            await walker.take('rs:lit_candle');
        },
        PLAY,
    );

    it(
        'searches the bushes: an old robe is no evidence, and finger nails are',
        async () => {
            await goes([2558, 3124], 1);
            expect(said(await walker.use(2802, 'Search'))).toContain('Aha! A robe.');
            expect(await goesUp()).toContain(`let 'em up.`);
            expect(await wizard()).toContain('No, sorry, this is not evidence.');
            await goesDown();
            await goes([2545, 3133], 1);
            expect(said(await walker.use(2799, 'Search'))).toContain('Some fingernails.');
            expect(said(await walker.use(2799, 'Search'))).toContain('I have already searched this place.');
            expect(walker.count(NAILS)).toBe(1);
            await goesUp();
            expect(await wizard([`What do you suggest I do?`, `So what do I do?`])).toContain(
                'Tribal ogres often dislike their neighbours...',
            );
            expect(stage()).toBe(Stage.showedNails);
            await goesDown();
        },
        PLAY,
    );

    it(
        'is sent by Og for his gold and by Grew for a tooth, over the water by a rope',
        async () => {
            await goes(BY_OG, 2);
            expect(said(await walker.talk('Og', [`I seek entrance to the city of ogres.`]))).toContain('Here is a key to the chest');
            expect(walker.count('rs:toban_s_key')).toBe(1);
            journal.splice(0);
            await swingsToGrew();
            const [tied] = heard('You tie the rope to the tree...');
            // As recorded: 3271 t3913 to t3916
            expect(ticksOf(journal, 'gesture', 775)).toEqual([tied]);
            expect(ticksOf(journal, 'gesture', 751)).toEqual([tied + 2]);
            expect(heard('You skillfully swing across.')).toEqual([tied + 3]);
            expect(ticksOf(journal, 'sound', 2494)).toEqual([tied + 3]);
            expect(said(await walker.talk('Grew', [`Don't eat me; I can help you.`]))).toContain('find Gorad');
            await walker.take('rs:jangerberries');
            await swingsBack();
        },
        PLAY,
    );

    it(
        'comes to Toban by the tunnel, gives him a bone, robs his chest and knocks a tooth out of Gorad',
        async () => {
            await goes(TOBANS_CAVE, 1);
            expect(said(await walker.use(2811, 'Enter'))).toContain('That tunnel went a long way.');
            const meets = said(await walker.talk('Toban', [`I seek entrance to the city of ogres.`, `I could do something for you...`]));
            expect(meets).toContain('bring me the bones of an adult dragon');
            expect(said(await walker.talk('Toban'))).toContain('The ogre gives you part of a statue.');
            expect(walker.count(Part.toban)).toBe(1);
            await goes([2574, 3031], 1);
            expect(said(await walker.use(2790, 'Open'))).toContain('You find a stash of gold inside.');
            expect([walker.count(OGS_GOLD), walker.count('rs:toban_s_key')]).toEqual([1, 0]);
            await goes([2577, 3024], 2);
            await walker.talk('Gorad', [], 'Talk-to', 0);
            for (let rounds = 0; rounds < 20 && !walker.count('rs:ogre_tooth'); rounds++) {
                await walker.useNpc('Gorad', 'Attack', { quiet: 4 }).catch(() => walker.step(5));
            }
            expect(walker.count('rs:ogre_tooth')).toBe(1);
            expect(heard('Gorad has gone.')).toHaveLength(1);
            await goes([2575, 3028], 1);
            await walker.use(2812, 'Climb-down');
            expect(walker.at.y).toBeLessThan(3000);
        },
        PLAY,
    );

    it(
        'has the three parts of the relic, and has the wizard put them together',
        async () => {
            await goes(BY_BRANCH, 2);
            await swingsToGrew();
            expect(said(await walker.talk('Grew'))).toContain('one of the crystals!');
            await swingsBack();
            await goes(BY_OG, 2);
            expect(said(await walker.talk('Og'))).toContain('The ogre gives you part of a horrible statue.');
            expect(Object.values(Part).map(key => walker.count(key))).toEqual([1, 1, 1]);
            expect(walker.count(Crystal.grew)).toBe(1);
            await walker.combine(Part.og, Part.grew);
            expect(heard(`I think these fit together, but I can't seem to make them fit.`)).toHaveLength(1);
            await goesUp();
            for (const part of Object.values(Part)) {
                await walker.useOn(part, 'Watchtower wizard', 'npc');
            }
            expect([walker.count(RELIC), stage()]).toEqual([1, Stage.hasRelic]);
            await goesDown();
        },
        PLAY,
    );

    it(
        'is thrown down the hill for having come, and let in for the relic; a rock cake opens the wall',
        async () => {
            await goes(NORTH_WEST_GATE, 0);
            await walker.use(2788, 'Open');
            expect(heard('The guard pushes you back down the hill.')).toHaveLength(1);
            expect([walker.at.x, walker.at.y]).toEqual([2546, 3065]);
            await goes(NORTH_WEST_GATE, 0);
            expect(said(await walker.use(2788, 'Open'))).toContain(`Welcome to Gu'Tanoth,`);
            expect([walker.at.x, stage()]).toEqual([2503, Stage.gaveRelic]);
            await goes(BY_LOW_WALL, 0);
            expect(said(await walker.use(2832, 'Climb-over', { choices: ['But I am a friend to ogres...'] }))).toContain('Surprise us...');
            for (let tries = 0; tries < 20 && !walker.count('rs:rock_cake'); tries++) {
                await goes(BY_COUNTER, 1);
                await walker.use(2793, 'Steal-From').catch(() => walker.step(5));
            }
            await goes(BY_LOW_WALL, 0);
            expect(said(await walker.use(2832, 'Climb-over'))).toContain('Okay, we will let it through.');
            expect(countOf(walker.me, 'wall')).toBe(Asked.given);
            expect(walker.at.x).toBe(2508);
        },
        PLAY,
    );

    it(
        'jumps for twenty coins, hears the riddle and answers it with a death rune',
        async () => {
            await goes([2531, 3025], 1);
            await walker.use(2830, 'Jump-From', { choices: [`Okay, I'll pay it.`] });
            expect([walker.at.x, walker.at.y]).toEqual([2530, 3029]);
            await goes([2541, 3031], 4);
            expect(said(await walker.talk('City guard', [`I seek passage into the skavid caves.`]))).toContain('will this riddle take?');
            expect(stage()).toBe(Stage.heardRiddle);
            await walker.useOn('rs:death_rune', 'City guard', 'npc');
            expect([walker.count(SKAVID_MAP), walker.count('rs:death_rune'), stage()]).toEqual([1, 0, Stage.solvedRiddle]);
            expect(heard('The guard gives you a map.')).toHaveLength(1);
            // Out as they came: his side of the chasm has no other way
            await goes([2531, 3030], 1);
            await walker.use(2831, 'Jump-From');
            await goes([2508, 3012], 0);
            await walker.use(2832, 'Climb-over');
            await leavesCity();
        },
        PLAY,
    );

    it(
        'learns five words of the scared skavid, and four answers of four others',
        async () => {
            const talks = async (who: string, choices: string[] = []) => {
                const [npc] = scene.world.findNpcsByKey(who);
                await goes([npc.position.x, npc.position.y], 3);
                return said(await walker.talk(who === 'rs:scared_skavid' ? 'Scared skavid' : 'Skavid', choices));
            };
            await throughCave(CAVES.scared, async () => {
                expect(await talks('rs:scared_skavid', [`Okay, okay, I'm not going to hurt you.`])).toContain('Ar, nod, gor, ig, cur.');
            });
            await throughCave(CAVES.ig, async () => {
                expect(await talks('rs:skavid:865', ['Cur.'])).toContain('???');
                expect(await talks('rs:skavid:865', ['Ig.'])).toContain('Bidith ig!');
                await walker.take('rs:nightshade');
            });
            await throughCave(CAVES.ar, async () => void (await talks('rs:skavid:866', ['Ar.'])));
            await throughCave(CAVES.cur, async () => void (await talks('rs:skavid:867', ['Cur.'])));
            expect(await page()).toContain(`'Gor cur' - 'Ar'`);
        },
        PLAY,
    );

    it(
        'pays a bar of gold at the south-east gate, and has a crystal of the mad skavid',
        async () => {
            await goes(SOUTH_EAST_GATE, 0);
            await walker.use(2787, 'Open');
            expect(heard('The guard pushes you outside the city.')).toHaveLength(1);
            await goes(SOUTH_EAST_GATE, 0);
            expect(said(await walker.use(2787, 'Open'))).toContain(`It's brought it! On your way.`);
            expect([walker.count('rs:gold_bar'), stateOf(walker.me).gold]).toEqual([0, Asked.given]);
            await throughCave(CAVES.nod, async () => {
                const [npc] = scene.world.findNpcsByKey('rs:skavid:868');
                await goes([npc.position.x, npc.position.y], 3);
                await walker.talk('Skavid', ['Nod.']);
            });
            expect(has(walker.me, 'knowsWords', 'ar', 'ig', 'cur', 'nod')).toBe(true);
            await throughCave(CAVES.mad, async () => {
                const ANSWER: Record<string, string> = {
                    'Ar cur': 'Gor.',
                    'Bidith ig': 'Cur.',
                    'Cur tanath': 'Bidith.',
                    'Gor nod': 'Tanath.',
                };
                await goes([2523, 9411], 3);
                for (let tries = 0; tries < 30 && stage() < Stage.hasSkavidCrystal; tries++) {
                    // Always the same reply, until he says what it answers
                    const talk = said(await walker.talk('Mad skavid', ['Tanath.']));
                    const greets = Object.keys(ANSWER).find(line => talk.includes(`${line}...`))!;
                    expect([greets, talk.includes('Heh-heh!')]).toEqual([greets, ANSWER[greets] === 'Tanath.']);
                }
                expect([stage(), walker.count(Crystal.skavid)]).toEqual([Stage.hasSkavidCrystal, 1]);
                await walker.take('rs:nightshade');
            });
        },
        PLAY,
    );

    it(
        'burns the guard of the enclave with nightshade, looks in, and learns of the potion',
        async () => {
            await entersCity();
            await goes(BY_ENCLAVE, 2);
            expect(said(await walker.useOn('rs:nightshade', 'Enclave guard', 'npc'))).toContain('It burns!!!');
            expect([stage(), walker.at.y > 9000]).toEqual([Stage.fedNightshade, true]);
            await walker.use(2814, 'Open');
            expect(heard('The gate is locked tight.')).toHaveLength(1);
            await goes(NORTH_CAVE, 1);
            await walker.use(2813, 'Enter');
            expect([walker.at.x, walker.at.y]).toEqual([2540, 3054]);
            await goesUp();
            expect(await wizard()).toContain('Collect a guam leaf, add jangerberries');
            await walker.combine('rs:guam_leaf', 'rs:vial:water');
            await walker.combine('rs:jangerberries', 'rs:unfinished_potion');
            await walker.combine('rs:pestle_and_mortar', 'rs:bones_bat');
            await walker.combine('rs:ground_bat_bones', 'rs:vial:2390');
            expect(walker.count(OGRE_POTION)).toBe(1);
            expect(await wizard()).toContain('Here it is - a dangerous substance.');
            expect([walker.count(OGRE_POTION), walker.count(MAGIC_POTION), stage()]).toEqual([0, 1, Stage.hasPotion]);
            await goesDown();
        },
        PLAY,
    );

    it(
        'dissolves six shamans with one potion, and breaks a crystal out of their rock',
        async () => {
            await entersCity();
            await goes(BY_ENCLAVE, 2);
            await walker.useOn('rs:nightshade', 'Enclave guard', 'npc');
            expect(walker.at.y).toBeGreaterThan(9000);
            for (let gone = 0; gone < ALL_SHAMANS; gone++) {
                const shaman = scene.world
                    .findNpcsByKey('rs:ogre_shaman')
                    .filter(npc => npc.exists)
                    .sort(
                        (one, other) =>
                            one.position.distanceBetween(walker.me.position) - other.position.distanceBetween(walker.me.position),
                    )[0];
                await goes([shaman.position.x, shaman.position.y], 4);
                await walker.useOn(MAGIC_POTION, 'Ogre shaman', 'npc', { quiet: 2 });
                expect(countOf(walker.me, 'shamans')).toBe(gone + 1);
            }
            expect([walker.count(MAGIC_POTION), walker.count(Crystal.shaman)]).toEqual([0, 1]);
            expect(await page()).toContain('mine the Rock of Dalgroth');
            await goes(BY_ROCK, 2);
            await walker.use('Rock of Dalgroth', 'Mine');
            expect(walker.count(Crystal.rock)).toBe(1);
            await goes(NORTH_CAVE, 1);
            await walker.use(2813, 'Enter');
        },
        PLAY,
    );

    it(
        'shows the wizard all four, throws the lever, and learns his spell',
        async () => {
            await goesUp();
            expect(await wizard()).toContain('Throw the lever to activate the system...');
            expect(stage()).toBe(Stage.showedCrystals);
            const before = { xp: walker.me.skills.magic.exp, coins: walker.count('rs:coins') };
            expect(said(await walker.use('Lever', 'Pull'))).toContain('Marvellous! It works!');
            expect(isDone(walker.me)).toBe(true);
            expect(await walker.screen()).toEqual(expect.arrayContaining(['You have finished the Watchtower Quest.', '15,250 Magic XP']));
            await walker.closeScreen();
            expect([walker.me.skills.magic.exp - before.xp, walker.count('rs:coins') - before.coins]).toEqual([15250, 5000]);
            expect(Object.values(Crystal).map(key => walker.count(key))).toEqual([0, 0, 0, 0]);
            expect(walker.at.x).toBeGreaterThan(2900);
            expect(await page()).toContain('I have been given a spell scroll as a reward');
            await walker.item(SPELL_SCROLL, 'Read');
            expect(said(await walker.hearOut())).toContain('You can now cast the Watchtower Teleport spell...');
            expect([walker.count(SPELL_SCROLL), stateOf(walker.me).hasReadScroll]).toEqual([0, true]);
            expect(await wizard()).toContain('Yanille is safe at last!');
            await walker.use(2797, 'Climb-down');
            expect(walker.at.x).toBeLessThan(2600);
        },
        PLAY,
    );
});
