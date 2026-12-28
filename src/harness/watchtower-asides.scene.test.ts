import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import { Position } from '@engine/world/position';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { standDown } from '@plugins/combat/core/turn-on';
import { GORAD, GREW, OG, TOBAN } from '@plugins/quests/watchtower/chiefs';
import { ENCLAVE_GUARD, SHAMAN } from '@plugins/quests/watchtower/enclave';
import { CITY_GUARD, GATE_GUARD, GOLD_GUARD, WALL_GUARD } from '@plugins/quests/watchtower/guards';
import { MAD, SCARED, TEACHERS } from '@plugins/quests/watchtower/skavids';
import { ALL_SHAMANS, Asked, Bit, QUEST_ID, Stage, type WatchState, countOf, has, stateOf } from '@plugins/quests/watchtower/stages';
import {
    Crystal,
    DRAGON_BONES,
    GOLD_BAR,
    OGRE_POTION,
    OGS_GOLD,
    Part,
    RELIC,
    ROCK_CAKE,
    SKAVID_MAP,
    SPELL_SCROLL,
    TOBANS_KEY,
    TOOTH,
} from '@plugins/quests/watchtower/things';
import { WIZARD } from '@plugins/quests/watchtower/wizard';
import type { EntityView } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { Fighter } from './util/cut-short';
import { fillPack } from './util/full-pack';
import { questAt } from './util/quest-at';
import { told } from './util/told';

/**
 * What everybody in Watch Tower says beside the way through it: every answer of the wizard, the chiefs, the guards, the skavids and the shamans that the whole
 * quest and its cut-short scene pass by, and what each thing says that is used too soon, twice or without the skill. The words: Lost City 377.
 */
describe('Watch Tower, aside', () => {
    const PLAY = 900_000;
    const AT_TOP = new Position(2547, 3115, 2);
    const BY_ROCK = new Position(2591, 9448, 0);
    const bits = (...set: (keyof typeof Bit)[]) => set.reduce((sum, name) => sum | (1 << Bit[name]), 0);
    const GREWS = (asked: number) => asked << 3;
    const WALL = (asked: number) => asked << 10;
    const SHAMANS = (gone: number) => gone << 17;
    const WORDS = bits('knowsWords', 'ar', 'ig', 'cur', 'nod');

    let scene: Scene;
    let time: Lockstep;
    let hero: Fighter;
    let lines: string[];

    const held = (key: string) => hero.player.inventory.amount(gameId(key));
    const where = () => [hero.player.position.x, hero.player.position.y];
    const set = (progress: QuestKey, state: WatchState = {}) => questAt(hero.player, QUEST_ID, progress, { ...state });
    const carries = (...keys: string[]) => {
        hero.player.inventory.clear();
        keys.forEach(key => hero.player.giveItem({ itemId: gameId(key), amount: 1 }));
    };
    const put = async (at: Position) => {
        hero.player.interfaceState.closeAllSlots();
        hero.heal();
        hero.player.teleport(at.copy());
        await time.advance(2);
    };
    const talk = () => new Conversation(hero.channel, time);
    const isObject =
        (id: number) =>
        (entity: EntityView): boolean =>
            entity.type === 'object' && entity.id === id;
    const nearest = (key: string) => scene.world.findNpcsByKey(key).filter(npc => npc.exists)[0];
    const by = async (key: string) => {
        const npc = nearest(key);
        await put(npc.position);
        return ({ ref }: EntityView) => ref === `npc:${npc.worldIndex}`;
    };
    /** All that is said in boxes and all that comes into the chatbox from here on. */
    const answers = async (choices: string[] = []): Promise<string> => {
        const from = lines.length;
        for (let wait = 0; wait < 12 && lines.length === from && !(await talk().text()).length; wait++) {
            await time.advance(1);
        }
        const said = (await talk().text()).length ? await talk().through(choices) : [];
        await time.advance(3);
        return [...said, ...lines.slice(from)].join(' ').replace(/\\n|\n/g, ' ');
    };
    const asks = async (key: string, choices: string[] = []) => {
        await hero.clicks('Talk-to', await by(key));
        return answers(choices);
    };
    const takesInHand = async (key: string) => {
        await time.advance(1);
        const thing = (await hero.channel.look(1)).inventory.find(({ id }) => id === gameId(key))!;
        await hero.channel.click(thing.ref, 'Use');
        await time.advance(1);
        return thing.ref;
    };
    const shows = async (key: string, to: string) => {
        const wanted = await by(to);
        await takesInHand(key);
        await hero.clicks('Use', wanted);
        return answers();
    };
    const useObject = async (id: number, option: string, from: Position) => {
        await put(from);
        await hero.clicks(option, isObject(id));
        return answers();
    };
    const isGoneForBy = (key: string) => {
        const foes = scene.world.findNpcsByKey(key).filter(npc => npc.exists && combatStateOf(npc).target === hero.player);
        expect([key, foes.length > 0]).toEqual([key, true]);
        foes.forEach(foe => standDown(foe, hero.player));
    };

    type Row = [stage: QuestKey, state: WatchState, carried: string[], choices: string[], answer: string];
    const each = async (who: string, rows: Row[]) => {
        for (const [stage, state, carried, choices, answer] of rows) {
            set(stage, state);
            carries(...carried);
            const said = await asks(who, choices);
            expect(`${stage} ${choices.join(' > ')}: ${said}`).toContain(answer);
        }
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 263, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const at = { x: AT_TOP.x, y: AT_TOP.y, level: 2 };
        const skills = { hitpoints: 99, defence: 99, attack: 99, strength: 99, magic: 60, herblore: 40, mining: 60, agility: 40 };
        scene.placePlayer({ at, skills });
        scene.placeSecondPlayer({ at, skills });
        const begun = await scene.begin();
        ({ time } = begun);
        hero = new Fighter(scene, time, begun.second!);
        lines = told(hero.player);
        await hero.channel.openTab(3);
        // They break into every talk in the market and the enclave, as in the game: not what is looked at here
        for (const key of ['rs:ogre', 'rs:ogre:115', 'rs:ogre_chieftain', 'rs:blue_dragon', 'rs:greater_demon']) {
            scene.world.findNpcsByKey(key).forEach(npc => npc.despawn());
        }
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'has the wizard answer for every stage of it',
        async () => {
            await each(WIZARD, [
                [Stage.started, {}, [], [], 'Oh dear, oh dear, there must be something,'],
                [Stage.showedNails, {}, [], ['I am having difficulty with the tribes.'], 'and fight the good fight!'],
                [Stage.showedNails, {}, [], ['I have everything under control.'], 'I will expect the crystals back shortly then...'],
                [Stage.showedNails, {}, [], ['I have lost something the ogres gave to me.'], `there's nothing I can do about it.`],
                [Stage.hasRelic, {}, [RELIC], ['I have lost the relic you gave me.'], 'Have you gone mad? I can see you have it with you!'],
                [Stage.gaveRelic, {}, [], [], 'I bet one of the ogres has one.'],
                [Stage.heardRiddle, {}, [], ['Some of the city guards have set me a puzzle.'], 'I never was much good at puzzles.'],
                [
                    Stage.heardRiddle,
                    {},
                    [],
                    ['Can you tell me more about the city?', `But I'm scared of those shamans!`],
                    'Scared? To get this far and to falter now...',
                ],
                [
                    Stage.heardRiddle,
                    {},
                    [],
                    ['Can you tell me more about the city?', 'Leave it to me, I fear no ogre!'],
                    'May your search prove fruitful.',
                ],
                [Stage.solvedRiddle, {}, [], ['I am still trying to navigate the skavid caves.'], 'or else it will be dark.'],
                [Stage.solvedRiddle, {}, [], [`I am trying to get into the shamans' cave.`], 'It had white berries and blue leaves....'],
                [Stage.solvedRiddle, {}, [], ['It is going well.'], 'We are much closer to fixing the tower now.'],
                [Stage.hasSkavidCrystal, {}, [], ['It goes well. I can now navigate the skavid caves.'], 'That is good news.'],
                [Stage.hasSkavidCrystal, {}, [], ['I had a crystal but I lost it!'], 'you had better go back there again then!'],
                [Stage.hasSkavidCrystal, {}, [], ['I am now ready for the shamans.'], 'you must distract the guard somehow.'],
                [Stage.knowsPotion, {}, [], [], 'you need some guam leaves, jangerberries and ground bat bones.'],
                [Stage.hasPotion, { bits: SHAMANS(2) }, [], [], 'May you have success in your task.'],
                [
                    Stage.hasPotion,
                    { bits: SHAMANS(ALL_SHAMANS) },
                    [],
                    ['I had another crystal but I lost it.'],
                    'You had better go back and search the area again.',
                ],
                [
                    Stage.hasPotion,
                    { bits: SHAMANS(ALL_SHAMANS) },
                    [],
                    ['I am looking for another crystal.'],
                    'You may need something heavy to crack this boulder...',
                ],
                [
                    Stage.hasPotion,
                    { bits: SHAMANS(ALL_SHAMANS) },
                    [],
                    ['I have found another crystal!'],
                    `Show it to me so I can confirm it's the real thing...`,
                ],
                [Stage.showedCrystals, {}, [], [], 'Throw the switch to start it.'],
                ['complete', {}, [SPELL_SCROLL], ['I lost the scroll you gave me.'], 'There it is, in your backpack!'],
                ['complete', {}, [], [`That's okay.`], 'We are always in your debt...'],
                ['complete', { hasReadScroll: true }, [], [], 'Yanille is safe at last!'],
            ]);
        },
        PLAY,
    );

    it(
        'has Og and Grew answer before, between and after, and give again what is lost',
        async () => {
            await each(OG, [
                [Stage.started, {}, [], [], `He's busy; try him another time.`],
                [Stage.showedNails, {}, [], ['I have come to kill you.'], 'You shall be crushed like the vermin you are!'],
                [Stage.showedNails, { bits: bits('metOg') }, [], ['I have your gold.'], 'get da gold I asked for!'],
                [Stage.showedNails, { bits: bits('metOg') }, [], [`I haven't got it yet.`], `unless you wanna be on tonight's menu!`],
                [Stage.showedNails, { bits: bits('metOg') }, [TOBANS_KEY], ['I have lost the key!'], `What's dat den?`],
                [Stage.showedNails, { bits: bits('metOg') }, [], ['I have lost the key!'], `Take another and don't lose it!`],
            ]);
            expect(held(TOBANS_KEY)).toBe(1);
            await each(OG, [
                [
                    Stage.showedNails,
                    { bits: bits('metOg', 'helpedOg') },
                    [],
                    ['Do you have any other tasks for me?'],
                    'No, I have no more tasks for you, now go away.',
                ],
            ]);

            await each(GREW, [
                [Stage.started, {}, [], [], 'The ogre has nothing to say to you at the moment.'],
                [Stage.showedNails, {}, [], ['You will have to kill me first.'], `That's not tricky - guards!`],
                [Stage.showedNails, { bits: GREWS(Asked.waits) }, [], [], 'Either you are stoopid, or wants to be eaten!'],
                [
                    Stage.showedNails,
                    { bits: GREWS(Asked.given) },
                    [],
                    ['Can I do anything else for you?'],
                    'I have nothing left for you but the cooking pot!',
                ],
                [
                    Stage.showedNails,
                    { bits: GREWS(Asked.given) },
                    [Part.grew],
                    [`I've lost the relic part you gave me.`],
                    'You lie to me, morsel!',
                ],
                [
                    Stage.showedNails,
                    { bits: GREWS(Asked.given) },
                    [Crystal.grew],
                    [`I've lost the crystal you gave me.`],
                    'How dare you lie to me morsel!',
                ],
                [
                    Stage.showedNails,
                    { bits: GREWS(Asked.given) },
                    [],
                    [`I've lost the relic part you gave me.`],
                    'Stupid morsel, I have another.',
                ],
            ]);
            expect(held(Part.grew)).toBe(1);
            await each(GREW, [
                [
                    Stage.showedNails,
                    { bits: GREWS(Asked.given) },
                    [],
                    [`I've lost the crystal you gave me.`],
                    'I suppose you want another?',
                ],
            ]);
            expect(held(Crystal.grew)).toBe(1);
            await each(GREW, [['complete', {}, [], [], 'The ogre is not interested in you anymore.']]);
        },
        PLAY,
    );

    it(
        'has Toban and Gorad answer likewise, and strike whoever asks for it',
        async () => {
            await each(TOBAN, [
                [Stage.started, {}, [], [], 'He is busy at the moment.'],
                [Stage.hasRelic, {}, [], [], 'The ogre is not interested in you anymore.'],
                [Stage.showedNails, { bits: bits('metToban') }, [], [], 'Then you shall get nothing from me!'],
                [
                    Stage.showedNails,
                    { bits: bits('metToban', 'helpedToban') },
                    [],
                    ['I seek another task.'],
                    'Have you arrived for dinner?',
                ],
                [
                    Stage.showedNails,
                    { bits: bits('metToban', 'helpedToban') },
                    [Part.toban],
                    [`I can't find the relic part you gave me.`],
                    'Small thing, you lie to me!',
                ],
                [
                    Stage.showedNails,
                    { bits: bits('metToban', 'helpedToban') },
                    [],
                    [`I can't find the relic part you gave me.`],
                    'Small thing, how could you be so careless?',
                ],
            ]);
            expect(held(Part.toban)).toBe(1);
            const hurt = () => 99 - hero.player.skills.hitpoints.level;
            await each(TOBAN, [[Stage.showedNails, {}, [], ['Die, creature!'], `It t'inks it's a match for Toban, does it?`]]);
            expect(hurt()).toBe(5);
            await each(GORAD, [
                [Stage.started, {}, [], [], 'Gorad is busy; try again later.'],
                [Stage.showedNails, {}, [], [`I don't know who you are.`], 'I am Gorad, and you are tiny.'],
                [Stage.showedNails, {}, [], ['A big, ugly creature.'], 'I hit you!'],
            ]);
            expect(hurt()).toBe(12);
        },
        PLAY,
    );

    it(
        'has each chief take what he waits for out of the hand, and nothing before he does',
        async () => {
            for (const [chief, wants, waits, gives] of [
                [OG, OGS_GOLD, bits('metOg'), Part.og],
                [GREW, TOOTH, GREWS(Asked.waits), Part.grew],
                [TOBAN, DRAGON_BONES, bits('metToban'), Part.toban],
            ] as const) {
                set(Stage.showedNails);
                carries(wants);
                expect(await shows(wants, chief)).toContain('Nothing interesting happens.');
                set(Stage.showedNails, { bits: waits });
                await shows(wants, chief);
                expect([chief, held(wants), held(gives)]).toEqual([chief, 0, 1]);
            }
        },
        PLAY,
    );

    it(
        `has Toban's chest shut without the key, and tells of the gold already had and of a full pack`,
        async () => {
            const { x, y, level } = nearest(TOBAN).position;
            const chest = async () => useObject(2790, 'Open', new Position(x, y, level));
            set(Stage.showedNails, { bits: bits('metOg') });
            carries();
            expect(await chest()).toContain('I think I need a key of some sort.');
            const withKey = async () => {
                await put(new Position(x, y, level));
                await takesInHand(TOBANS_KEY);
                await hero.clicks('Use', isObject(2790));
                return answers();
            };
            carries(TOBANS_KEY, OGS_GOLD);
            expect(await withKey()).toContain('You have already got the stolen gold.');
            await time.advance(20);
            fillPack(hero.player, { [TOBANS_KEY]: 1 });
            expect(await withKey()).toContain(`But you don't have the free space to hold it.`);
        },
        PLAY,
    );

    it(
        'has the guards of both gates and of the wall answer who they know and who they do not',
        async () => {
            const said = async (stage: QuestKey, state: WatchState, key: string, guard: string) => {
                set(stage, state);
                carries(key);
                return shows(key, guard);
            };
            await each(GATE_GUARD, [
                [Stage.gaveRelic, {}, [], [], `It's the small creature;`],
                [Stage.hasRelic, { bits: bits('toldOfRelic') }, [], [], 'Why have you returned with no proof of companionship?'],
            ]);
            expect(lines.at(-1)).toBe('The guard pushes you back down the hill.');
            expect(await said(Stage.showedNails, {}, Part.og, GATE_GUARD)).toContain('It looks a bit like our Dalgroth...');
            expect(await said(Stage.showedNails, {}, ROCK_CAKE, GATE_GUARD)).toContain('Nothing interesting happens.');
            expect(await said(Stage.hasRelic, {}, RELIC, GATE_GUARD)).toContain(`Welcome to Gu'Tanoth,`);
            expect(await shows(RELIC, GATE_GUARD)).toContain(`Don't need anything from you, creature.`);

            await each(GOLD_GUARD, [
                [Stage.gaveRelic, { gold: Asked.given }, [], [], 'I know you, creature; you may pass.'],
                [Stage.gaveRelic, { gold: Asked.waits }, [], [], 'No gold, no passage.'],
            ]);
            expect(lines.at(-1)).toBe('The guard pushes you outside the city.');
            expect(await said(Stage.gaveRelic, { gold: Asked.waits }, GOLD_BAR, GOLD_GUARD)).toContain(`It's brought it! On your way.`);
            expect([held(GOLD_BAR), stateOf(hero.player).gold, where()]).toEqual([0, Asked.given, [2549, 3027]]);
            carries(GOLD_BAR);
            await shows(GOLD_BAR, GOLD_GUARD);
            expect([held(GOLD_BAR), where()]).toEqual([1, [2549, 3027]]);

            await each(WALL_GUARD, [
                [Stage.gaveRelic, { bits: WALL(Asked.given) }, [], [], 'This time we will let it go.'],
                [Stage.gaveRelic, { bits: WALL(Asked.waits) }, [], [], 'In that case shove off!'],
                [Stage.gaveRelic, {}, [], ['Not if I can help it.', `Okay, okay, I'm going.`], 'Back to whence you came!'],
            ]);
            expect(lines.at(-1)).toBe('The guard pushes you out of the city.');
            expect(await said(Stage.gaveRelic, {}, ROCK_CAKE, WALL_GUARD)).toContain('Why am I giving this cake to an ogre?');
            expect(await said(Stage.gaveRelic, {}, RELIC, WALL_GUARD)).toContain('The guard gives you a smack around the head.');
            expect(await said(Stage.gaveRelic, {}, SKAVID_MAP, WALL_GUARD)).toContain(
                'What do you seek to gain by giving me this rubbish?',
            );
            expect(99 - hero.player.skills.hitpoints.level).toBe(2);
            expect(await said(Stage.gaveRelic, { bits: WALL(Asked.waits) }, ROCK_CAKE, WALL_GUARD)).toContain('My favourite: rock cake!');
            expect([held(ROCK_CAKE), countOf(hero.player, 'wall')]).toEqual([0, Asked.given]);
        },
        PLAY,
    );

    it(
        'has the guards of the streets and of the enclave say what they say, and go for who provokes them',
        async () => {
            const MORE = 'Do you have any other riddles for me?';
            await each(CITY_GUARD, [
                [Stage.solvedRiddle, {}, [], [MORE, `I don't know...`], 'You! Now go, and bother me no more.)'],
                [Stage.solvedRiddle, {}, [], [MORE, 'A nice pizza?'], 'Think you are a comedian, eh?'],
                [
                    Stage.solvedRiddle,
                    {},
                    [SKAVID_MAP],
                    ['I have lost the map you gave me.'],
                    'Are you blind? What is that you are carrying?',
                ],
                [Stage.gaveRelic, {}, [], ['I am an ogre killer come to destroy you!'], 'I would like to see you try!'],
            ]);
            isGoneForBy(CITY_GUARD);
            await each('rs:ogre_guard:861', [[Stage.gaveRelic, {}, [], [], 'What do you want, small thing?']]);

            await each(ENCLAVE_GUARD, [
                [Stage.solvedRiddle, {}, [], [], 'Stop bothering me, minion!'],
                [Stage.hasSkavidCrystal, {}, [], ['I want to go in there.'], `How about 'no'?`],
            ]);
            isGoneForBy(ENCLAVE_GUARD);
            await each(ENCLAVE_GUARD, [
                [Stage.hasSkavidCrystal, {}, [], ['I want to rid the world of ogres.'], 'You dare mock me, creature!'],
            ]);
            isGoneForBy(ENCLAVE_GUARD);
            expect(await useObject(2804, 'Enter', nearest(ENCLAVE_GUARD).position)).toContain(`No you don't!`);
            isGoneForBy(ENCLAVE_GUARD);
        },
        PLAY,
    );

    it(
        'has the skavids speak to who knows no word of theirs, some, and all',
        async () => {
            await each(SCARED, [
                [Stage.solvedRiddle, { bits: bits('knowsWords') }, [SKAVID_MAP], [], 'Master, how are you doing learning our language?'],
                [Stage.solvedRiddle, { bits: WORDS }, [SKAVID_MAP], [], 'You should speak to the mad ones in their cave.'],
                ['complete', { bits: WORDS }, [SKAVID_MAP], [], 'You did well to understand our language.'],
            ]);
            for (const teacher of TEACHERS) {
                await each(teacher, [
                    [Stage.solvedRiddle, {}, [SKAVID_MAP], [], `You don't know any skavid words yet!`],
                    [Stage.solvedRiddle, { bits: WORDS }, [SKAVID_MAP], [], 'You have already talked to this skavid.'],
                    ['complete', { bits: WORDS }, [SKAVID_MAP], [], 'You have already learned the skavid language.'],
                ]);
            }
            await each(MAD, [
                [
                    Stage.solvedRiddle,
                    { bits: bits('knowsWords', 'ar') },
                    [SKAVID_MAP],
                    [],
                    `It seems you haven't learned enough of their language yet...`,
                ],
            ]);
            expect(has(hero.player, 'nod')).toBe(false);
        },
        PLAY,
    );

    it(
        'is blasted by a shaman who is spoken to, and does nothing to him with a plain potion, too little Magic or anything else',
        async () => {
            set(Stage.hasPotion);
            await each(SHAMAN, [[Stage.hasPotion, {}, [], [], 'How dare you talk to us.']]);
            expect(lines.slice(-2)).toEqual(['A magic blast comes from the shaman.', 'You are badly injured by the blast.']);
            expect(99 - hero.player.skills.hitpoints.level).toBe(20);
            const uses = async (key: string) => {
                set(Stage.hasPotion);
                carries(key);
                const said = await shows(key, SHAMAN);
                expect([key, held(key), countOf(hero.player, 'shamans')]).toEqual([key, 1, 0]);
                return said;
            };
            expect(await uses(OGRE_POTION)).toContain('I better go back to the wizards about this!');
            expect(await uses(SKAVID_MAP)).toContain('Nothing interesting happens.');
            hero.player.skills.setLevel('magic', 13);
            expect(await uses('rs:magic_ogre_potion')).toContain('You need a Magic level of 14 or over to use this potion.');
            hero.player.skills.setLevel('magic', 60);
        },
        PLAY,
    );

    it(
        'has the rock and the robe say why they give nothing',
        async () => {
            const mines = async (state: WatchState, ...carried: string[]) => {
                set(Stage.hasPotion, state);
                carries(...carried);
                return useObject(2816, 'Mine', BY_ROCK);
            };
            const ALL = { bits: SHAMANS(ALL_SHAMANS) };
            const PICKAXE = 'rs:rune_pickaxe';
            expect(await useObject(2816, 'Prospect', BY_ROCK)).toContain('You examine the rock for ores...');
            await time.advance(3);
            expect(lines.at(-1)).toBe('The rock contains a crystal!');
            expect(await mines({ bits: SHAMANS(5) }, PICKAXE)).toContain('Perhaps it is linked with the shamans in some strange way?');
            expect(await mines(ALL, PICKAXE, Crystal.rock)).toContain('There is no benefit to getting another.');
            expect(await mines(ALL)).toContain('You do not have a pickaxe that you can use with your current Mining level.');
            hero.player.skills.setLevel('mining', 39);
            expect(await mines(ALL, PICKAXE)).toContain('You need at least level 40 Mining to mine this rock.');
            hero.player.skills.setLevel('mining', 60);

            hero.player.bank.clear();
            hero.player.bank.add({ itemId: gameId(Crystal.rock), amount: 1 });
            hero.player.bank.add({ itemId: gameId(Crystal.shaman), amount: 1 });
            expect(await mines(ALL, PICKAXE)).toContain('I already have this crystal in the bank.');
            const cried = jest.spyOn(hero.player, 'forceChat');
            carries('rs:shaman_robe');
            await time.advance(1);
            const robe = (await hero.channel.look(1)).inventory.find(({ id }) => id === gameId('rs:shaman_robe'))!;
            await hero.channel.click(robe.ref, 'Search');
            await time.advance(2);
            expect(cried).toHaveBeenCalledWith('I already have this in my bank.');
            expect(held(Crystal.shaman)).toBe(0);
            cried.mockRestore();
            hero.player.bank.clear();
        },
        PLAY,
    );

    it(
        'wants Herblore of the potion, and ground bones',
        async () => {
            const mixes = async (one: string, onto: string) => {
                await put(AT_TOP);
                carries(one, onto);
                const vial = async () => (await hero.channel.look(1)).inventory.find(({ id }) => id === gameId(onto))!.ref;
                await takesInHand(one);
                await hero.channel.click(await vial(), 'Use');
                return answers();
            };
            set(Stage.knowsPotion);
            hero.player.skills.setLevel('herblore', 13);
            expect(await mixes('rs:jangerberries', 'rs:unfinished_potion')).toContain('You need a Herblore level of 14 or above');
            hero.player.skills.setLevel('herblore', 40);
            expect(await mixes('rs:bones_bat', 'rs:vial:2390')).toContain('The bat bones are too bulky to fit into the vial.');
        },
        PLAY,
    );

    it(
        'finds nothing in the bushes too early, too late or twice, nor under the rocks of the dark cave, and comes up in Yanille by the hole',
        async () => {
            const BY = { bare: new Position(2543, 3124, 0), nails: new Position(2545, 3134, 0), dagger: new Position(2550, 3135, 0) };
            const WHY = 'I am not sure why I am searching this bush.';
            const cried = jest.spyOn(hero.player, 'forceChat');
            set(Stage.notStarted);
            carries();
            expect(await useObject(2799, 'Search', BY.nails)).toBe('');
            expect(cried).toHaveBeenCalledWith(WHY);
            expect(await useObject(2800, 'Search', BY.dagger)).toContain(WHY);
            expect(await useObject(2798, 'Search', BY.bare)).toContain(WHY);
            set(Stage.started);
            expect(await useObject(2798, 'Search', BY.bare)).toContain('Hmmm, nothing here.');
            await useObject(2799, 'Search', BY.nails);
            expect(await useObject(2799, 'Search', BY.nails)).toContain('I have already searched this place.');
            expect(held('rs:finger_nails')).toBe(1);

            expect(await useObject(2835, 'Search', new Position(2512, 9416, 0))).toContain(`There's nothing here.`);
            const before = hero.player.skills.agility.exp;
            expect(await useObject(2823, 'Climb-down', new Position(2530, 9414, 0))).toContain(
                `So that's how the skavids are getting into Yanille!`,
            );
            expect([where(), hero.player.skills.agility.exp - before]).toEqual([[2585, 3108], 4]);
            cried.mockRestore();
        },
        PLAY,
    );
});
