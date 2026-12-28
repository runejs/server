import { gameId } from '@engine/config/item-keys';
import { turnClock } from '@engine/world/actor/tick-queue';
import { Position } from '@engine/world/position';
import { WORDS, stageOf, stateOf } from '@plugins/quests/shadow-of-the-storm/stages';
import { stateOf as golemStateOf, update as updateGolem } from '@plugins/quests/the-golem/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/**
 * Shadow of the Storm by clicks: Al Kharid, Uzer, the throne room below, and back again and again. What must be so is
 * plans/server/review/storm-should-be-so.md, made from two recordings of the whole quest (OSRS 572 and 3333) before it was built; the ticks
 * and the cameras are theirs.
 */
describe('Shadow of the Storm', () => {
    const PLAY = 1_800_000;
    const REEN = { x: 3271, y: 3158 };
    const UZER = { x: 3487, y: 3092 };
    const FIRST_PLACE = { x: 2718, y: 4902 };
    const SECOND_PLACE = { x: 2720, y: 4903 };
    const SIGIL = 'rs:demonic_sigil';
    const MOULD = 'rs:demonic_sigil_mould';
    const SILVERLIGHT = 'rs:silverlight';
    const BLACK = 'rs:silverlight:6745';
    const BOOK = 'rs:demonic_tome';
    const Jingle = { throneRoom: 91, done: 152 };
    const Sound = { circle: 1313, demonComes: 1312, boom: 1487, portal: 1311, storm: 1314, tanya: 436, ghosts: 438 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];
    /** Every camera packet with the tick it is sent in. */
    let cameras: { tick: number; kind: 'move' | 'look'; at: [number, number, number]; base: number }[];

    const now = (): number => walker.me.tickQueue.currentTick + (turnClock.inProgress ? 0 : 1);
    const stage = (): number => stageOf(walker.me);
    /** A part of the quest's varp, as the client has it. */
    const part = async (from: number, bits: number) => ((await player.varp(602)).value >>> from) & ((1 << bits) - 1);
    const gives = (...keys: string[]): void => keys.forEach(key => walker.me.giveItem({ itemId: gameId(key), amount: 1 }));
    const words = (backwards: boolean): string[] => {
        const inBook = stateOf(walker.me).words.map(place => WORDS[place]);
        return backwards ? [...inBook].reverse() : inBook;
    };
    const goesTo = async ({ x, y }: { x: number; y: number }, level = 0) => {
        walker.me.teleport(new Position(x, y, level));
        await walker.step(4);
    };
    /** The temple's stairs, the door Dave guards and the room's portal are each out of sight of the next: on foot between them, as a player. */
    const goesDown = async () => {
        await walker.go(3491, 3091, 1);
        await walker.climb('Climb-down');
    };
    const goesUp = async () => {
        await walker.go(2721, 4887, 1);
        await walker.climb('Climb-up');
    };
    /** From the portal those at the far end, who stroll about, are out of the client's sight. */
    const goesUpTheRoom = () => walker.go(2720, 4893, 1);
    const goesIn = async () => {
        await walker.go(2721, 4909, 1);
        await walker.use(/door|portal/i, 'Enter', { near: { x: 2720, y: 4912 } });
        // Up to where they are all in sight, unless he has turned one away
        if (walker.at.level === 2) {
            await goesUpTheRoom();
        }
    };
    const goesOut = async () => {
        await walker.go(2720, 4886, 1);
        await walker.use('Portal', 'Enter');
    };
    const chants = async (order: string[], quiet = 6): Promise<string[]> => {
        await walker.item(SIGIL, 'Chant');
        // Nothing holds the player at the menu, which comes in the tick after and is drawn in the next
        await waitsUntil(() => !!walker.me.interfaceState.widgetOpen('chatbox'), 6);
        await walker.step();
        return walker.outcome([...order], quiet);
    };
    const said = (lines: string[]): string => lines.join(' / ');
    /** The ticks in which the magic circle is put down and taken away, from now on. */
    const watchesCircle = (): number[] => {
        const seen: number[] = [];
        const { instance } = walker.me;
        for (const name of ['spawnGameObject', 'despawnGameObject'] as const) {
            const method = instance[name].bind(instance);
            instance[name] = (object: Parameters<typeof method>[0]) => {
                if (object.objectId === 10252) {
                    seen.push(now());
                }
                return method(object);
            };
        }
        return seen;
    };
    const waitsUntil = async (isSo: () => boolean, ticks = 60) => {
        for (let tick = 0; tick < ticks && !isSo(); tick++) {
            await walker.step();
        }
        expect(isSo()).toBe(true);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 602, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { ...REEN, level: 0 },
            skills: { attack: 80, strength: 80, defence: 80, hitpoints: 99, crafting: 40 },
            quests: { 'rs:the_golem': 'complete', 'rs:demon_slayer': 'complete' },
            settings: { runEnabled: true, autoRetaliateEnabled: true },
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        updateGolem(walker.me, { clay: 4 });
        journal = keepJournal(walker.me);
        cameras = [];
        const { camera } = walker.me;
        for (const [kind, name] of [
            ['move', 'moveTo'],
            ['look', 'lookAt'],
        ] as const) {
            const method = camera[name].bind(camera);
            camera[name] = (target, speed) => {
                cameras.push({ tick: now(), kind, at: [target.x, target.y, target.height], base: speed?.base ?? 0 });
                method(target, speed);
            };
        }
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'begins with Father Reen, who has found the sword',
        async () => {
            const talk = await walker.talk('Father Reen', ["That's me!"]);
            expect(said(talk)).toContain('Now, do you recognise this sword?');
            expect(said(talk)).toContain('Reen hands you a shining silver sword.');
            expect(said(talk)).toContain('You should go to Uzer and find Badden at once.');
            expect([stage(), walker.count(SILVERLIGHT), await part(28, 2)]).toEqual([10, 1, 1]);
            expect(said(await walker.talk('Father Reen'))).toContain('Did you go to Uzer to see Badden?');
        },
        PLAY,
    );

    it(
        'has Father Badden send one among the wizards, by way of the golem',
        async () => {
            await goesTo(UZER);
            expect(said(await walker.talk(/clay golem/i, ['Why does Badden hate you?']))).toContain("'Get ye away, foul construct!'");
            const talk = await walker.talk('Father Badden', [
                'Reen sent me.',
                'Tell me more about Denath.',
                'Why has he come to Uzer?',
                'Foul construct? Do you mean the golem?',
                'Tell me more about Agrith-Naar.',
                'So what do you want me to do?',
                "I'd never take part in a demonic ritual!",
            ]);
            expect(said(talk)).toContain('Denath must have heard that the portal here was open and decided to make his move!');
            expect(said(talk)).toContain("You'll have to find some way to convince them you're one of them.");
            expect(stage()).toBe(20);
        },
        PLAY,
    );

    it(
        'has Evil Dave turn away whoever does not look evil, and whoever has a shining sword',
        async () => {
            await goesDown();
            await walker.go(2721, 4907, 1);
            const joins = ['I want to join your group.', "I'm evil!"];
            expect(said(await walker.talk('Evil Dave', [...joins]))).toContain("You don't look evil.");
            await goesIn();
            expect(walker.at.level).toBe(0);
            for (const key of ['rs:black_robe', 'rs:black_wizard_hat']) {
                gives(key);
                await walker.item(key, 'Wear');
                await walker.step(2);
            }
            expect(said(await walker.talk('Evil Dave', [...joins]))).toContain("It's far too shiny to be evil.");
            gives('rs:black_mushroom');
            expect(said(await walker.combine('rs:black_mushroom', SILVERLIGHT))).toContain('it stains the blade black.');
            expect([walker.count(SILVERLIGHT), walker.count(BLACK), stage()]).toEqual([0, 1, 20]);
        },
        PLAY,
    );

    it(
        'has him take one through: the camera goes round the room for thirty-five ticks, and Denath teaches five words',
        async () => {
            journal.splice(0);
            cameras.splice(0);
            const talk = await walker.talk('Evil Dave', ['I want to join your group.', "I'm evil!", 'What do I have to do?']);
            const [jingle] = ticksOf(journal, 'jingle', Jingle.throneRoom);
            expect(jingle).toBeGreaterThan(0);
            expect(cameras.map(({ tick, kind, at }) => [tick - jingle, kind, ...at])).toEqual([
                [1, 'move', 2715, 4883, 375],
                [1, 'look', 2720, 4884, 350],
                [7, 'look', 2720, 4892, 375],
                [12, 'move', 2720, 4881, 300],
                [12, 'look', 2720, 4884, 150],
                [12, 'move', 2720, 4891, 1000],
                [12, 'look', 2720, 4911, 150],
                [23, 'move', 2712, 4902, 600],
                [23, 'look', 2720, 4902, 150],
                [29, 'move', 2718, 4917, 325],
                [29, 'look', 2720, 4912, 150],
                [29, 'move', 2718, 4917, 325],
                expect.arrayContaining(['move', 2718, 4909, 325]),
            ]);
            expect(said(talk)).toContain('Master! This person wants to join us!');
            expect(said(talk)).toContain(`It is ${words(true).join(' ')}.`);
            expect(new Set(stateOf(walker.me).words).size).toBe(5);
            expect([stage(), walker.at.level, walker.me.instance === scene.world.globalInstance]).toEqual([40, 2, false]);
            // Badden has been in Uzer from the first; Reen has followed him
            expect([await part(28, 2), await part(30, 2)]).toEqual([1, 1]);
        },
        PLAY,
    );

    it(
        'has Jennifer give the mould, once, and Matthew tell of Josef',
        async () => {
            await goesUpTheRoom();
            expect(said(await walker.talk('Jennifer', ['Do you have the demonic sigil mould?']))).toContain("So that's all you want.");
            expect(walker.count(MOULD)).toBe(1);
            expect(said(await walker.talk('Jennifer', ['Do you have the demonic sigil mould?']))).toContain('I already gave that to you!');
            expect(said(await walker.talk('Tanya', ['Oh?']))).toContain("Patrick Look, we've told you not to do that.");
            expect(said(await walker.talk('Matthew', ['Do you know what happened to Josef?']))).toContain(
                'Josef must have hidden the book',
            );
            expect(stage()).toBe(50);
        },
        PLAY,
    );

    it(
        'has the golem tell of a kiln, and the book in the one of the four he means',
        async () => {
            await goesOut();
            expect([walker.at.x, walker.at.y, walker.at.level]).toEqual([2721, 4911, 0]);
            await goesUp();
            await walker.talk(/clay golem/i, ['Did you see anything happen last night?']);
            expect(stage()).toBe(60);
            const kilns = [
                [3467, 3123],
                [3478, 3082],
                [3472, 3092],
                [3500, 3084],
            ];
            const { kiln } = stateOf(walker.me);
            const wrong = (kiln + 1) % kilns.length;
            const looksIn = async ([x, y]: number[]) => {
                await walker.go(x, y, 4);
                return walker.use(/kiln/i, 'Look-in', { near: { x, y } });
            };
            expect(said(await looksIn(kilns[wrong]))).toContain('sand and fragments of ancient golems.');
            expect(said(await looksIn(kilns[kiln]))).toContain('You find a book in the kiln.');
            expect(walker.count(BOOK)).toBe(1);
            await walker.item(BOOK, 'Read');
            await walker.step(2);
            expect(said(await walker.screen())).toContain('The Confession of Ellemar');
            await walker.closeScreen();
        },
        PLAY,
    );

    it(
        'has Denath call them sixteen ticks after the book is read, and everybody in the circle fourteen ticks on',
        async () => {
            // The casting of it has a scene of its own
            gives(SIGIL);
            await goesDown();
            await goesIn();
            const isStage: Record<number, number> = {};
            const notes = async (reached: number) => {
                await waitsUntil(() => stage() >= reached);
                isStage[reached] ??= now();
            };
            const talk = walker.talk('Matthew');
            await talk;
            await notes(70);
            await notes(80);
            await walker.outcome([], 2);
            const room = scene.world.findNpcsByInstance(walker.me.instance.instanceId);
            const denath = room.find(({ name }) => name === 'Denath')!;
            const cries: string[] = [];
            const says = denath.say.bind(denath);
            denath.say = words => {
                cries.push(words);
                return says(words);
            };
            await waitsUntil(() => cries.length === 1);
            expect(cries).toEqual(['Harness, please take your place in the circle!']);
            await walker.go(FIRST_PLACE.x, FIRST_PLACE.y);
            await waitsUntil(() => cries.length === 2);
            expect(cries[1]).toBe('Harness will lead us in the incantation.');
            const where = Object.fromEntries(room.map(npc => [npc.name, [npc.position.x, npc.position.y]]));
            expect(where).toEqual({
                Denath: [2720, 4903],
                Matthew: [2722, 4902],
                Jennifer: [2723, 4900],
                Eric: [2722, 4898],
                'Evil Dave': [2720, 4897],
                Tanya: [2718, 4898],
                Patrick: [2717, 4900],
            });
        },
        PLAY,
    );

    it(
        'has the words said again if they were wrong, and Denath go home if they were right',
        async () => {
            expect(said(await chants(words(false)))).toContain('You fool! Do it again, and get it right!');
            expect([stage(), walker.me.camera.active]).toEqual([80, false]);
            cameras.splice(0);
            journal.splice(0);
            const drawn = watchesCircle();
            const talk = await chants(words(true), 14);
            for (const line of [
                'A magic circle appears in the floor...',
                'Jennifer Oh my gods!',
                'Eric He disappeared!',
                "Patrick Where'd he go?",
                'BOOM!',
                "Tanya Look! The portal's closing!",
                "Evil Dave I'm getting out of here!",
                "Quick, Harness, you've got to get those three to come back!",
            ]) {
                expect(said(talk)).toContain(line);
            }
            const [circle] = ticksOf(journal, 'sound', Sound.circle);
            const [boom] = ticksOf(journal, 'sound', Sound.boom);
            // The fifth word is six ticks before the circle
            const fifth = cameras.filter(({ base }) => base === 1).filter(({ tick }) => tick < circle)[4];
            expect([circle - fifth.tick, fifth.at]).toEqual([6, [2722, 4907, 800]]);
            expect(boom).toBeGreaterThan(circle + 11);
            expect(drawn).toEqual([circle, circle + 9]);
            expect([stage(), await part(26, 2), walker.me.camera.active]).toEqual([90, 1, false]);
            await walker.take(SIGIL);
            await walker.step(2);
            expect([walker.count(SIGIL), stateOf(walker.me).hasDenaths]).toEqual([2, true]);
        },
        PLAY,
    );

    it(
        'has Tanya die outside, and Dave go back once he has given away the sigil of Eric',
        async () => {
            journal.splice(0);
            await goesOut();
            await waitsUntil(() => stage() === 100);
            const [cries] = ticksOf(journal, 'sound', Sound.tanya);
            expect(ticksOf(journal, 'line', 'You see Tanya killed by ghosts!')).toEqual([cries + 7]);
            expect(ticksOf(journal, 'sound', Sound.ghosts)).toEqual([cries + 7]);
            await walker.step(5);
            await walker.take(SIGIL);
            expect(said(await walker.talk('Evil Dave', ['What happened?', "You've got to get back to the throne room!"]))).toContain(
                "It was Eric's sigil.",
            );
            expect([walker.count(SIGIL), stateOf(walker.me).dave]).toEqual([4, 2]);
            await waitsUntil(() => stateOf(walker.me).dave === 3, 20);
        },
        PLAY,
    );

    it(
        'has a storm blow over Uzer, and the priests and the golem persuaded',
        async () => {
            gives('rs:strange_implement');
            journal.splice(0);
            await goesUp();
            await waitsUntil(() => ticksOf(journal, 'line', 'You must fight your way against a sandstorm!').length === 1);
            expect(ticksOf(journal, 'sound', Sound.storm)).toHaveLength(1);
            expect(walker.me.interfaceState.screenOverlayWidget).toBe(296);
            await walker.talk('Father Badden');
            await walker.talk('Father Reen', [
                "But isn't that what you and Badden asked me to do?",
                'But the wizards will all die!',
                "Oh, don't be so simple-minded!",
            ]);
            // His three choices lead round in a circle, and the talk is left there
            await expect(
                walker.talk(/clay golem/i, ['Why is it forbidden?', 'I could just reprogram you again.', 'But I really need you to.']),
            ).rejects.toThrow('None of "" is among Select an Option | But I really need you to.');
            expect(stateOf(walker.me).golem).toBe(1);
            walker.me.interfaceState.closeAllSlots();
            await walker.step(2);
            const opened = await walker.useOn('rs:strange_implement', /clay golem/i, 'npc');
            expect(said(opened)).toContain("'THOU SHALT NOT ENTER THE PORTAL OF THAMMARON', and remove it.");
            expect(said(await walker.talk(/clay golem/i))).toContain('Take this demonic sigil and go through the portal.');
            expect(golemStateOf(walker.me).clay).toBe(5);
            await waitsUntil(() => golemStateOf(walker.me).clay === 6, 30);
            const { badden, reen, golem } = stateOf(walker.me);
            expect([badden, reen, golem, walker.count(SIGIL)]).toEqual([3, 3, 3, 1]);
        },
        PLAY,
    );

    it(
        'summons the demon with the words the other way round, who kills Matthew',
        async () => {
            await goesDown();
            await goesIn();
            expect(walker.me.interfaceState.screenOverlayWidget).toBeNull();
            expect(said(await walker.talk('Matthew', ['Yes.']))).toContain('*gulp*');
            expect(stage()).toBe(110);
            await walker.go(SECOND_PLACE.x, SECOND_PLACE.y);
            await walker.step(12);
            expect(said(await chants(words(true)))).toContain('we need to perform the ritual forwards');
            await walker.item(BLACK, 'Wield');
            await walker.step(2);
            journal.splice(0);
            const drawn = watchesCircle();
            const talk = await chants(words(false), 3);
            for (const line of [
                'Agrith Naar Matthew!',
                'How dare you summon me?',
                'Matthew Aaaargh!',
                "He didn't summon you.",
                'I did!',
                'Then prepare to die!',
            ]) {
                expect(said(talk)).toContain(line);
            }
            const [circle] = ticksOf(journal, 'sound', Sound.circle);
            expect(ticksOf(journal, 'sound', Sound.demonComes)).toEqual([circle + 3]);
            expect(drawn).toEqual([circle, circle + 9]);
            expect(stage()).toBe(120);
        },
        PLAY,
    );

    it(
        'has him fall to Silverlight, which becomes Darklight, and its power go into one skill',
        async () => {
            const strength = walker.me.skills.strength.exp;
            // He is a match for a player without food, which is not what is tried here
            const heals = scene.world.tickComplete.subscribe(() => {
                walker.me.skills.hitpoints.level = 99;
            });
            await walker.fight('Agrith Naar');
            heals.unsubscribe();
            expect(stage()).toBe(124);
            // Incantation and Grip of The Talon, which no place has: in the music tab from here
            expect(walker.me.musicTracks).toEqual(expect.arrayContaining([519, 520]));
            const talk = await walker.outcome(['--- More ---', '--- Previous ---', '* Strength *'], 3);
            expect(said(talk)).toContain('Silverlight is drenched');
            expect(said(talk)).toContain('* Hitpoints * | * Ranged * | --- Previous ---');
            expect(await part(0, 7)).toBe(125);
            expect(walker.me.skills.strength.exp - strength).toBeGreaterThanOrEqual(10_000);
            expect(ticksOf(journal, 'jingle', Jingle.done)).toHaveLength(1);
            expect(walker.me.equipment.has('rs:darklight')).toBe(true);
            expect(said(await walker.screen())).toContain('10,000 Strength XP');
            await walker.closeScreen();
            expect(golemStateOf(walker.me).clay).toBe(4);
            await goesOut();
            expect(walker.at.level).toBe(0);
        },
        PLAY,
    );
});
