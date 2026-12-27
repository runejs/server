import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import { Position } from '@engine/world/position';
import {
    ALOMONE,
    ARMOUR,
    COINS,
    HAZEEL,
    JONES,
    MARK,
    POISON,
    QUEST_ID,
    SCROLL,
    type Side,
    Stage,
    isDone,
    isForHazeel,
    stageOf,
} from '@plugins/quests/hazeel-cult/stages';
import type { EntityView } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { Fighter } from './util/cut-short';
import { atFeet, fillPack } from './util/full-pack';

/**
 * Hazeel Cult cut short: gone at every stage of both sides, before a side is taken, in the middle of the slander, of the proof and of Hazeel's
 * thanks; armour lost and found again; and a pack without room. plans/server/review/hazeel-should-be-so.md.
 */
describe('Hazeel Cult, cut short', () => {
    const PLAY = 900_000;
    const CONTINUE = 'Click here to continue';
    const WITH_CLIVET = new Position(2566, 9682, 0);
    const WITH_ALOMONE = new Position(2608, 9671, 0);
    const UPSTAIRS = new Position(2574, 3269, 1);
    const CERIL = 'Ceril Carnillean';

    let scene: Scene;
    let time: Lockstep;
    let hero: Fighter;

    const stage = () => stageOf(hero.player);
    const held = (key: string) => hero.player.inventory.amount(gameId(key));
    const set = (progress: QuestKey, side?: Side) => {
        const quest = hero.player.getQuest(QUEST_ID);
        Object.assign(quest, { progress, complete: progress === 'complete' });
        quest.metadata.side = side;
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
        for (let step = 0; step < 120 && !(await box()).includes(last); step++) {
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

    beforeAll(async () => {
        scene = await Scene.create({ seed: 225, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const at = { x: WITH_CLIVET.x, y: WITH_CLIVET.y, level: 0 };
        scene.placePlayer({ at });
        scene.placeSecondPlayer({
            at,
            skills: { hitpoints: 80, defence: 80, attack: 70, strength: 70 },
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
        'is kept at every stage of both sides',
        async () => {
            for (const side of ['ceril', 'hazeel'] as const) {
                for (const at of [Stage.tookSide, Stage.didTask, Stage.gaveOrFound]) {
                    set(at, side);
                    await leavesAndComesBack();
                    expect([stage(), isForHazeel(hero.player)]).toEqual([at, side === 'hazeel']);
                }
            }
        },
        PLAY,
    );

    it(
        'has taken no side until the last word, and is given what is lost again',
        async () => {
            set(Stage.metClivet);
            carries();
            await put(WITH_CLIVET);
            await hero.clicks('Talk-to', isNamed('Clivet'));
            await readsUntil('Here. Take this poison.', ['What do you mean?', 'So what would I have to do?', 'Ok, count me in.']);
            await leavesAndComesBack();
            expect([stage(), held(POISON)]).toEqual([Stage.metClivet, 0]);

            set(Stage.tookSide, 'hazeel');
            await put(WITH_CLIVET);
            await hero.clicks('Talk-to', isNamed('Clivet'));
            await readsUntil("Take this and don't mess up this time.");
            expect(held(POISON)).toBe(1);

            set(Stage.pouredPoison, 'hazeel');
            fillPack(hero.player);
            await put(WITH_CLIVET);
            await hero.clicks('Talk-to', isNamed('Clivet'));
            await readsUntil('How does this amulet help do that then?');
            expect(atFeet(hero.player, MARK)).toBe(1);
        },
        PLAY,
    );

    it(
        'has the armour off Alomone again once it is lost',
        async () => {
            set(Stage.didTask, 'ceril');
            carries();
            const alomone = () => scene.world.findNpcsByKey(ALOMONE).find(({ exists }) => exists);
            const lies = () =>
                scene.world.globalInstance
                    .getTileModifications(fell)
                    .mods.worldItems.some(({ itemId, owner }) => itemId === gameId(ARMOUR) && owner === hero.player);
            let fell = WITH_ALOMONE;
            await put(WITH_ALOMONE);
            const him = alomone()!;
            await hero.clicks('Attack', isNamed('Alomone'));
            await until(() => {
                if (him.exists) {
                    fell = him.position.copy();
                }
                return !him.exists;
            }, 200);
            await time.advance(1);
            expect([lies(), stage()]).toEqual([true, Stage.didTask]);
        },
        PLAY,
    );

    it(
        'is paid for the slander though gone in the middle of it',
        async () => {
            set(Stage.didTask, 'ceril');
            carries(ARMOUR);
            await put(UPSTAIRS);
            await hero.clicks('Talk-to', isNamed(CERIL));
            await readsUntil("It wasn't me m'lud.");
            expect(held(ARMOUR)).toBe(0);
            await leavesAndComesBack();
            expect([stage(), held(COINS), hero.stands().held]).toEqual([Stage.gaveOrFound, 5, false]);
        },
        PLAY,
    );

    it(
        'may prove it again, when gone before the end',
        async () => {
            const search = async (last: string) => {
                await put(UPSTAIRS);
                await hero.clicks('Open', isObject(2850)).catch(() => undefined);
                await time.advance(4);
                await hero.clicks('Search', isObject(2851));
                return readsUntil(last);
            };
            await search('You called m');
            await leavesAndComesBack();
            expect(stage()).toBe(Stage.gaveOrFound);
            const before = held(COINS);
            await (await search('Feel free to stop by anytime adventurer!')).click(CONTINUE);
            await until(() => isDone(hero.player), 5);
            expect(held(COINS) - before).toBe(2000);
            const upstairs = () => scene.world.findNpcsByKey(JONES).filter(({ exists, position }) => exists && position.level === 1);
            expect(upstairs()).toHaveLength(0);
            // Another has his place
            await until(() => upstairs().length === 1, 200);

            // Once he is led away it is proven, though the thanks are not heard out
            set(Stage.gaveOrFound, 'ceril');
            const coins = held(COINS);
            await search('It looks like I am indebted to you');
            expect(stage()).toBe(Stage.gaveOrFound);
            await leavesAndComesBack();
            expect([isDone(hero.player), held(COINS) - coins]).toEqual([true, 2000]);
        },
        PLAY,
    );

    it(
        'is paid by Hazeel though gone while he speaks, and he is gone too',
        async () => {
            set(Stage.gaveOrFound, 'hazeel');
            carries(SCROLL);
            const before = hero.player.skills.thieving.exp;
            await put(WITH_ALOMONE);
            await until(() => scene.world.findNpcsByKey(ALOMONE).some(({ exists }) => exists), 150);
            await hero.clicks('Talk-to', isNamed('Alomone'));
            await readsUntil('My loyal followers. I have pride in you all.');
            expect(scene.world.findNpcsByKey(HAZEEL).filter(({ exists }) => exists)).toHaveLength(1);
            await leavesAndComesBack();
            await time.advance(6);
            expect(scene.world.findNpcsByKey(HAZEEL).filter(({ exists }) => exists)).toHaveLength(0);
            expect([isDone(hero.player), held(SCROLL), held(COINS), hero.player.skills.thieving.exp - before]).toEqual([
                true,
                0,
                2000,
                1500,
            ]);
        },
        PLAY,
    );
});
