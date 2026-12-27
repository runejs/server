import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { turnClock } from '@engine/world/actor/tick-queue';
import { Position } from '@engine/world/position';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import { Bones, stateOf } from '@plugins/quests/tai-bwo-wannai-trio/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickThin } from './util/click-in-view';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/**
 * Tai Bwo Wannai Trio by clicks and on foot: from Timfraku's hut to Lubufu, to each of the three sons, and home to them again. What must be so
 * is plans/server/review/trio-should-be-so.md, made from the sources before the quest was built; the ticks are those of OSRS 75.
 */
describe('Tai Bwo Wannai Trio', () => {
    /** Beside the first of them (m44_148). */
    const JOGRES = { x: 2828, y: 9516 };
    const VARP = 320;
    const PLAY = 1_800_000;
    const SCROLL = 277;
    const SHOP = 300;
    const VESSEL = 'rs:karambwan_vessel';
    const BAITED = 'rs:karambwan_vessel:3159';
    const BAIT = 'rs:raw_karambwanji';
    const HUT = { x: 2782, y: 3085 };
    const LUBUFU = { x: 2770, y: 3171 };
    const TIADECHE = { x: 2911, y: 3116 };
    const LOG = 2332;
    const TAMAYU = { x: 2844, y: 3043 };
    const JINGLES = { tinsay: 188, tiadeche: 189, tamayu: 190, done: 153 };
    const Sound = { spear: 2556, beastStrikes: 1262, beastDies: 1263, beastHit: 1264, bananaSliced: 1261 };
    const Seq = { eats: 829, drinksRum: 1194, wretches: 1196, thinks: 857, lowersPot: 1193, slices: 1192 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];

    /** As the journal counts them: what a script does between two ticks is seen in the coming one. */
    const now = (): number => walker.me.tickQueue.currentTick + (turnClock.inProgress ? 0 : 1);
    const stage = async () => (await player.varp(VARP)).value;
    const gives = (key: string, amount = 1): void => {
        const itemId = gameId(key);
        if (findItem(itemId)?.stackable) {
            walker.me.giveItem({ itemId, amount });
            return;
        }
        // Karambwanji do not stack in the 435, as they do today
        for (let given = 0; given < amount; given++) {
            walker.me.giveItem({ itemId, amount: 1 });
        }
    };
    const toHut = async () => {
        await walker.go(HUT.x, HUT.y, 1);
        await walker.climb('Climb-up', { x: 2782, y: 3087 });
    };
    /** The river between the village and Tiadeche's shore is crossed on a log, from which one may fall: washed ashore on the side one came from or beyond it. */
    const toTiadeche = async () => {
        await overTheLog(true);
        await walker.go(TIADECHE.x, TIADECHE.y, 2);
    };
    const overTheLog = async (east: boolean) => {
        const isOver = () => (east ? walker.at.x >= 2909 : walker.at.x <= 2907);
        for (let tries = 0; tries < 10 && !isOver(); tries++) {
            await walker.go(east ? 2906 : 2910, 3049, 0);
            if (east) {
                // It lies low in the water: pointed at by its own tile it is not found from the west
                await clickThin(player, time, { x: 2907, y: 3049 }, 'Cross');
                await walker.outcome([], 8);
            } else {
                await walker.use(LOG, 'Cross', { near: { x: 2909, y: 3049 }, quiet: 8 });
            }
        }
        expect(isOver()).toBe(true);
    };
    /** One may slip on them. */
    const overTheRocks = async (isOver: (at: { x: number }) => boolean) => {
        for (let tries = 0; tries < 10 && !isOver(walker.at); tries++) {
            // The one on their own side: the other is out of reach behind it
            await walker.use('Rocks', 'Climb', { near: { x: walker.at.x > 2792 ? 2794 : 2792, y: 2979 }, quiet: 6 });
        }
        expect(isOver(walker.at)).toBe(true);
    };
    /** They come and go among the leaves, and are not always to be pointed at. */
    const atMonkey = async (strike: () => Promise<unknown>) => {
        for (let tries = 0; ; tries++) {
            const near = await walker.seen('Monkey', 'npc');
            try {
                if (near) {
                    await walker.go(near.at.x, near.at.y, 2);
                }
                await strike();
                return;
            } catch (error) {
                if (tries === 5) {
                    throw error;
                }
                await walker.step(5);
            }
        }
    };
    /** Every movement of somebody's, with its tick, from now on. */
    const watches = (key: string): { tick: number; movement: number }[] => {
        const seen: { tick: number; movement: number }[] = [];
        for (const npc of scene.world.npcList.filter(each => each?.exists && each.key === key)) {
            const plays = npc.playAnimation.bind(npc);
            npc.playAnimation = ((animation: number | { id: number }) => {
                seen.push({ tick: now(), movement: typeof animation === 'object' ? animation.id : animation });
                return plays(animation as never);
            }) as typeof npc.playAnimation;
        }
        return seen;
    };
    const experience = (skill: 'fishing' | 'cooking' | 'attack' | 'strength'): number => walker.me.skills[skill].exp;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 320, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { ...HUT, level: 0 },
            skills: {
                attack: 40,
                strength: 40,
                defence: 60,
                hitpoints: 99,
                ranged: 60,
                fishing: 66,
                cooking: 90,
                firemaking: 90,
                agility: 80,
            },
            quests: { 'rs:jungle_potion': 'complete' },
            settings: { runEnabled: true, autoRetaliateEnabled: false },
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
        // Whatever bites shuts the box that is open, and is not what is tried here; the monkeys are
        for (const npc of scene.world.npcList.filter(
            each =>
                each?.exists &&
                each.combatLevel > 1 &&
                each.key !== 'rs:monkey' &&
                each.key !== 'rs:jogre' &&
                !each.key.includes('shaikahan'),
        )) {
            if (npc.position.x > 2700 && npc.position.x < 2960 && npc.position.y > 2880 && npc.position.y < 3230) {
                npc.despawn();
            }
        }
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'has the three houses shut and the statue not to be prayed at before it',
        async () => {
            await walker.go(2794, 3088, 2);
            journal.splice(0);
            await walker.use('Tribal Statue', 'Pray-at');
            expect(ticksOf(journal, 'line', 'You do not have permission to pray here.')).toHaveLength(1);
            await walker.go(2783, 3059, 1);
            await walker.use('Bamboo Door', 'Open', { near: { x: 2782, y: 3057 } });
            expect(ticksOf(journal, 'line', 'You do not have permission to enter here')).toHaveLength(1);
        },
        PLAY,
    );

    it(
        'begins with Timfraku, who thinks for four ticks and asks for his three sons',
        async () => {
            await toHut();
            journal.splice(0);
            const said = await walker.talk('Timfraku', [
                'I am a travelling explorer.',
                'Trufitus sent me.',
                'Your gratitude is all I deserve.',
                'Yes',
            ]);
            expect(said.join(' ')).toContain('Tamayu, Tinsay & Tiadeche');
            expect(await stage()).toBe(3);
            const [thinks] = ticksOf(journal, 'line', 'Timfraku appears to concentrate very deeply.');
            expect(ticksOf(journal, 'opens').find(tick => tick > thinks)).toBe(thinks + 4);
            expect((await walker.talk('Timfraku', ["I'll be back later."])).join(' ')).toContain('Welcome back, explorer.');
        },
        PLAY,
    );

    it(
        'has Lubufu send one off, take twenty karambwanji, and teach whoever asks often enough',
        async () => {
            await walker.climb('Climb-down');
            await walker.go(2793, 3021, 3);
            gives('rs:small_fishing_net');
            await walker.useNpc('Fishing spot', 'Net', { quiet: 20 });
            expect(walker.count(BAIT)).toBeGreaterThan(0);
            await walker.go(LUBUFU.x, LUBUFU.y, 1);
            expect((await walker.talk('Lubufu', ["I wasn't going anywhere..."])).join(' ')).toContain('Well then go away from here!');
            // The Karambwan can only be asked after once he has said that he fishes for them
            const said = await walker.talk('Lubufu', [
                'Talk about him...',
                'What do you do?',
                'What do you do with your Karambwan?',
                'Talk about him...',
                'What do you do?',
                'I could help collect the bait.',
                'You sound like you could do with the help.',
            ]);
            expect(said.join(' ')).toContain('You again! I thought I told you to go away!');
            expect(said.join(' ')).toContain('as soon as you have caught 20 Karambwanji.');
            // However many he caught, he brings six
            while (walker.count(BAIT) > 6) {
                walker.me.removeFirstItem(BAIT);
            }
            const caught = walker.count(BAIT);
            expect((await walker.talk('Lubufu')).join(' ')).toContain(`I still need ${20 - caught} more.`);
            gives(BAIT, 20 - caught + 5);
            await walker.useOn(BAIT, 'Lubufu', 'npc');
            expect(walker.count(BAIT)).toBe(5);

            const before = experience('fishing');
            const moves = watches('rs:lubufu');
            await walker.talk('Lubufu', ['What do you use to catch Karambwan?']);
            await walker.talk('Lubufu', ['What does Karambwan taste like?']);
            journal.splice(0);
            const taught = await walker.talk('Lubufu', ['What is a Karambwan?', 'Yes!']);
            expect(taught.join(' ')).toContain("My, you're keen aren't you?");
            const [thinks] = ticksOf(journal, 'line', 'Lubufu appears to think for a moment.');
            expect(moves).toEqual([{ tick: thinks, movement: Seq.thinks }]);
            expect(ticksOf(journal, 'opens').find(tick => tick > thinks)).toBe(thinks + 3);
            expect([experience('fishing') - before, walker.count(VESSEL)]).toEqual([1500, 1]);
        },
        PLAY,
    );

    it(
        'has him give another vessel to whoever has none about them, and his spot fished by his apprentice',
        async () => {
            await walker.combine(BAIT, VESSEL);
            expect([walker.count(VESSEL), walker.count(BAITED)]).toEqual([0, 1]);
            await walker.item(BAITED, 'Drop');
            const said = await walker.talk('Lubufu', ["Actually, I've lost my Karambwan vessel.", '... it floated away!']);
            expect(said.join(' ')).toContain('Lubufu hands you a Karambwan vessel.');
            await walker.take(BAITED);
            expect([walker.count(VESSEL), walker.count(BAITED)]).toEqual([1, 1]);
            journal.splice(0);
            await walker.useNpc('Fishing spot', 'Fish', { quiet: 9 });
            expect(ticksOf(journal, 'line', 'You lower the Karambwan vessel.')).toHaveLength(1);
            expect([walker.count(VESSEL), walker.count(BAITED)]).toEqual([2, 0]);
            await walker.combine(BAIT, VESSEL);
        },
        PLAY,
    );

    it(
        'has Tiadeche catch his first karambwan with the baited vessel, twelve ticks after the box has shut',
        async () => {
            await toTiadeche();
            const said = await walker.talk('Tiadeche', ['Is there anything I can do to help?']);
            expect(said.join(' ')).toContain('I will return only when I have caught a Karambwan.');
            const moves = watches('rs:unnamed_2483');
            journal.splice(0);
            const had = walker.count('rs:raw_karambwan');
            const offered = await walker.useOn(BAITED, 'Tiadeche', 'npc', { choices: ['Yes'], quiet: 14 });
            expect(offered.join(' ')).toContain('Tell him I have asked him to study it so that we may craft more of its type.');
            const [fishes] = ticksOf(journal, 'line', 'Tiadeche attempts to use the Karambwan vessel.');
            expect(moves[0]).toEqual({ tick: fishes + 2, movement: Seq.lowersPot });
            expect(ticksOf(journal, 'opens').find(tick => tick > fishes)).toBe(fishes + 12);
            expect([walker.count(BAITED), walker.count('rs:raw_karambwan') - had]).toEqual([0, 1]);
            expect(stateOf(walker.me).tiadeche).toBe(4);
        },
        PLAY,
    );

    it(
        "has a jogre's bones off a jogre, in their cave under the waterfall",
        async () => {
            const { x, y } = walker.at;
            walker.me.teleport(new Position(JOGRES.x, JOGRES.y, 0));
            await walker.step(4);
            // The fight itself is not what is tried here
            for (const jogre of scene.world.npcList.filter(npc => npc?.exists && npc.key === 'rs:jogre')) {
                setHitpoints(jogre, 1);
            }
            walker.me.skills.hitpoints.level = 99;
            await walker.fight('Jogre');
            await walker.take(Bones.raw);
            expect(walker.count(Bones.raw)).toBe(1);
            walker.me.teleport(new Position(x, y, 0));
            await walker.step(4);
        },
        PLAY,
    );

    it(
        'has the things made: sliced banana in rum, bones burnt, smothered and marinated, and the paste on a spear',
        async () => {
            for (const key of [
                'rs:banana',
                'rs:knife',
                'rs:karamjan_rum',
                'rs:pestle_and_mortar',
                'rs:tinderbox',
                'rs:logs',
                'rs:iron_spear',
            ]) {
                gives(key);
            }
            journal.splice(0);
            await walker.combine('rs:knife', 'rs:banana');
            expect(ticksOf(journal, 'sound', Sound.bananaSliced)).toEqual(ticksOf(journal, 'gesture', Seq.slices));
            expect(ticksOf(journal, 'sound', Sound.bananaSliced)).toHaveLength(1);
            await walker.combine('rs:sliced_banana', 'rs:karamjan_rum');
            expect([walker.count('rs:sliced_banana'), walker.count('rs:karamjan_rum:3164')]).toEqual([0, 1]);

            const lit = walker.at;
            await walker.combine('rs:tinderbox', Bones.raw, { quiet: 20 });
            const [burns] = ticksOf(journal, 'line', 'The fire catches and the bones begin to burn.');
            expect(burns).toBeGreaterThan(0);
            await walker.take(Bones.burnt);
            // Recorded: 44 ticks of fire; Lost City has 24 to 48 of them
            expect(now() - burns).toBeGreaterThanOrEqual(24);
            expect(now() - burns).toBeLessThanOrEqual(60);
            expect(walker.at).toEqual(expect.objectContaining({ x: lit.x, y: lit.y }));

            await walker.combine('rs:pestle_and_mortar', BAIT);
            await walker.combine('rs:karambwanji_paste', Bones.burnt);
            await walker.combine('rs:tinderbox', 'rs:logs', { quiet: 20 });
            await walker.useOn(Bones.burntInRawPaste, 'Fire', 'object');
            expect(ticksOf(journal, 'line', 'You marinate the burnt bones perfectly.')).toHaveLength(1);
            expect(walker.count(Bones.burntMarinated)).toBe(1);

            gives('rs:cooked_karambwan:3146');
            await walker.combine('rs:pestle_and_mortar', 'rs:cooked_karambwan:3146');
            await walker.combine('rs:karambwan_paste:3153', 'rs:iron_spear');
            expect([walker.count('rs:iron_spear'), walker.count('rs:iron_spear_kp')]).toEqual([0, 1]);
        },
        PLAY,
    );

    it(
        'has Tamayu take one along to a hunt that fails: six pictures, and twenty-five ticks away',
        async () => {
            await overTheLog(false);
            await walker.go(TAMAYU.x, TAMAYU.y, 3);
            expect((await walker.talk('Tamayu')).join(' ')).toContain('till I have slain the Shaikahan.');
            const pictures: number[] = [];
            const { camera } = walker.me;
            const moves = camera.moveTo.bind(camera);
            camera.moveTo = (...args) => {
                pictures.push(now());
                moves(...args);
            };
            const turns = jest.spyOn(walker.me, 'face');
            const said = await walker.talk('Tamayu', ['When will you succeed?', 'Yes'], 'Talk-to');
            const after = await walker.outcome([], 27);
            const words = [...said, ...after].join(' ');
            expect(words).toContain('Shaikhan is at present far too agile for me!');
            expect(words).toContain('it seems to be healing too quickly!');
            expect(pictures).toHaveLength(6);
            expect(pictures.map(tick => tick - pictures[0])).toEqual([0, 4, 8, 12, 16, 20]);
            expect(camera.active).toBe(false);
            expect(Math.abs(walker.at.x - TAMAYU.x)).toBeLessThan(12);
            // After the hunt they are turned to where he stands, once, and not kept looking at him
            expect(turns.mock.lastCall?.[0]).toBeInstanceOf(Position);
            turns.mockRestore();

            gives('rs:agility_potion_4');
            expect((await walker.useOn('rs:agility_potion_4', 'Tamayu', 'npc', { quiet: 6 })).join(' ')).toContain(
                'I feel agile enough to finally match the Shaikahan!',
            );
            await walker.useOn('rs:iron_spear_kp', 'Tamayu', 'npc');

            pictures.splice(0);
            journal.splice(0);
            await walker.talk('Tamayu', ['Take me on your next hunt for the Shaikahan.']);
            await walker.outcome([], 40);
            // One to five of the fight, three ticks apart, and the end
            const [end] = pictures.slice(-1);
            expect(pictures.length).toBeGreaterThanOrEqual(2);
            expect(pictures.length).toBeLessThanOrEqual(6);
            expect(pictures.slice(1).map((tick, nth) => tick - pictures[nth])).toEqual(pictures.slice(1).map(() => 3));
            expect(ticksOf(journal, 'jingle', JINGLES.tamayu)).toEqual([end + 9]);
            // The blow one leaves in is heard, and of the first pair nothing after it: only the four thrusts of the end, and the beast's death
            const heardFrom = (sound: number) => ticksOf(journal, 'sound', sound).filter(tick => tick > end);
            expect(ticksOf(journal, 'sound', Sound.spear).concat(ticksOf(journal, 'sound', Sound.beastStrikes))).toContain(end);
            expect([Sound.spear, Sound.beastHit, Sound.beastDies, Sound.beastStrikes].map(heardFrom)).toEqual([
                [end + 3, end + 6, end + 9, end + 12],
                [end + 3, end + 6, end + 9],
                [end + 12],
                [],
            ]);
            expect(stateOf(walker.me).tamayu).toBe(4);
            expect([walker.at.x, walker.at.y]).toEqual([2848, 3040]);
        },
        PLAY,
    );

    it(
        'has a monkey dodge whoever strikes at it by hand, and an arrow kill it; Tamayu skins it',
        async () => {
            await walker.talk('Tamayu');
            journal.splice(0);
            await atMonkey(async () => {
                await walker.useNpc('Monkey', 'Attack', { quiet: 8 });
                if (!ticksOf(journal, 'line', 'The monkey deftly avoids your melee attack!').length) {
                    const to = await walker.seen('Monkey', 'npc');
                    throw new Error(`Nothing came of it at ${JSON.stringify([walker.at, to?.at])}: ${walker.chat.slice(-3).join(' / ')}`);
                }
            });
            expect(ticksOf(journal, 'line', 'The monkey deftly avoids your melee attack!')).toHaveLength(1);
            gives('rs:shortbow');
            gives('rs:bronze_arrow', 60);
            await walker.item('rs:shortbow', 'Wield');
            await walker.item('rs:bronze_arrow', 'Wield');
            await atMonkey(() => walker.fight('Monkey'));
            await walker.take('rs:monkey_corpse');
            await walker.go(TAMAYU.x, TAMAYU.y, 4);
            const said = await walker.useOn('rs:monkey_corpse', 'Tamayu', 'npc', { quiet: 6 });
            expect(said.join(' ')).toContain('Tamayu hands you some monkey skin and bones.');
            expect([walker.count('rs:monkey_skin'), walker.count('rs:bones_monkey_normal')]).toEqual([1, 1]);
            gives('rs:seaweed');
            await walker.combine('rs:seaweed', 'rs:monkey_skin');
            expect(walker.count('rs:seaweed_sandwich')).toBe(1);
        },
        PLAY,
    );

    it(
        'has Tinsay drink, eat, and be sorry for it, and then write down how a vessel is made',
        async () => {
            // Whoever falls from the bridge swims ashore this side of the rocks, and sets out again
            for (let tries = 0; Math.abs(walker.at.x - 2768) > 3 || Math.abs(walker.at.y - 2977) > 3; tries++) {
                await walker.go(2795, 2982, 2);
                await overTheRocks(({ x }) => x < 2792);
                await walker.go(2768, 2977, 3).catch(error => {
                    if (tries === 5 || !walker.chat.some(line => line.startsWith('Though you nearly drowned'))) {
                        throw error;
                    }
                });
            }
            const moves = watches('rs:unnamed_2485');
            const said = await walker.talk('Tinsay', [], 'Talk-to');
            expect(said.join(' ')).toContain("But that's in the village!");
            expect(said.join(' ')).toContain('I think I need banana in Karamjan rum.');
            await walker.talk('Tinsay', ['Yes.']);
            expect((await walker.talk('Tinsay', ['Yes.'])).join(' ')).toContain('Marinated in Karambwanji!');
            journal.splice(0);
            const eaten = await walker.useOn(Bones.burntMarinated, 'Tinsay', 'npc', { quiet: 12 });
            expect(eaten.join(' ')).toContain('He will not be pleased with me...');
            expect(moves.map(({ movement }) => movement)).toEqual([Seq.drinksRum, Seq.eats, Seq.eats, Seq.wretches]);
            const [bite, wretch] = moves.slice(-2).map(({ tick }) => tick);
            expect(wretch - bite).toBe(2);
            expect(ticksOf(journal, 'jingle', JINGLES.tinsay)).toEqual([bite]);
            expect(ticksOf(journal, 'opens').find(tick => tick > bite)).toBe(bite + 9);

            await walker.useOn(VESSEL, 'Tinsay', 'npc', { quiet: 6 });
            expect([walker.count(VESSEL), walker.count('rs:crafting_manual')]).toEqual([0, 1]);
            walker.chat.splice(0);
            const isAshore = await walker.go(2791, 2979, 1).then(
                () => false,
                error => {
                    if (!walker.chat.some(line => line.startsWith('Though you nearly drowned'))) {
                        throw error;
                    }
                    return true;
                },
            );
            if (!isAshore) {
                await overTheRocks(({ x }) => x > 2794);
            }
        },
        PLAY,
    );

    it(
        'ends with the manual, their father, two thousand coins and the scroll',
        async () => {
            await toTiadeche();
            journal.splice(0);
            expect((await walker.talk('Tiadeche')).join(' ')).toContain('You hand over the crafting manual to Tiadeche.');
            expect(ticksOf(journal, 'jingle', JINGLES.tiadeche)).toHaveLength(1);
            expect(await stage()).toBe(4);
            await overTheLog(false);
            await toHut();
            const [coins, points] = [walker.count('rs:coins'), walker.me.getQuestPoints()];
            const said = await walker.talk('Timfraku', ['Oh it was nothing really.']);
            expect(said.join(' ')).toContain('Explorer, please accept my eternal gratitude!');
            expect([walker.count('rs:coins') - coins, walker.me.getQuestPoints() - points, await stage()]).toEqual([2000, 2, 6]);
            expect(ticksOf(journal, 'opens', SCROLL)).toHaveLength(1);
            expect(ticksOf(journal, 'jingle', JINGLES.done)).toHaveLength(1);
            expect((await walker.screen()).join(' ')).toContain("You have completed the 'Tai Bwo Wannai Trio' Quest!");
            await walker.closeScreen();
            expect((await walker.outcome(['Ok, thanks.'], 6)).join(' ')).toContain('I think they have something for you.');
        },
        PLAY,
    );

    it(
        'has each son at home in his house give what he owes, once, and the statue mended',
        async () => {
            await walker.climb('Climb-down');
            const [attack, strength, cooking, fishing] = (['attack', 'strength', 'cooking', 'fishing'] as const).map(experience);
            await walker.go(2801, 3055, 2);
            expect((await walker.talk('Tamayu')).join(' ')).toContain('Tamayu hands you some kind of spear.');
            await walker.outcome([], 6);
            expect(walker.count('rs:rune_spear_kp')).toBe(1);
            await walker.go(2790, 3055, 2);
            await walker.talk('Tinsay');
            await walker.outcome([], 6);
            await walker.go(2781, 3056, 2);
            expect((await walker.talk('Tiadeche')).join(' ')).toContain('You gain knowledge of how to properly cook Karambwan.');
            await walker.outcome([], 6);
            expect([
                experience('attack') - attack,
                experience('strength') - strength,
                experience('cooking') - cooking,
                experience('fishing') - fishing,
            ]).toEqual([2500, 2500, 5000, 5000]);
            journal.splice(0);
            await walker.useNpc('Tiadeche', 'Trade');
            expect(ticksOf(journal, 'opens', SHOP)).toHaveLength(1);
            await walker.closeScreen();
            await walker.go(2794, 3088, 2);
            await walker.use('Tribal Statue', 'Pray-at');
            expect(ticksOf(journal, 'line', 'You do not have permission')).toEqual([]);
        },
        PLAY,
    );

    it(
        'has Lubufu bitter, and his spot barred to who betrayed him',
        async () => {
            await walker.go(LUBUFU.x, LUBUFU.y, 1);
            expect((await walker.talk('Lubufu')).join(' ')).toContain('You deceived me you confoundering dolt!');
            const said = await walker.useNpc('Fishing spot', 'Fish');
            expect(said.join(' ')).toContain("Don't you dare touch my fishing spot!");
        },
        PLAY,
    );
});
