import { findNpc, soundId } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { ROUND, THROWS_AT } from '@plugins/quests/skippy-and-the-mogres/round';
import { QUEST_ID, SKIPPY, Stage, stageOf } from '@plugins/quests/skippy-and-the-mogres/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { SentToPlayer } from './util/sent';
import { Walker } from './util/walker/walker';

/** Skippy and the Mogres from the first bottle to the last word, by the ticks of OSRS recording 3299 where it has them. */
describe('Skippy and the Mogres', () => {
    const PLAY = 240_000;
    const CONTINUE = 'Click here to continue';
    const SKIPPYS_VARP = 597;
    const BOTTLE = 49;
    /** His tale is some 25 boxes, each up to three ticks. */
    const MOST_TICKS = 150;
    const BY_HIM = { x: 2979, y: 3198 };
    const Sound = {
        throws: 'rs:sound/skippy_throwglass_throw',
        smashes: 'rs:sound/skippy_throwglass_impact',
        bucket: 'rs:sound/skippy_bucket',
    } as const;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let skippy: Npc;
    let sent: SentToPlayer;
    /** Sounds from a place, with the tick each was sent in. */
    const heard: { tick: number; id: number; at: string; radius: number; delay: number }[] = [];

    const tick = () => scene.world.currentTick;
    const at = ({ position: { x, y } }: { position: { x: number; y: number } }) => `${x},${y}`;
    const state = async () => (await player.varp(SKIPPYS_VARP)).value & 7;
    const count = (key: string) => walker.me.inventory.amount(gameId(key));
    const carries = (...keys: string[]) => {
        walker.me.inventory.clear();
        keys.forEach(key => walker.me.inventory.add({ itemId: gameId(key), amount: 1 }));
    };
    const box = async () => {
        const { widgets } = await player.interfaces();
        return [...(widgets.dialogue ?? []), ...(widgets.chatbox ?? [])]
            .filter(({ visible, text }) => visible && text)
            .sort((one, other) => one.y - other.y || one.x - other.x) as { text: string; ref: string }[];
    };
    let drawn = '';
    /** The box once the client has it to click on, which is the tick after it came: nothing before that. */
    const standing = async () => {
        const shown = await box();
        const text = shown.map(each => each.text).join(' ');
        const stood = text === drawn;
        drawn = text;
        return stood ? shown : [];
    };
    const press = async (ref: string) => {
        await player.click(ref);
        drawn = '';
    };
    const shut = async () => {
        walker.me.interfaceState.closeAllSlots();
        drawn = '';
        await walker.step(2);
        walker.chat.splice(0);
    };
    const click = async (option: string) => {
        drawn = '';
        await clickInView(player, time, `npc:${skippy.worldIndex}`, option);
    };
    /** Clicks a box away that can be, and lets a tick pass. */
    const readOn = async (shown: { text: string; ref: string }[]) => {
        const next = shown.find(({ text }) => text === CONTINUE);
        if (next) {
            await press(next.ref);
        }
        await walker.step();
    };
    /** Through the lines until this one is offered or said, which is left standing. */
    const until = async (text: string) => {
        for (let n = 0; n < MOST_TICKS; n++) {
            const shown = await standing();
            // A choice or a button by itself, and what is said over however many lines
            const said = shown.map(each => each.text).join(' ');
            const found = shown.find(each => each.text === text) ?? (said.includes(text) ? shown[0] : undefined);
            if (found) {
                return found;
            }
            await readOn(shown);
        }
        throw new Error(`"${text}" never came, but: ${(await box()).map(each => each.text).join(' / ') || 'no box'}`);
    };
    /** Through the lines until he drinks, stopping in the very tick his box comes: it is up for four. */
    const untilHeDrinks = async () => {
        const isUp = async () => (await box()).some(({ text }) => text.includes('Skippy drinks the tea'));
        for (let n = 0; n < MOST_TICKS && !(await isUp()); n++) {
            await readOn(await standing());
        }
        expect(await isUp()).toBe(true);
    };
    /** Until his next step is one of the round's that `fits`. */
    const waitsFor = async (fits: () => boolean) => {
        for (let n = 0; n < 40 && !fits(); n++) {
            await walker.step();
        }
        expect(fits()).toBe(true);
    };
    /** Each test's own beginning, whatever the last one left: beside him, as far with him as this, and carrying these. */
    const comes = async (stage: number, ...items: string[]) => {
        await shut();
        const quest = walker.me.getQuest(QUEST_ID);
        quest.complete = false;
        walker.me.setQuestProgress(QUEST_ID, stage);
        carries(...items);
        walker.me.teleport(new Position(BY_HIM.x, BY_HIM.y));
        await walker.step(3);
    };
    const chooses = async (option: string) => press((await until(option)).ref);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2795, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: BY_HIM, skills: { hitpoints: 99, slayer: 80 } });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        await walker.step(2);
        skippy = scene.world.npcList.find(npc => npc?.exists && npc.key === SKIPPY)!;
        sent = new SentToPlayer(walker.me, scene.world);
        const { outgoingPackets } = walker.me;
        const play = outgoingPackets.playSoundAtPosition.bind(outgoingPackets);
        outgoingPackets.playSoundAtPosition = (id, x, y, plays, radius = 5, delay = 0) => {
            heard.push({ tick: tick(), id, at: `${x},${y}`, radius, delay });
            play(id, x, y, plays, radius, delay);
        };
    }, PLAY);

    afterAll(async () => {
        await scene.destroy();
    });

    it(
        'walks his round for ever, and throws a bottle every 31 ticks as he stands',
        async () => {
            const tiles: string[] = [];
            for (let n = 0; n < 3 * ROUND.length; n++) {
                await walker.step();
                tiles.push(at(skippy));
            }
            let where = '';
            const round = ROUND.map(tile => {
                where = tile?.join() ?? where;
                return where;
            });
            const begins = tiles.findIndex((_, n) => round.every((tile, step) => tiles[n + step] === tile));
            expect(begins).toBeGreaterThanOrEqual(0);
            expect(tiles.slice(begins + ROUND.length, begins + 2 * ROUND.length)).toEqual(round);

            const bottles = sent.projectiles.filter(({ id }) => id === BOTTLE);
            expect(bottles).toHaveLength(3);
            expect(bottles.slice(1).map((bottle, n) => bottle.tick - bottles[n].tick)).toEqual([31, 31]);
            expect(bottles[0]).toMatchObject({ from: { x: 2976, y: 3196 }, to: { x: 2981, y: 3190 }, flight: 76, slope: 15, offset: 11 });
            const [thrown, smashed] = [Sound.throws, Sound.smashes].map(sound => heard.filter(({ id }) => id === soundId(sound)));
            expect(thrown.slice(0, 2)).toMatchObject(
                bottles.slice(0, 2).map(bottle => ({ tick: bottle.tick, at: '2976,3196', radius: 5 })),
            );
            expect(smashed.slice(0, 2)).toMatchObject(
                bottles.slice(0, 2).map(bottle => ({ tick: bottle.tick + 3, at: '2981,3190', radius: 10 })),
            );
        },
        PLAY,
    );

    it(
        'tells his tale to whoever asks, and walks on under it',
        async () => {
            await comes(Stage.drunk);
            const from = at(skippy);
            await click('Talk-To');
            await chooses('Who are (Dramatic pause) THEY?');
            await until(`Mudskippers!`);
            expect(at(skippy)).not.toBe(from);
            await until("It's the extra sheep tranquilizers that gives it that added kick!");
            await shut();
            expect(await state()).toBe(0);
        },
        PLAY,
    );

    it(
        'is not to be sobered up without water, nor while he walks',
        async () => {
            await comes(Stage.drunk);
            await click('Sober-Up');
            await until('You know, I could shock him out of it if I could find some cold water...');
            await shut();

            carries('rs:bucket_of_water');
            await click('Sober-Up');
            const { ref } = await until('Throw the water!');
            await waitsFor(
                () => at(skippy).endsWith(',3195') && Number(at(skippy).slice(0, 4)) > 2977 && Number(at(skippy).slice(0, 4)) < 2982,
            );
            await press(ref);
            await walker.step(2);
            expect(walker.chat.splice(0)).toEqual(['He seems to be moving too fast, try again when he has stumbled to a halt.']);
            expect([count('rs:bucket_of_water'), await state()]).toEqual([1, 0]);
        },
        PLAY,
    );

    it(
        'is drenched as he stands: his state, the splash and its sound in one tick, and his breath back two later',
        async () => {
            const splashes: { tick: number; graphic: unknown }[] = [];
            const swings: { tick: number; animation: unknown }[] = [];
            jest.spyOn(skippy, 'playGraphics').mockImplementation(graphic => {
                splashes.push({ tick: tick(), graphic });
                skippy.updateFlags.graphics = typeof graphic === 'number' ? { id: graphic, delay: 0, height: 120 } : graphic;
            });
            const { me } = walker;
            const swing = me.playAnimation.bind(me);
            me.playAnimation = animation => {
                swings.push({ tick: tick(), animation });
                swing(animation);
            };
            await comes(Stage.drunk, 'rs:bucket_of_water');
            await click('Sober-Up');
            const { ref } = await until('Throw the water!');
            // The first of the five ticks in which he stands
            const stands = ROUND[THROWS_AT - 3]!.join();
            await waitsFor(() => at(skippy) === stands);
            await walker.step();
            await press(ref);
            await until('What?');
            await press((await until(CONTINUE)).ref);
            await waitsFor(() => stageOf(walker.me) === Stage.damp);
            await walker.step();
            expect(await state()).toBe(1);
            const [{ tick: drenched, graphic }] = splashes.filter(each => (each.graphic as { id: number }).id === 456);
            expect(graphic).toEqual({ id: 456, height: 50, delay: 3 });
            expect(swings.filter(({ animation }) => (animation as { id: number }).id === 2771)).toEqual([
                { tick: drenched, animation: { id: 2771, delay: 2 } },
            ]);
            expect(heard.filter(({ id }) => id === soundId(Sound.bucket))).toMatchObject([{ tick: drenched, radius: 10, delay: 30 }]);
            await until(`Ahhhhhhhhhhgh! That's cold! Are you trying to kill me?`);
            expect(sent.strings.find(({ text }) => text.startsWith('Ahhhhhhhhhhgh! That'))!.tick - drenched).toBe(2);
            expect([count('rs:bucket_of_water'), count('rs:bucket')]).toEqual([0, 1]);
            jest.restoreAllMocks();
            await until(`What's your problem? You're all clean now.`);
            await shut();
        },
        PLAY,
    );

    it(
        'waits for his tea, drinks it, and has a hangover four ticks later',
        async () => {
            await comes(Stage.damp);
            await click('Talk-To');
            await until(`Well, I'm still wet, still cold and still waiting on that nettle tea.`);
            await shut();

            carries('rs:nettle_tea');
            await walker.item('rs:nettle_tea', 'Use');
            await click('Use');
            await until(`Excellent! I was thinking I was going to freeze out here!`);
            // His box stands four ticks with nothing to click, the tea in it and still in the pack
            await untilHeDrinks();
            expect((await box()).some(({ text }) => text === CONTINUE)).toBe(false);
            expect([await state(), count('rs:nettle_tea')]).toEqual([1, 1]);
            const said = (text: string) => sent.strings.find(each => each.text.includes(text))?.tick;
            for (let n = 0; n < 6 && said('Ohhhhh...') === undefined; n++) {
                await walker.step();
            }
            expect(said('Ohhhhh...')! - said('Skippy drinks the tea')!).toBe(4);
            // Bowl and all
            expect([await state(), count('rs:nettle_tea'), count('rs:bowl')]).toEqual([2, 0, 0]);
            await until('Grind the chocolate with a mortar and pestle.');
            await until('The end, and we all live happily ever after. Got it?');
            await shut();
        },
        PLAY,
    );

    it(
        'tells the cure again, and why they call him so',
        async () => {
            await comes(Stage.hungover);
            await click('Talk-To');
            await chooses('How do I make that hangover cure again?');
            await until('Grind the chocolate with a pestle and mortar.');
            await until('Hey! I remember it now, ok! See you in a bit.');
            await shut();
            await click('Talk-To');
            await chooses(`Why do they call you 'Skippy'?`);
            await until('raving about mudskippers.');
            await shut();
        },
        PLAY,
    );

    it(
        'is sober with the cure, remembers the mogre, and that is all: no scroll and no jingle',
        async () => {
            await comes(Stage.hungover, 'rs:hangover_cure');
            const jingles = sent.jingles.length;
            await click('Talk-To');
            await until('Gimme!');
            expect([await state(), count('rs:hangover_cure'), stageOf(walker.me)]).toEqual([3, 0, 'complete']);
            await until('A Mogre!');
            await until(`Thanks. I'll be careful.`);
            await shut();
            expect(sent.jingles).toHaveLength(jingles);
            expect(walker.me.interfaceState.screenWidget).toBeNull();
        },
        PLAY,
    );

    it(
        'goes on as before afterwards, and takes his boot',
        async () => {
            await comes(Stage.hungover);
            walker.me.setQuestProgress(QUEST_ID, 'complete');
            await walker.step(2);
            await click('Talk-To');
            await until('Weirdo...');
            await shut();
            carries('rs:bucket_of_water', 'rs:forlorn_boot');
            await click('Sober-Up');
            await until(`I think he's sober enough. And I don't want to use another bucket of water.`);
            await shut();
            await walker.item('rs:forlorn_boot', 'Use');
            await click('Use');
            await until('Thanks! Now I have two right boots!');
            await shut();
            expect([count('rs:forlorn_boot'), count('rs:bucket_of_water')]).toEqual([0, 1]);
            const bottles = sent.projectiles.filter(({ id }) => id === BOTTLE);
            expect(new Set(bottles.slice(1).map((bottle, n) => bottle.tick - bottles[n].tick))).toEqual(new Set([31]));
        },
        PLAY,
    );

    it(
        'and nobody who has not heard him out throws an explosive at a fishing spot',
        async () => {
            await comes(Stage.drunk, 'rs:fishing_explosive:6664');
            walker.me.teleport(new Position(2986, 3115));
            await walker.step(4);
            await walker.useOn('rs:fishing_explosive:6664', 10087, 'object', { near: { x: 2982, y: 3113 } });
            expect(count('rs:fishing_explosive:6664')).toBe(1);
            expect(sent.strings.some(({ text }) => text.startsWith('Sinister as that fishing spot is'))).toBe(true);
            expect(scene.world.npcList.some(npc => npc?.exists && npc.id === findNpc('rs:mogre').gameId)).toBe(false);
        },
        PLAY,
    );

    it(
        'has not had his tea from whoever leaves the world while he drinks',
        async () => {
            await comes(Stage.damp, 'rs:nettle_tea');
            await click('Talk-To');
            await untilHeDrinks();
            await scene.relog(time);
            await walker.step(6);
            expect([stageOf(walker.me), count('rs:nettle_tea')]).toEqual([Stage.damp, 1]);
        },
        PLAY,
    );
});
