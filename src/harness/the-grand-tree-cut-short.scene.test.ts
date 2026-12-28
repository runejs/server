import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import { Position } from '@engine/world/position';
import { hitpointsOf } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { ROOTS_AT } from '@plugins/quests/the-grand-tree/roots';
import {
    BARK,
    CHARLIE,
    DEMON,
    type FemiWas,
    GLOUGH,
    GLOUGHS_JOURNAL,
    GLOUGHS_KEY,
    HAZELMERES_SCROLL,
    ORDER,
    PLANS,
    QUEST_ID,
    ROCK,
    Stage,
    TRANSLATIONS,
    TWIGS,
    femiWas,
    stageOf,
} from '@plugins/quests/the-grand-tree/stages';
import type { EntityView, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { Fighter } from './util/cut-short';
import { fillPack } from './util/full-pack';
import { told } from './util/told';

/**
 * The Grand Tree cut short: gone at every stage, on the way down with the King, in the cell, in the air and in Glough's trap; killed by the
 * demon, and out of its reach; a wrong password and a wrong answer; Femi refused; things lost, and a pack without room.
 * plans/server/review/grandtree-should-be-so.md.
 */
describe('The Grand Tree, cut short', () => {
    const PLAY = 900_000;
    const CONTINUE = 'Click here to continue';
    const WITH_KING = new Position(2466, 3496, 0);
    const WITH_KING_BELOW = new Position(2465, 9896, 0);
    const WITH_HAZELMERE = new Position(2678, 3086, 1);
    const WITH_GLOUGH = new Position(2479, 3463, 1);
    const BY_CHEST = new Position(2482, 3463, 1);
    const CELL = new Position(2464, 3496, 3);
    const WITH_ERRDO = new Position(2465, 3500, 3);
    const WITH_ANITA = new Position(2390, 3514, 1);
    const AT_SHIPYARD = new Position(2944, 3041, 0);
    const IN_SHIPYARD = new Position(2946, 3041, 0);
    const ON_DOCKS = new Position(2998, 3043, 0);
    const BEFORE_GATE = new Position(2461, 3381, 0);
    const ON_TOWER = new Position(2486, 3465, 2);
    const NARNODE = 'King Narnode Shareen';

    let scene: Scene;
    let time: Lockstep;
    let hero: Fighter;
    let bystander: PlayerChannel;

    const stage = () => stageOf(hero.player);
    const held = (key: string) => hero.player.inventory.amount(gameId(key));
    const where = () => [hero.player.position.x, hero.player.position.y, hero.player.position.level];
    const set = (progress: QuestKey, femi?: FemiWas) => {
        const quest = hero.player.getQuest(QUEST_ID);
        Object.assign(quest, { progress, complete: progress === 'complete' });
        quest.metadata.femi = femi;
        hero.player.sendQuestVarps(QUEST_ID);
    };
    const carries = (...keys: string[]) => {
        hero.player.inventory.clear();
        keys.forEach(key => hero.player.giveItem({ itemId: gameId(key), amount: 1 }));
    };
    const until = async (done: () => boolean, most = 60) => {
        for (let wait = 0; wait < most && !done(); wait++) {
            await time.advance(1);
        }
        expect(done()).toBe(true);
    };
    const put = async (at: Position) => {
        hero.player.interfaceState.closeAllSlots();
        hero.player.teleport(at.copy());
        await time.advance(2);
    };
    const leavesAndComesBack = async () => {
        await hero.isTakenOut();
        await hero.comesBack();
    };
    const isObject =
        (id: number) =>
        (entity: EntityView): boolean =>
            entity.type === 'object' && entity.id === id;
    const isNamed =
        (name: string) =>
        (entity: EntityView): boolean =>
            entity.type === 'npc' && entity.name === name;
    const box = async () => (await new Conversation(hero.channel, time).text()).join(' ');
    /** Reads on, choosing these, until a box has this in it, and leaves that one open. */
    const readsUntil = async (last: string, choices: string[] = []) => {
        const talk = new Conversation(hero.channel, time);
        const wanted = [...choices];
        for (let step = 0; step < 160 && !(await box()).includes(last); step++) {
            const shown = await box();
            const choice = wanted.find(line => shown.includes(line) && !shown.includes(CONTINUE));
            if (choice) {
                wanted.splice(wanted.indexOf(choice), 1);
            }
            await talk.click(choice ?? CONTINUE).catch(() => time.advance(1));
        }
        expect(await box()).toContain(last);
        return talk;
    };
    const talksTo = async (name: string, at: Position, last: string, choices: string[] = []) => {
        await put(at);
        await hero.clicks('Talk-to', isNamed(name));
        await until(() => hero.player.interfaceState.chatboxWidget !== null);
        const talk = await readsUntil(last, choices);
        await talk.click(CONTINUE).catch(() => undefined);
        await time.advance(2);
    };
    const usesOn = async (key: string, id: number) => {
        await hero.channel.openTab(3);
        await time.advance(1);
        const ref = await hero.inReach('Examine', isObject(id));
        await hero.channel.click(`item:${hero.player.inventory.findIndex(gameId(key))}`, 'Use');
        await time.advance(1);
        const { menu } = await hero.channel.menuFor(ref);
        await hero.channel.click(ref, menu.find(row => row.option.startsWith('Use'))!.option);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 152, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const at = { x: WITH_KING.x, y: WITH_KING.y, level: 0 };
        scene.placePlayer({ at, skills: { attack: 90, strength: 90, defence: 90, hitpoints: 90 } });
        scene.placeSecondPlayer({
            at,
            skills: { hitpoints: 99, defence: 99, attack: 99, strength: 99, agility: 30, magic: 25 },
            settings: { autoRetaliateEnabled: false },
        });
        const begun = await scene.begin();
        ({ time, player: bystander } = begun);
        hero = new Fighter(scene, time, begun.second!);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is kept at every stage',
        async () => {
            for (const at of Object.values(Stage)) {
                set(at, 'helped');
                await leavesAndComesBack();
                expect([stage(), femiWas(hero.player)]).toEqual([at, 'helped']);
            }
        },
        PLAY,
    );

    it(
        'goes down with the King though they leave on the way, and is told there',
        async () => {
            set(Stage.notStarted);
            carries();
            await put(WITH_KING);
            await hero.clicks('Talk-to', isNamed(NARNODE));
            const talk = await readsUntil('Not here, follow me.', ["You seem worried, what's up?"]);
            await talk.click(CONTINUE);
            await until(() => hero.player.lock.locked);
            await leavesAndComesBack();
            expect([hero.player.lock.locked, stage()]).toEqual([false, Stage.notStarted]);
            // Up again with nothing begun, and down once more with the pack full
            await talksTo(NARNODE, WITH_KING_BELOW, "I'll show you the way back up.", ["I'm sorry, I don't want to get involved."]);
            await until(() => hero.player.position.y < 6400 && !hero.player.lock.locked);
            fillPack(hero.player);
            await talksTo(NARNODE, WITH_KING_BELOW, "Looks like you can't carry anymore.", ["I'd be happy to help!"]);
            expect(stage()).toBe(Stage.notStarted);
        },
        PLAY,
    );

    it(
        'is given again what they lost',
        async () => {
            set(Stage.started);
            carries();
            await talksTo(NARNODE, WITH_KING, 'I just hope he can help us in our hour of need!');
            expect([held(BARK), held(TRANSLATIONS)]).toEqual([1, 1]);
            set(Stage.heardHazelmere);
            carries();
            await talksTo('Hazelmere', WITH_HAZELMERE, 'Hazelmere has given you the scroll.');
            expect(held(HAZELMERES_SCROLL)).toBe(1);
            set(Stage.gotTwigs);
            carries(TRANSLATIONS, TWIGS[1]);
            await talksTo(NARNODE, WITH_KING, 'The King has given you some twigs lashed together.');
            expect(TWIGS.map(held)).toEqual([1, 1, 1, 1]);
        },
        PLAY,
    );

    it(
        'finds nothing with a full pack, and all of it with room',
        async () => {
            set(Stage.heardPrisoner);
            fillPack(hero.player);
            await put(new Position(2477, 3464, 1));
            await hero.clicks('Open', isObject(2434));
            await time.advance(4);
            await hero.clicks('Search', isObject(2435));
            await readsUntil("You don't have enough space to hold the journal.");
            expect([stage(), held(GLOUGHS_JOURNAL)]).toEqual([Stage.heardPrisoner, 0]);
            // A tick after the hands, and there to be opened again
            await hero.clicks('Close', isObject(2435));
            await time.advance(4);
            await hero.clicks('Open', isObject(2434));

            set(Stage.heardOfKey);
            await talksTo('Anita', WITH_ANITA, "You can't carry anymore.");
            carries();
            await talksTo('Anita', WITH_ANITA, 'No...thank you!');
            expect(held(GLOUGHS_KEY)).toBe(1);

            fillPack(hero.player, { [GLOUGHS_KEY]: 1 });
            await put(BY_CHEST);
            await usesOn(GLOUGHS_KEY, 2436);
            await readsUntil("You don't have enough space to hold the scroll.");
            expect([stage(), held(PLANS)]).toEqual([Stage.heardOfKey, 0]);

            set(Stage.foundPlans);
            fillPack(hero.player, { [PLANS]: 1 });
            await talksTo(NARNODE, WITH_KING, 'Put 4 things down and come back to me.');
            expect([stage(), held(PLANS)]).toEqual([Stage.foundPlans, 1]);
        },
        PLAY,
    );

    it(
        'may walk away from the guard, and is let out of the cell though they left it asleep',
        async () => {
            set(Stage.foundJournal);
            carries();
            await put(WITH_GLOUGH);
            await hero.clicks('Talk-to', isNamed('Glough'));
            await readsUntil('Come with me!');
            hero.player.interfaceState.closeAllSlots();
            await time.advance(8);
            expect([stage(), where()[2], hero.player.lock.locked]).toEqual([Stage.foundJournal, 1, false]);

            await hero.clicks('Talk-to', isNamed('Glough'));
            const talk = await readsUntil('Come with me!');
            await talk.click(CONTINUE);
            await until(() => hero.player.position.equals(CELL));
            await leavesAndComesBack();
            expect(where()).toEqual([CELL.x, CELL.y, CELL.level]);
            await time.advance(2);
            expect(scene.world.findNpcsByKey(CHARLIE).filter(({ exists }) => exists)).toHaveLength(1);
            await hero.clicks('Talk-to', isNamed('Charlie'));
            const freed = await readsUntil("I'm sorry again Traveller!");
            await freed.click(CONTINUE);
            expect([stage(), ...where()]).toEqual([Stage.outOfPrison, 2465, 3496, 3]);
        },
        PLAY,
    );

    it(
        'has landed though they leave in the air',
        async () => {
            set(Stage.outOfPrison);
            await put(WITH_ERRDO);
            await hero.clicks('Talk-to', isNamed('Captain Errdo'));
            const talk = await readsUntil("it'll be a rough ride.", ['Take me to Karamja please!']);
            await talk.click(CONTINUE);
            await until(() => hero.player.lock.locked);
            await leavesAndComesBack();
            expect([...where(), hero.player.lock.locked]).toEqual([2917, 3058, 0, false]);
        },
        PLAY,
    );

    it(
        'is set upon for a wrong password, by one who is himself again afterwards',
        async () => {
            set(Stage.outOfPrison);
            await put(AT_SHIPYARD);
            const worker = scene.world.findNpcsByKey('rs:shipyard_worker:675')[0];
            await hero.clicks('Open', isObject(2438));
            const talk = await readsUntil('You have no idea!', ['Glough sent me.', 'Ka.', 'Le.', 'Min.']);
            await talk.click(CONTINUE);
            await hero.isStruckAt();
            expect(worker.key).toBe('rs:shipyard_worker');
            expect(where()[0]).toBe(AT_SHIPYARD.x);
            // He holds them up again, though he fights them
            hero.heal();
            await hero.clicks('Open', isObject(2438));
            await until(() => hero.player.interfaceState.chatboxWidget !== null, 6);
            hero.heal();
            await time.advance(4);
            expect(where()[0]).toBe(AT_SHIPYARD.x);
            await put(WITH_KING);
            await until(() => worker.key === 'rs:shipyard_worker:675');
        },
        PLAY,
    );

    it(
        'lets anybody out of the shipyard, whom a ship may have brought',
        async () => {
            set(Stage.notStarted);
            await put(AT_SHIPYARD);
            await hero.clicks('Open', isObject(2438));
            await until(() => hero.player.interfaceState.chatboxWidget !== null);
            expect(await box()).toContain('The gate is locked.');
            await put(IN_SHIPYARD);
            await hero.clicks('Open', isObject(2438));
            await until(() => where()[0] < IN_SHIPYARD.x);
        },
        PLAY,
    );

    it(
        'has the order of a foreman who sees through them, once he is dead',
        async () => {
            set(Stage.outOfPrison);
            carries();
            await talksTo('Foreman', ON_DOCKS, "That's odd, considering she died last year.", ['Always arguing as usual!']);
            expect(where()[0]).toBeLessThan(2976);
            await hero.isStruckAt();
            await hero.clicks('Attack', isNamed('Foreman'));
            await until(() => stage() === Stage.hasOrder, 120);
            await time.advance(2);
            const lies = (await hero.channel.look(8)).groundItems.find(({ id }) => id === gameId(ORDER))!;
            await hero.channel.click(lies.ref, 'Take');
            await until(() => held(ORDER) === 1);
            // Lost, and asked for again: of the one on the docks, as he in the office is dead
            carries();
            await talksTo('Foreman', ON_DOCKS, 'give this order to Glough.', [
                'Sadly his wife is no longer with us!',
                'He loves worm holes.',
                'Anita.',
            ]);
            expect([held(ORDER), stage()]).toEqual([1, Stage.hasOrder]);
        },
        PLAY,
    );

    it(
        'pays Femi if they would not help her',
        async () => {
            set(Stage.notStarted);
            carries();
            await put(BEFORE_GATE);
            await hero.clicks('Open', isObject(190));
            const talk = await readsUntil("I'll do it myself.", ["Sorry, I'm a bit busy."]);
            await talk.click(CONTINUE);
            expect(femiWas(hero.player)).toBe('refused');
            set(Stage.hasOrder, 'refused');
            await talksTo('Femi', BEFORE_GATE, "That's a shame.");
            hero.player.giveItem({ itemId: gameId('rs:coins'), amount: 1200 });
            await talksTo('Femi', BEFORE_GATE, 'You give Femi 1000 coins', ['OK then, here you go.']);
            await until(() => hero.player.position.y > 3400);
            expect(held('rs:coins')).toBe(200);
        },
        PLAY,
    );

    it(
        'spells anything but TUZO for nothing',
        async () => {
            set(Stage.gotTwigs);
            carries(...TWIGS, TRANSLATIONS, 'rs:pot');
            await put(ON_TOWER);
            const lines = told(hero.player);
            await usesOn(TRANSLATIONS, 2440);
            await until(() => lines.includes('You cannot put that on a pillar.'));
            await usesOn('rs:pot', 2440);
            await until(() => held('rs:pot') === 0);
            for (const [twig, pillar] of [
                [TWIGS[1], 2440],
                [TWIGS[0], 2441],
                [TWIGS[2], 2442],
                [TWIGS[3], 2443],
            ] as const) {
                await usesOn(twig, pillar);
                await until(() => held(twig) === 0);
            }
            await time.advance(2);
            expect(stage()).toBe(Stage.gotTwigs);
        },
        PLAY,
    );

    it(
        'counts the twigs that lay there before they logged in again',
        async () => {
            const laysTwigs = async (from: number, to: number) => {
                for (let place = from; place < to; place++) {
                    await usesOn(TWIGS[place], 2440 + place);
                    await until(() => held(TWIGS[place]) === 0);
                }
            };
            set(Stage.gotTwigs);
            carries(...TWIGS);
            await put(ON_TOWER);
            await laysTwigs(0, 2);
            await leavesAndComesBack();
            await laysTwigs(2, 4);
            await time.advance(2);
            expect(stage()).toBe(Stage.openedTrapdoor);
        },
        PLAY,
    );

    /** Down into the trap, and read to the last of Glough's words. */
    const intoTrap = async () => {
        set(Stage.openedTrapdoor);
        hero.heal();
        await put(ON_TOWER);
        await hero.clicks('Open', isObject(2444));
        const talk = await readsUntil('meet my little friend!');
        await talk.click(CONTINUE);
        await until(() => scene.world.findNpcsByKey(DEMON).some(({ exists }) => exists));
        return scene.world.findNpcsByKey(DEMON).find(({ exists }) => exists)!;
    };

    it(
        'comes out of the trap with their own camera, and without a demon, though they leave in the middle of it',
        async () => {
            const demon = await intoTrap();
            await leavesAndComesBack();
            await time.advance(2);
            expect([demon.exists, hero.player.camera.active, hero.player.lock.locked, stage()]).toEqual([
                false,
                false,
                false,
                Stage.openedTrapdoor,
            ]);
        },
        PLAY,
    );

    it(
        'is told off for walking away from Glough, is up on the platform again, and meets him anew',
        async () => {
            set(Stage.openedTrapdoor);
            await put(ON_TOWER);
            await hero.clicks('Open', isObject(2444));
            await readsUntil("You're crazy Glough!");
            const { x, y } = hero.player.position;
            await hero.channel.clickTile(x - 2, y + 1);
            await until(() => hero.player.interfaceState.chatboxWidget !== null);
            await readsUntil("Pay attention when I'm talking to you!");
            await new Conversation(hero.channel, time).click(CONTINUE);
            await until(() => hero.player.position.level === 2);
            const at = hero.player.position;
            expect(Math.max(Math.abs(at.x - ON_TOWER.x), Math.abs(at.y - ON_TOWER.y))).toBeLessThanOrEqual(2);
            expect([stage(), scene.world.findNpcsByKey(GLOUGH).filter(({ position }) => position.y > 6400).length]).toEqual([
                Stage.openedTrapdoor,
                0,
            ]);
            const demon = await intoTrap();
            await put(WITH_KING);
            await until(() => !demon.exists);
        },
        PLAY,
    );

    it(
        'has Glough there though he is held up on his way, as by the rats, and one of him alone',
        async () => {
            const [from, to] = [9860, 9869];
            const row = await Promise.all(
                Array.from({ length: to - from }, (_, nth) =>
                    scene.world.spawnNpc('rs:man', new Position(2482, from + nth, 0), 'WEST', 0, null, { respawn: false }),
                ),
            );
            row.forEach(each => each.haltRandomMovement());
            const demon = await intoTrap();
            const below = scene.world.findNpcsByKey(GLOUGH).filter(({ position }) => position.y > 6400);
            expect(below).toHaveLength(1);
            row.forEach(each => each.despawn());
            await put(WITH_KING);
            await until(() => !demon.exists);
            await leavesAndComesBack();
            expect(below[0].exists).toBe(false);
        },
        PLAY,
    );

    it(
        'meets the demon anew after a death, and nobody else may strike it',
        async () => {
            // A rat beside the player keeps the demon a tile off for as long as it stands there: here there is none
            scene.world.npcList
                .filter(npc => npc?.exists && npc.key === 'rs:rat' && npc.position.y > 6400)
                .forEach(npc => scene.world.deregisterNpc(npc!));
            const demon = await intoTrap();
            await hero.isStruckAt();
            const other = scene.world.findPlayer(scene.username)!;
            const lines = told(other);
            other.teleport(new Position(2484, 9862, 0));
            await time.advance(2);
            const seen = (await bystander.look(12)).entities.find(isNamed('Black Demon'))!;
            await bystander.click(seen.ref, 'Attack');
            for (let wait = 0; wait < 20 && !lines.length; wait++) {
                hero.heal();
                await time.advance(1);
            }
            expect(lines).toContain("It's not after you...");
            other.teleport(WITH_KING.copy());
            await hero.dies();
            await until(() => !demon.exists);
            expect(stage()).toBe(Stage.openedTrapdoor);

            const again = await intoTrap();
            await hero.isStruckAt();
            await hero.teleports();
            await until(() => !again.exists);
            expect(stage()).toBe(Stage.openedTrapdoor);

            const last = await intoTrap();
            await hero.isStruckAt();
            dealDamage(last, { damage: hitpointsOf(last), source: hero.player });
            await until(() => stage() === Stage.beatDemon);
        },
        PLAY,
    );

    it(
        'finds the rock again when it is lost, and where there is room for it',
        async () => {
            set(Stage.searchesRoots);
            const nth = 9;
            hero.player.getQuest(QUEST_ID).metadata.root = nth;
            fillPack(hero.player);
            const [x, y] = ROOTS_AT[nth].split(',').map(Number);
            const isHere = (entity: EntityView): boolean => isObject(1986)(entity) && entity.at.x === x && entity.at.y === y;
            await put(new Position(x - 1, y, 0));
            await hero.clicks('Search', isHere);
            await readsUntil("You don't have enough space to hold the rock.");
            for (let time = 0; time < 2; time++) {
                carries();
                await put(new Position(x - 1, y, 0));
                await hero.clicks('Search', isHere);
                const talk = await readsUntil("You've found a Daconia Rock!");
                await talk.click(CONTINUE);
                await until(() => held(ROCK) === 1);
            }
            await talksTo(NARNODE, WITH_KING, 'You too, your highness!');
            await until(() => hero.player.getQuest(QUEST_ID).complete);
        },
        PLAY,
    );
});
