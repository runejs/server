import { gameId } from '@engine/config/item-keys';
import * as chance from '@engine/world/skill-util/stat-random';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { SentToPlayer } from './util/sent';
import { Walker } from './util/walker/walker';

/**
 * The Golem, all of it, on foot and by clicks: Uzer, the temple below, the Digsite, the Exam Centre, Varrock's museum and back. What must be so
 * is plans/server/review/golem-should-be-so.md, made from two recordings (OSRS 3333, ticks 365 to 1262, and 1788, ticks 4035 to 4404), a film of
 * 22 December 2007 (TvalMDEfVFE) and Lost City 377, before the quest was built.
 */
describe('The Golem', () => {
    const VARP = 437;
    const GOLEM = /clay golem/i;
    const PLAY = 1_200_000;

    const APPLIES_CLAY = 881;
    const PICKS = 832;
    const DOOR_OPENS = 1909;
    const COMPLETE_JINGLE = 152;
    const Sound = { clay: 1850, turn: 1852, door: 1848, program: 1849, pick: 2581, squawk: 832, stunned: 2727 } as const;

    const UZER = { x: 3487, y: 3092 };
    const STAIRS_DOWN = { x: 3492, y: 3090 };
    const STAIRS_UP = { x: 2721, y: 4884 };
    const BELOW = { x: 2721, y: 4886, level: 0 };
    const RUINS = { x: 3491, y: 3090, level: 0 };
    const SOUTH_OF_PASS = { x: 3304, y: 3113 };
    const NORTH_OF_PASS = { x: 3304, y: 3120 };
    const Alcove = { a: { x: 2718, y: 4899 }, b: { x: 2718, y: 4896 }, d: { x: 2725, y: 4896 } } as const;
    const DOOR = { x: 2720, y: 4912 };
    const IMPLEMENT = { x: 2713, y: 4913 };
    const BEFORE_THE_THRONE = { x: 2719, y: 4911 };
    /** Six more stand beside it, and hold nothing. */
    const BOOKCASE = { x: 3366, y: 3332 };
    const OTHER_SHELF = { x: 3364, y: 3332 };
    const CURATOR = { x: 3257, y: 3449 };
    const DISPLAY_CASE = { x: 3261, y: 3450 };

    const UPSTAIRS_CASE = /^display/i;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];
    let sent: SentToPlayer;

    /** The varp's parts, as the client has them. */
    const seen = async () => {
        const { value } = await player.varp(VARP);
        const part = (from: number, bits: number) => (value >> from) & ((1 << bits) - 1);
        return { stage: part(0, 5), trail: part(5, 2), clay: part(7, 3), head: part(15, 1), gems: part(16, 1), taken: part(17, 1) };
    };
    const listens = (): void => {
        journal = keepJournal(walker.me);
        sent = new SentToPlayer(walker.me, scene.world);
    };
    const slotOf = (key: string): number => walker.me.inventory.findIndex(gameId(key));
    /** What the client is sent from now on, in order: each change of the quest's varp, lines, and things that move. */
    const sentInOrder = async (): Promise<string[]> => {
        const order: string[] = [];
        const packets = walker.me.outgoingPackets;
        let { value: held } = await player.varp(VARP);
        const { updateClientConfig, chatboxMessage, animateLocationObject } = packets;
        packets.updateClientConfig = (varp, value) => {
            // It goes out whole for each of its parts, most of which change nothing
            if (varp === VARP && value !== held) {
                held = value;
                order.push(`varp ${value}`);
            }
            updateClientConfig.call(packets, varp, value);
        };
        packets.chatboxMessage = message => {
            order.push(message);
            chatboxMessage.call(packets, message);
        };
        packets.animateLocationObject = (object, at, animation) => {
            order.push(`moves ${animation}`);
            animateLocationObject.call(packets, object, at, animation);
        };
        return order;
    };
    const heard = (line: string): boolean => ticksOf(journal, 'line', line).length > 0;
    const golem = (choices: string[] = []) => walker.talk(GOLEM, choices);
    const onGolem = (item: string) => walker.useOn(item, GOLEM, 'npc');

    beforeAll(async () => {
        scene = await Scene.create({ seed: 71, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const skins = Array.from({ length: 4 }, () => gameId('rs:waterskin_4'));
        const clay = Array.from({ length: 5 }, () => gameId('rs:soft_clay'));
        scene.placePlayer({
            at: UZER,
            skills: { attack: 70, strength: 70, defence: 70, hitpoints: 99, crafting: 40, thieving: 60, agility: 60 },
            settings: { runEnabled: true },
            inventory: [
                ...clay,
                ...['rs:clay', 'rs:hammer', 'rs:chisel', 'rs:pestle_and_mortar', 'rs:vial', 'rs:papyrus'].map(gameId),
                ...['rs:shantay_pass', 'rs:shantay_disclaimer'].map(gameId),
                ...skins,
            ],
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        listens();
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(
        'begins with a broken golem who takes no clay from somebody who has not asked',
        async () => {
            await onGolem('rs:soft_clay');
            expect(heard('Maybe you should ask the golem first!')).toBe(true);
            expect(await golem(["I'm not going to find a conversation here!"])).toEqual([
                'Broken clay golem Damage... severe... task... incomplete...',
                "Shall I try to repair you? | I'm not going to find a conversation here!",
                "Harness I'm not going to find a conversation here!",
                'Broken clay golem Graar!',
                'Broken clay golem Must... not... injure... human...',
            ]);
            expect(await seen()).toMatchObject({ stage: 0, clay: 0 });
            expect((await golem(['Shall I try to repair you?'])).slice(2)).toEqual([
                'Harness Shall I try to repair you?',
                'Broken clay golem Repairs... needed...',
            ]);
            expect(await seen()).toMatchObject({ stage: 1, clay: 0 });
            expect(await golem()).toEqual(['Broken clay golem Damage... severe...']);
        },
        PLAY,
    );

    it(
        'is repaired with four pieces of soft clay, each with its box, its movement and its sound',
        async () => {
            await onGolem('rs:clay');
            expect(heard('The clay is not soft enough to stick to the golem.')).toBe(true);
            journal.splice(0);
            sent.sounds.splice(0);
            const boxes = [
                "You apply some clay to the golem's wounds. The clay begins to harden in the hot sun.",
                "You fix the golem's legs.",
                'The golem is nearly whole.',
            ];
            const looks = ['Broken clay golem', 'Damaged clay golem', 'Damaged clay golem'];
            for (const [piece, box] of boxes.entries()) {
                expect(await onGolem('rs:soft_clay')).toEqual([box]);
                expect(await seen()).toMatchObject({ stage: 1, clay: piece + 1 });
                expect((await walker.seen(GOLEM, 'npc'))?.name).toBe(looks[piece]);
            }
            expect(await onGolem('rs:soft_clay')).toEqual([
                'You repair the golem with a final piece of clay.',
                'Clay golem Damage repaired...',
                'Clay golem Thank you. My body and mind are fully healed.',
                'Clay golem Now I must complete my task by defeating the great enemy.',
                'Harness What enemy?',
                'Clay golem A great demon. It broke through from its dimension to attack the city.',
                'Clay golem The golem army was created to fight it. Many were destroyed, but we drove the demon back!',
                'Clay golem The demon is still wounded. You must open the portal so that I can strike the final blow and complete my task.',
            ]);
            expect(await seen()).toMatchObject({ stage: 2, clay: 4 });
            const pieces = ticksOf(journal, 'gesture', APPLIES_CLAY);
            expect(pieces).toHaveLength(4);
            expect(ticksOf(journal, 'sound', Sound.clay)).toEqual(pieces);
            expect(sent.sounds.filter(({ id }) => id === Sound.clay).map(({ delay }) => delay)).toEqual([5, 5, 5, 5]);

            await onGolem('rs:soft_clay');
            expect(heard('You have already repaired the golem.')).toBe(true);
            expect(walker.count('rs:soft_clay')).toBe(1);
            const menu = "How do I open the portal? | What makes you think you can defeat the demon? | I'll get right on it.";
            expect(await golem(['How do I open the portal?'])).toEqual([
                'Clay golem My task is incomplete. You must open the portal so I can defeat the great demon.',
                menu,
                'Harness How do I open the portal?',
                'Clay golem The four statuettes in the temple must be turned to the correct pattern.',
                'Clay golem I do not know the pattern. Golems are not permitted to open the portal.',
            ]);
            expect(await golem(["I'll get right on it."])).toHaveLength(3);
        },
        PLAY,
    );

    it(
        'has a letter in the ruins, and a temple below them whose door will not open',
        async () => {
            await walker.take('rs:letter:4615');
            await walker.item('rs:letter:4615', 'Read');
            await walker.window();
            expect(await walker.screen()).toEqual(expect.arrayContaining(['Dearest Varmen,', 'Your loving Elissa.']));
            expect(await seen()).toMatchObject({ trail: 1 });
            await walker.closeScreen();

            await walker.go(RUINS.x, RUINS.y, 1);
            await walker.climb('Climb-down', STAIRS_DOWN);
            expect(walker.at).toEqual(BELOW);
            await walker.go(IMPLEMENT.x, IMPLEMENT.y, 3);
            await walker.take('rs:strange_implement');
            await walker.use(/alcove/i, 'Turn', { near: Alcove.a });
            expect(heard('You turn the statuette to the left.')).toBe(true);
            await walker.use(/alcove/i, 'Turn', { near: Alcove.a });
            expect(heard('You turn the statuette to the right.')).toBe(true);
            await walker.use(/alcove/i, 'Turn', { near: Alcove.a });
            // The fourth alcove is empty: there is nothing to turn
            expect((await walker.seen(/alcove/i, 'object', { near: Alcove.d }))?.options).not.toContain('Turn');
            await walker.use(/door/i, 'Open', { near: DOOR });
            expect(heard("You can't find any way to open the door.")).toBe(true);
            await walker.go(BELOW.x, BELOW.y, 1);
            await walker.climb('Climb-up', STAIRS_UP);
            expect(walker.at).toEqual(RUINS);
        },
        PLAY,
    );

    it(
        'leads by the letter to Elissa at the Digsite, and to the notes in the Exam Centre',
        async () => {
            await walker.go(SOUTH_OF_PASS.x, SOUTH_OF_PASS.y, 2);
            await walker.use(/shantay pass/i, 'Go-through', { near: SOUTH_OF_PASS });
            expect(walker.at.y).toBeGreaterThanOrEqual(3117);

            await walker.go(BOOKCASE.x, BOOKCASE.y, 1);
            await walker.use('Bookcase', 'Search', { near: BOOKCASE });
            expect(heard('You find nothing of interest.')).toBe(true);
            // The shelf beside it, which has nothing to do with him
            expect(await walker.use('Bookcase', 'Search', { near: OTHER_SHELF })).toEqual([
                "The label on this shelf reads 'Earth Sciences'; however, the helpful books have been taken. It looks like the other students got to them first.",
            ]);
            expect(heard('You search through the bookcase...')).toBe(true);

            await walker.go(3376, 3429, 4);
            expect(await walker.talk('Elissa', ['I found a letter in the desert with your name on.'])).toEqual([
                'Elissa Hello there.',
                'What do you do here? | What is this place? | I found a letter in the desert with your name on. | Sorry, I need to go.',
                'Harness I found a letter in the desert with your name on.',
                "Elissa Ah, so you've found the ruins of Uzer.",
                'Elissa I wrote that letter to my late husband when he was exploring there.',
                'Elissa That was a great city as well, but the museum could only fund one excavation and this one was closer to home.',
                "Elissa If you're interested in his expedition, the notes he made are in the library in the Exam Centre.",
            ]);
            expect(await seen()).toMatchObject({ stage: 2, trail: 2 });
            expect((await walker.talk('Elissa', ['Where did you say the notes were?'])).at(-1)).toBe(
                "Elissa They're on a bookcase in the Exam Centre.",
            );

            await walker.go(BOOKCASE.x, BOOKCASE.y, 1);
            journal.splice(0);
            expect(await walker.use('Bookcase', 'Search', { near: BOOKCASE })).toEqual(["You find Varmen's expedition notes."]);
            expect(heard('You search the bookcase...')).toBe(true);
            await walker.use('Bookcase', 'Search', { near: BOOKCASE });
            expect(walker.count('rs:varmen_s_notes')).toBe(1);
            await walker.item('rs:varmen_s_notes', 'Read');
            await walker.window();
            expect(await walker.screen()).toContain('The Ruins of Uzer');
            expect(await seen()).toMatchObject({ stage: 2, trail: 3 });
            await walker.closeScreen();
        },
        PLAY,
    );

    it(
        'has the statuette in a locked case of the museum, and the key in the pocket of a curator who will not hear of it',
        async () => {
            await walker.go(CURATOR.x, CURATOR.y, 2);
            journal.splice(0);
            await walker.useNpc('Curator', 'Pickpocket');
            expect(heard("You attempt to pick the curator's pocket, but he doesn't have anything of note.")).toBe(true);
            const asks = "I'm looking for a statuette recovered from the city of Uzer.";
            const refuses = await walker.talk('Curator', [asks, 'I want to open a portal to the lair of an elder-demon.']);
            expect(refuses.slice(2)).toEqual([
                `Harness ${asks}`,
                'Curator Ah yes, a very impressive artefact. The people of that city were excellent sculptors.',
                "Curator It's in the display case upstairs.",
                'Harness No, I need to take it away with me.',
                'Curator What do you want it for?',
                'I want to open a portal to the lair of an elder-demon. | Well, I, er, just want it.',
                'Harness I want to open a portal to the lair of an elder-demon.',
                "Curator Good heavens! I'd never let you do such a dangerous thing.",
            ]);
            expect(await seen()).toMatchObject({ stage: 3 });
            expect((await walker.talk('Curator', [asks, 'Well, I, er, just want it.'])).at(-1)).toBe(
                "Curator Well, you can't have it! This museum never lets go of its treasures.",
            );
            journal.splice(0);
            expect(await walker.useNpc('Curator', 'Pickpocket')).toEqual(['You steal a tiny key.']);
            expect(ticksOf(journal, 'sound', Sound.pick)).toEqual(ticksOf(journal, 'gesture', APPLIES_CLAY));
            expect(sent.sounds.filter(({ id }) => id === Sound.pick).at(-1)?.delay).toBe(10);
            expect(walker.count('rs:display_cabinet_key')).toBe(1);

            await walker.climb('Climb-up');
            await walker.go(DISPLAY_CASE.x, DISPLAY_CASE.y, 2);
            await walker.use(UPSTAIRS_CASE, 'Open', { near: DISPLAY_CASE });
            expect(heard('The cabinet is locked.')).toBe(true);
            const retrieve = () => walker.useOn('rs:display_cabinet_key', UPSTAIRS_CASE, 'object', { near: DISPLAY_CASE });
            expect(await retrieve()).toEqual(['You open the cabinet and retrieve the statuette.']);
            expect(walker.count('rs:statuette')).toBe(1);
            expect(walker.count('rs:display_cabinet_key')).toBe(1);
            expect(await seen()).toMatchObject({ stage: 3, taken: 1 });
            await retrieve();
            expect(heard('You have already taken the statuette.')).toBe(true);

            // Lost, it is had again: he has it back in its case
            await walker.item('rs:statuette', 'Drop');
            await walker.outcome(['Yes']);
            expect(walker.count('rs:statuette')).toBe(0);
            await walker.climb('Climb-down');
            await walker.go(CURATOR.x, CURATOR.y, 2);
            expect(await walker.talk('Curator', [asks, 'Well, I, er, just want it.'])).toContain(
                "Curator That statuette was stolen recently, but now it's been returned.",
            );
            expect(await seen()).toMatchObject({ stage: 3, taken: 0 });
            await walker.climb('Climb-up');
            await walker.go(DISPLAY_CASE.x, DISPLAY_CASE.y, 2);
            await retrieve();
            expect(walker.count('rs:statuette')).toBe(1);
            await walker.climb('Climb-down');
        },
        PLAY,
    );

    it(
        'opens the door once all four statuettes stand as they should',
        async () => {
            await walker.go(NORTH_OF_PASS.x, NORTH_OF_PASS.y, 2);
            await walker.use(/shantay pass/i, 'Go-through', { near: NORTH_OF_PASS });
            expect(walker.at.y).toBeLessThan(3117);
            await walker.go(RUINS.x, RUINS.y, 1);
            await walker.climb('Climb-down', STAIRS_DOWN);

            await walker.useOn('rs:statuette', /alcove/i, 'object', { near: Alcove.d });
            expect(heard('You insert the statuette into the alcove.')).toBe(true);
            expect(walker.count('rs:statuette')).toBe(0);
            expect(await seen()).toMatchObject({ stage: 4 });
            await walker.use(/alcove/i, 'Turn', { near: Alcove.d });
            journal.splice(0);
            const order = await sentInOrder();
            await walker.use(/alcove/i, 'Turn', { near: Alcove.b });
            const [opens] = ticksOf(journal, 'line', 'The door grinds open.');
            expect(opens).toBeDefined();
            expect(ticksOf(journal, 'line', 'You turn the statuette to the left.')).toEqual([opens]);
            expect(journal.filter(({ what }) => what === 'sound').map(({ tick, detail }) => [tick, detail])).toEqual([
                [opens, Sound.turn],
                [opens, Sound.door],
            ]);
            // As in both recordings, to the varp's value (3333 t1031, 1788 t4265)
            expect(order).toEqual([
                'varp 413284',
                'You turn the statuette to the left.',
                'varp 413285',
                'The door grinds open.',
                `moves ${DOOR_OPENS}`,
            ]);
            expect(sent.locs.filter(({ kind }) => kind === 'animate').map(({ x, y, anim }) => ({ x, y, anim }))).toEqual([
                { ...DOOR, anim: DOOR_OPENS },
            ]);
            expect(await seen()).toMatchObject({ stage: 5 });
            await walker.use(/alcove/i, 'Turn', { near: Alcove.a });
            expect(heard('The statuette is now locked in place.')).toBe(true);
        },
        PLAY,
    );

    it(
        'is all as it was after a new login, and beyond the door lies the demon, long dead',
        async () => {
            const before = await seen();
            await scene.relog(time);
            listens();
            await walker.step(2);
            expect(await seen()).toEqual(before);

            await walker.use(/door|portal/i, 'Enter', { near: DOOR });
            expect(walker.at).toEqual({ x: 2720, y: 4884, level: 2 });
            const [step] = ticksOf(journal, 'line', 'You step into the portal.');
            expect(ticksOf(journal, 'line', 'This room is dominated by a colossal horned skeleton!')).toEqual([step]);
            expect(await seen()).toMatchObject({ stage: 6 });

            await walker.go(BEFORE_THE_THRONE.x, BEFORE_THE_THRONE.y, 1);
            expect(await walker.useOn('rs:chisel', /throne/i, 'object')).toEqual(["You prise the gems from the demon's throne."]);
            expect(['rs:ruby', 'rs:emerald', 'rs:sapphire'].map(gem => walker.count(gem))).toEqual([2, 2, 2]);
            await walker.useOn('rs:hammer', /throne/i, 'object');
            expect(heard('You have already removed the gems from the throne.')).toBe(true);
            expect(await seen()).toMatchObject({ gems: 1 });

            journal.splice(0);
            await walker.go(2720, 4884, 1);
            await walker.use('Portal', 'Enter');
            expect(heard('You step into the portal.')).toBe(true);
            expect(walker.at).toEqual({ x: 2721, y: 4911, level: 0 });
            await walker.go(BELOW.x, BELOW.y, 1);
            await walker.climb('Climb-up', STAIRS_UP);
        },
        PLAY,
    );

    it(
        'has a golem who will not believe it',
        async () => {
            expect(await golem()).toEqual([
                'Clay golem My task is incomplete. You must open the portal so I can defeat the great demon.',
                "Harness It's okay, the demon is dead!",
                'Clay golem The demon must be defeated...',
                "Harness No, you don't understand. I saw the demon's skeleton. It must have died of its wounds.",
                'Clay golem Demon must be defeated! Task incomplete.',
            ]);
            expect(await seen()).toMatchObject({ stage: 7 });
            expect((await golem()).slice(1)).toEqual([
                "Harness I already told you, he's dead!",
                'Clay golem Task incomplete.',
                'Harness Oh, how am I going to convince you?',
            ]);
        },
        PLAY,
    );

    it(
        'has his new instructions written with a phoenix’s feather in the ink of mushrooms',
        async () => {
            journal.splice(0);
            expect(await walker.use('Black mushrooms', 'Pick')).toEqual(['You pick a mushroom.']);
            expect(ticksOf(journal, 'sound', Sound.pick)).toEqual(ticksOf(journal, 'gesture', PICKS));
            await walker.item('rs:black_mushroom', 'Eat');
            await walker.step(2);
            expect(heard('Eugh! It tastes horrible, and stains your fingers black.')).toBe(true);
            expect(walker.count('rs:black_mushroom')).toBe(0);
            await walker.use('Black mushrooms', 'Pick');

            // The ink lies where the mushroom lay, and the vial is gone
            const mushroom = slotOf('rs:black_mushroom');
            expect(await walker.combine('rs:pestle_and_mortar', 'rs:black_mushroom')).toEqual([
                'You crush the mushroom and pour the juice into a vial.',
            ]);
            expect(slotOf('rs:black_mushroom_ink')).toBe(mushroom);
            expect(['rs:vial', 'rs:black_mushroom', 'rs:pestle_and_mortar'].map(key => walker.count(key))).toEqual([0, 0, 1]);

            await walker.go(3414, 3154, 6);
            // Once in vain, as recorded (1788 t4360 to 4362), and then not
            const grabs = jest.spyOn(chance, 'statRandom').mockReturnValue(false);
            journal.splice(0);
            await walker.useNpc('Desert Phoenix', 'Grab-feather');
            await walker.step(10);
            const [tried] = ticksOf(journal, 'line', "You attempt to grab the phoenix's tail-feather.");
            expect(ticksOf(journal, 'line', 'You fail to grab the feather.')).toEqual([tried + 1]);
            expect(ticksOf(journal, 'sound', Sound.squawk)).toEqual([tried + 1]);
            expect(ticksOf(journal, 'line', "You've been stunned!")).toEqual([tried + 2]);
            expect(ticksOf(journal, 'sound', Sound.stunned)).toEqual([tried + 2]);
            grabs.mockReturnValue(true);
            await walker.useNpc('Desert Phoenix', 'Grab-feather');
            grabs.mockRestore();
            expect(walker.count('rs:phoenix_feather')).toBe(1);
            await walker.combine('rs:phoenix_feather', 'rs:papyrus');
            expect(heard('You will need some kind of ink to write with.')).toBe(true);
            const feather = slotOf('rs:phoenix_feather');
            expect(await walker.combine('rs:phoenix_feather', 'rs:black_mushroom_ink')).toEqual([
                'You dip the phoenix feather into the ink.',
            ]);
            expect(slotOf('rs:phoenix_quill_pen')).toBe(feather);
            expect(walker.count('rs:black_mushroom_ink')).toBe(1);
            expect(await walker.combine('rs:phoenix_quill_pen', 'rs:papyrus')).toEqual(['You write on the papyrus: YOUR TASK IS DONE']);
            expect(['rs:papyrus', 'rs:golem_program', 'rs:phoenix_quill_pen'].map(key => walker.count(key))).toEqual([0, 1, 1]);
        },
        PLAY,
    );

    it(
        'opens his skull for eleven ticks, and no words go into it while it is shut',
        async () => {
            await walker.go(UZER.x, UZER.y, 3);
            journal.splice(0);
            await onGolem('rs:golem_program');
            expect(heard("You can't see a way to put the instructions in the golem's skull.")).toBe(true);
            const order = await sentInOrder();
            await onGolem('rs:strange_implement');
            // 3333 t1251, 1788 t4392
            expect(order.slice(0, 2)).toEqual([expect.stringMatching(/^varp/), "You insert the key and the golem's skull hinges open."]);
            expect(await seen()).toMatchObject({ head: 1 });
            await walker.step(12);
            const [opens] = ticksOf(journal, 'line', "You insert the key and the golem's skull hinges open.");
            expect(ticksOf(journal, 'line', "The golem's skull shuts automatically.")).toEqual([opens + 11]);
            expect(await seen()).toMatchObject({ head: 0, stage: 7 });
            expect(walker.count('rs:strange_implement')).toBe(1);
        },
        PLAY,
    );

    it(
        'is done once he has read them, and his skull shuts over them',
        async () => {
            const experience = () => (['crafting', 'thieving'] as const).map(skill => walker.me.skills.get(skill).exp);
            const before = experience();
            journal.splice(0);
            // Else he may stroll off with his skull open, and it shuts, after its eleven ticks, before one is beside him again
            scene.world.npcList.find(npc => npc?.key === 'rs:unnamed_1907')!.haltRandomMovement();
            await onGolem('rs:strange_implement');
            expect(await onGolem('rs:golem_program')).toEqual([
                'Clay golem New instructions... Updating program...',
                'Clay golem Task complete!',
                'Clay golem Thank you. Now my mind is at rest.',
            ]);
            await walker.step(6);
            expect(ticksOf(journal, 'sound', Sound.program)).toHaveLength(1);
            const [done] = ticksOf(journal, 'jingle', COMPLETE_JINGLE);
            const [shuts] = ticksOf(journal, 'line', "The golem's skull shuts automatically.");
            const [opens] = ticksOf(journal, 'line', 'hinges open');
            // Two ticks on in both recordings, or later if he was quick, and the scroll goes with it
            expect(shuts).toBe(Math.max(opens + 11, done + 2));
            expect(await walker.screen()).toEqual([]);
            expect(await seen()).toMatchObject({ stage: 10, head: 0 });
            expect(walker.count('rs:golem_program')).toBe(0);
            expect(experience().map((now, skill) => now - before[skill])).toEqual([1000, 1000]);
            expect(await golem()).toEqual([
                'Clay golem Thank you for helping me. A golem can have no greater satisfaction than knowing that its task is complete.',
                "Harness But the whole city is destroyed! Doesn't that bother you?",
                'Clay golem I was never programmed to appreciate the city. My only purpose was the destruction of the demon, and that is achieved!',
            ]);
        },
        PLAY,
    );

    it('has every face as recorded', () => {
        const faces = new Map(
            sent.headAnimations.map(({ tick, widget, anim }) => [
                sent.strings
                    .filter(line => line.tick === tick && line.widget === widget)
                    .map(({ text }) => text)
                    .join(' '),
                anim,
            ]),
        );
        const face = (words: string) => [...faces].find(([box]) => box.includes(words))?.[1];
        // Since the login below the ruins; 3333 t1160 to 1259 and 1788 t4290 to 4401 alike
        expect({
            'My task is incomplete.': face('My task is incomplete.'),
            "It's okay, the demon is dead!": face("It's okay, the demon is dead!"),
            'The demon must be defeated...': face('The demon must be defeated...'),
            "No, you don't understand.": face("No, you don't understand."),
            'Demon must be defeated!': face('Demon must be defeated!'),
            'New instructions...': face('New instructions...'),
            'Task complete!': face('Task complete!'),
            'Now my mind is at rest.': face('Now my mind is at rest.'),
        }).toEqual({
            'My task is incomplete.': 611,
            "It's okay, the demon is dead!": 567,
            'The demon must be defeated...': 575,
            "No, you don't understand.": 555,
            'Demon must be defeated!': 575,
            'New instructions...': 576,
            'Task complete!': 567,
            'Now my mind is at rest.': 567,
        });
    });
});
