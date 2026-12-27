import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import {
    ARMADYLS_PENDANT,
    LIMPWURT_ROOT,
    LUCIEN,
    QUEST_ID,
    STAFF,
    Stage,
    WARRIOR,
    hasServedLucien,
    isDone,
    stageOf,
} from '@plugins/quests/temple-of-ikov/stages';
import type { EntityView } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { Fighter } from './util/cut-short';
import { fillPack, lyingAbout } from './util/full-pack';
import { told } from './util/told';

/**
 * Temple of Ikov for Lucien, and cut short: gone at every stage, in the lava, in the trap, before the Fire Warrior, over the lava and while
 * Lucien speaks his last; the staff taken under the Guardians' eyes and behind their backs; and a pack without room.
 * plans/server/review/ikov-should-be-so.md.
 */
describe('Temple of Ikov, for Lucien and cut short', () => {
    const PLAY = 900_000;
    const CONTINUE = 'Click here to continue';
    const AT_INN = new Position(2573, 3320, 0);
    const EAST_OF_BRIDGE = new Position(2652, 9828, 0);
    const BY_TRAP_LEVER = new Position(2665, 9854, 0);
    const BY_WARRIORS_DOOR = new Position(2646, 9870, 0);
    const WITH_WINELDA = new Position(2655, 9874, 0);
    /** Behind the table it lies on. */
    const BY_THE_STAFF = new Position(2638, 9907, 0);
    const AT_LUCIENS = new Position(3176, 3478, 0);

    let scene: Scene;
    let time: Lockstep;
    let hero: Fighter;

    const stage = () => stageOf(hero.player);
    const held = (key: string) => hero.player.inventory.amount(gameId(key));
    const where = () => ({ x: hero.player.position.x, y: hero.player.position.y });
    const set = (progress: QuestKey) => {
        Object.assign(hero.player.getQuest(QUEST_ID), { progress, complete: progress === 'complete' });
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
        for (let step = 0; step < 60 && !(await box()).includes(last); step++) {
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
    const takesStaff = async () => {
        const lies = (await hero.channel.look(8)).groundItems.find(({ id }) => id === gameId(STAFF))!;
        await hero.channel.click(lies.ref, 'Take');
        await time.advance(4);
    };
    const guardians = (): Npc[] => scene.world.npcList.filter(npc => npc?.exists && npc.key.startsWith('rs:guardian_of_armadyl'));

    /** For Armadyl, and up to his last words. */
    const beatsLucien = async (): Promise<Npc> => {
        const { metadata } = hero.player.getQuest(QUEST_ID);
        Object.keys(metadata).forEach(key => delete metadata[key]);
        set(Stage.helpsArmadyl);
        carries(ARMADYLS_PENDANT);
        await put(AT_LUCIENS);
        await hero.channel.openTab(3);
        await time.advance(1);
        await hero.channel.click(`item:${hero.player.inventory.findIndex(gameId(ARMADYLS_PENDANT))}`, 'Wear');
        await time.advance(2);
        const lucien = scene.world.findNpcsByKey(LUCIEN.atHouse).find(({ exists }) => exists)!;
        await hero.clicks('Attack', isNamed('Lucien'));
        for (let tick = 0; tick < 150 && !(await box()).includes('You have defeated me for now!'); tick++) {
            await time.advance(1);
        }
        expect(await box()).toContain('You have defeated me for now!');
        return lucien;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 27, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const at = { x: AT_INN.x, y: AT_INN.y, level: 0 };
        scene.placePlayer({ at });
        scene.placeSecondPlayer({
            at,
            skills: { hitpoints: 99, defence: 99, attack: 90, strength: 90, thieving: 30 },
            settings: { autoRetaliateEnabled: false },
        });
        const begun = await scene.begin();
        ({ time } = begun);
        hero = new Fighter(scene, time, begun.second!);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is kept at every stage',
        async () => {
            for (const at of Object.values(Stage)) {
                set(at);
                await leavesAndComesBack();
                expect(stage()).toBe(at);
            }
        },
        PLAY,
    );

    it(
        'has the pendant at the feet without room, and another only when it is lost',
        async () => {
            set(Stage.notStarted);
            fillPack(hero.player);
            await put(AT_INN);
            await hero.clicks('Talk-to', isNamed('Lucien'));
            await readsUntil('Lucien has given you a pendant!', ["I'm a mighty hero!", 'That sounds like a laugh!']);
            expect([stage(), lyingAbout(hero.player, 'rs:pendant_of_lucien')]).toEqual([Stage.started, 1]);
            carries('rs:pendant_of_lucien');
            await put(AT_INN);
            await hero.clicks('Talk-to', isNamed('Lucien'));
            await readsUntil('My patience grows thin hero!');
            carries();
            await put(AT_INN);
            await hero.clicks('Talk-to', isNamed('Lucien'));
            await readsUntil('Lucien has given you another pendant!');
            expect(held('rs:pendant_of_lucien')).toBe(1);
        },
        PLAY,
    );

    it(
        'leaves nobody held in the lava or in the trap',
        async () => {
            carries('rs:iron_platebody');
            await put(EAST_OF_BRIDGE);
            const lines = told(hero.player);
            await hero.channel.walkTo(2647, 9828);
            await until(() => lines.includes('The bridge gives way under your weight!'));
            await leavesAndComesBack();
            await time.advance(6);
            expect(hero.stands().held).toBe(false);
            const { x } = where();
            await hero.channel.walkTo(2646, 9828).catch(() => null);
            await time.advance(8);
            expect(where().x).not.toBe(x);

            set(Stage.started);
            hero.heal();
            await put(BY_TRAP_LEVER);
            // Not thief enough
            await hero.clicks('Search for traps', isObject(91));
            await readsUntil('You find nothing.');
            await put(BY_TRAP_LEVER);
            await hero.clicks('Pull', isObject(91));
            await until(() => where().x === 2682);
            await leavesAndComesBack();
            await time.advance(6);
            expect([hero.stands().held, where().x, stage()]).toEqual([false, 2682, Stage.started]);
        },
        PLAY,
    );

    it(
        'has the Fire Warrior still there after a logout before his door, and the camera one’s own',
        async () => {
            set(Stage.pulledLever);
            await put(BY_WARRIORS_DOOR);
            await hero.clicks('Open', isObject(93));
            await until(() => hero.player.camera.active, 8);
            await time.advance(3);
            await leavesAndComesBack();
            expect([hero.player.camera.active, hero.stands().held]).toEqual([false, false]);
            const there = () => scene.world.findNpcsByKey(WARRIOR).filter(({ exists }) => exists);
            expect(there()).toHaveLength(1);
            await put(BY_WARRIORS_DOOR);
            await hero.clicks('Open', isObject(93));
            await until(() => where().y === 9869, 20);
            await until(() => !hero.player.camera.active, 8);
            // One is enough
            expect(there()).toHaveLength(1);
            there()[0].despawn();
        },
        PLAY,
    );

    it(
        'has paid Winelda once, though gone in the middle of her magic',
        async () => {
            set(Stage.metWinelda);
            hero.player.inventory.clear();
            for (let root = 0; root < 21; root++) {
                hero.player.giveItem(gameId(LIMPWURT_ROOT));
            }
            await put(WITH_WINELDA);
            await hero.clicks('Talk-to', isNamed('Winelda'));
            await (await readsUntil('Hold on tight!')).click(CONTINUE);
            await time.advance(3);
            await leavesAndComesBack();
            expect([stage(), held(LIMPWURT_ROOT), hero.stands().held]).toEqual([Stage.crossedLava, 1, false]);
            await put(WITH_WINELDA);
            await hero.clicks('Talk-to', isNamed('Winelda'));
            await (await readsUntil('We helps those that helps poor Winelda!')).click(CONTINUE);
            await until(() => where().x === 2664 && where().y === 9876);
        },
        PLAY,
    );

    it(
        'takes the staff from behind the Guardians’ backs, and not before their eyes',
        async () => {
            carries();
            await put(BY_THE_STAFF);
            guardians()[0].teleport(new Position(2637, 9908, 0));
            await time.advance(1);
            await takesStaff();
            expect([held(STAFF), guardians().some(npc => combatStateOf(npc).target === hero.player)]).toEqual([0, true]);
            await leavesAndComesBack();
            for (const each of guardians()) {
                each.despawn();
            }
            await put(BY_THE_STAFF);
            await takesStaff();
            expect(held(STAFF)).toBe(1);
            const lines = told(hero.player);
            await until(() => !!hero.player.instance.getTileModifications(new Position(2638, 9906, 0)).mods.worldItems.length, 120);
            await time.advance(2);
            await takesStaff();
            expect([held(STAFF), lines.includes('I already have the staff.')]).toEqual([1, true]);
        },
        PLAY,
    );

    it(
        'gives Lucien the staff, once, and is no friend of the Guardians afterwards',
        async () => {
            const { exp } = hero.player.skills.ranged;
            await put(AT_LUCIENS);
            await hero.clicks('Talk-to', isNamed('Lucien'));
            await readsUntil('I shall grant you much power!', ['Yes! Here it is.']);
            await leavesAndComesBack();
            expect([stage(), held(STAFF)]).toEqual([Stage.crossedLava, 1]);
            await put(AT_LUCIENS);
            await hero.clicks('Talk-to', isNamed('Lucien'));
            await (await readsUntil('I shall grant you much power!', ['Yes! Here it is.'])).click(CONTINUE);
            await until(() => isDone(hero.player), 5);
            expect([hasServedLucien(hero.player), held(STAFF), hero.player.skills.ranged.exp - exp]).toEqual([true, 0, 10_500]);
            await time.advance(3);
            const scroll = (await hero.channel.interfaces()).widgets.screen?.map(({ text }) => text).join(' ');
            expect(scroll).toContain('Temple of Ikov Quest completed for Lucien!');
            await leavesAndComesBack();
            expect([isDone(hero.player), hasServedLucien(hero.player)]).toEqual([true, true]);
        },
        PLAY,
    );

    it(
        'has done it for Armadyl though gone while Lucien speaks his last, and he falls all the same',
        async () => {
            const lucien = await beatsLucien();
            expect([lucien.exists, isDone(hero.player)]).toEqual([true, false]);
            await leavesAndComesBack();
            await time.advance(6);
            expect([isDone(hero.player), hasServedLucien(hero.player), lucien.exists]).toEqual([true, false, false]);
        },
        PLAY,
    );

    it(
        'has him fall though his last words are left standing, and the scroll come once they are clicked away',
        async () => {
            await until(() => scene.world.findNpcsByKey(LUCIEN.atHouse).some(({ exists }) => exists), 150);
            hero.player.equipment.clear();
            const lucien = await beatsLucien();
            await time.advance(90);
            expect([lucien.exists, isDone(hero.player)]).toEqual([true, false]);
            await until(() => !lucien.exists, 20);
            expect(isDone(hero.player)).toBe(true);
            expect(await box()).toContain('You have defeated me for now!');
            await new Conversation(hero.channel, time).click(CONTINUE);
            await time.advance(3);
            const scroll = (await hero.channel.interfaces()).widgets.screen?.map(({ text }) => text).join(' ');
            expect(scroll).toContain('Temple of Ikov Quest completed for Armadyl!');
        },
        PLAY,
    );
});
