import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import {
    CATTLEPROD,
    FEED,
    FLOCKS,
    JACKET,
    QUEST_ID,
    Sheep,
    Stage,
    TROUSERS,
    isDone,
    stageOf,
    stateOfSheep,
} from '@plugins/quests/sheep-herder/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { Fighter } from './util/cut-short';
import { atFeet, fillPack } from './util/full-pack';

/**
 * Sheep Herder cut short: gone at every stage, under the leap, under the feed's box and before the dust; a pack without room at every gift; and two
 * herders at one flock. plans/server/review/quest-sheep-herder.md, 19 to 23.
 */
describe('Sheep Herder, cut short', () => {
    const PLAY = 900_000;
    const CONTINUE = 'Click here to continue';
    const [FLOCK] = FLOCKS;
    const WITH_HALGRIVE = new Position(2617, 3298, 0);
    const WITH_ORBON = new Position(2614, 3305, 0);
    const BEFORE_GATE = new Position(2593, 3362, 0);
    const BEHIND_IT = new Position(2592, 3362, 0);
    const BESIDE_IT = new Position(2593, 3363, 0);
    const [PEN_X, PEN_Y] = FLOCK.pen;
    const IN_PEN = new Position(PEN_X, PEN_Y - 1, 0);
    const BY_INCINERATOR_WITHIN = 8;
    const INVENTORY = 3;
    const PEN_STAYS = 150;

    let scene: Scene;
    let time: Lockstep;
    let hero: Fighter;
    let friend: Fighter;

    const them = (): Player => scene.world.findPlayer(scene.username)!;
    const held = (key: string, who = hero.player) => who.inventory.amount(gameId(key));
    const set = (progress: QuestKey, sheep: number[] = FLOCKS.map(() => Sheep.roams), who = hero.player) => {
        const quest = who.getQuest(QUEST_ID);
        Object.assign(quest, { progress, complete: progress === 'complete' });
        quest.metadata.sheep = sheep;
        who.sendQuestVarps(QUEST_ID);
    };
    const carries = (who: Player, ...keys: string[]) => {
        who.inventory.clear();
        keys.forEach(key => who.giveItem({ itemId: gameId(key), amount: 1 }));
    };
    const isDressed = (who: Player) => {
        who.equipment.set(equipmentIndex('torso'), { itemId: gameId(JACKET), amount: 1 });
        who.equipment.set(equipmentIndex('legs'), { itemId: gameId(TROUSERS), amount: 1 });
        who.equipment.set(equipmentIndex('main_hand'), { itemId: gameId(CATTLEPROD), amount: 1 });
    };
    const until = async (done: () => boolean | Promise<boolean>, most = 40) => {
        for (let wait = 0; wait < most && !(await done()); wait++) {
            await time.advance(1);
        }
        expect(await done()).toBe(true);
    };
    const put = async (at: Position, who = hero.player) => {
        who.interfaceState.closeAllSlots();
        who.teleport(at.copy());
        await time.advance(2);
    };
    const leavesAndComesBack = async () => {
        await hero.isTakenOut();
        await hero.comesBack();
    };
    const box = async (channel: PlayerChannel) => (await new Conversation(channel, time).text()).join(' ');
    const boxSays = (text: string, channel = hero.channel) => until(async () => (await box(channel)).includes(text));
    const uses = async (who: Fighter, key: string, target: { npc?: Npc; name?: string }) => {
        await who.channel.openTab(INVENTORY);
        await time.advance(1);
        const carried = (await who.channel.look(0)).inventory.find(({ id }) => id === gameId(key))!;
        await who.channel.click(carried.ref, 'Use');
        const ref = target.npc
            ? `npc:${target.npc.worldIndex}`
            : (await who.channel.look(12)).entities.find(({ name }) => name === target.name)!.ref;
        const { options } = await who.channel.menuFor(ref);
        await who.channel.click(ref, options.find(option => option.startsWith('Use'))!);
    };
    const those = () => scene.world.findNpcsByKey(FLOCK.sheep).filter(({ exists }) => exists);
    const penned = () => those().filter(({ position: { x, y } }) => x >= 2595 && x <= 2609 && y >= 3351 && y <= 3364);
    /** One of the flock set before the gate, and prodded over it. */
    const prodsOneIn = async (who: Fighter, channelOwner: Player) => {
        await put(BEHIND_IT, channelOwner);
        const sheep = those().find(each => !penned().includes(each))!;
        sheep.haltRandomMovement();
        sheep.teleport(BEFORE_GATE.copy());
        await time.advance(2);
        await who.clicks('Prod', ({ ref }) => ref === `npc:${sheep.worldIndex}`);
        return sheep;
    };
    const nobodyInPen = () => until(() => penned().length === 0, PEN_STAYS + 10);
    const talksUntil = async (name: string, at: Position, last: string, choices: string[] = []) => {
        const talk = new Conversation(hero.channel, time);
        await put(at);
        await hero.clicks('Talk-to', entity => entity.type === 'npc' && entity.name === name);
        const left = [...choices];
        for (let step = 0; step < 60 && !(await box(hero.channel)).includes(last); step++) {
            const shown = await talk.text();
            const choice = left.find(each => shown.includes(each));
            if (choice) {
                left.splice(left.indexOf(choice), 1);
            }
            await talk.click(choice ?? CONTINUE).catch(() => time.advance(1));
        }
        expect(await box(hero.channel)).toContain(last);
        await time.advance(1);
        return talk;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 61, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const at = { x: WITH_HALGRIVE.x, y: WITH_HALGRIVE.y, level: 0 };
        scene.placePlayer({ at });
        scene.placeSecondPlayer({ at });
        const begun = await scene.begin();
        ({ time } = begun);
        hero = new Fighter(scene, time, begun.second!);
        friend = new Fighter(scene, time, begun.player);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is kept at every stage, with each sheep as far as it has come (19)',
        async () => {
            const sheep = [Sheep.burnt, Sheep.fed, Sheep.penned, Sheep.roams];
            for (const at of Object.values(Stage)) {
                set(at, sheep);
                await leavesAndComesBack();
                expect([stageOf(hero.player), FLOCKS.map(flock => stateOfSheep(hero.player, flock))]).toEqual([at, sheep]);
                expect((await hero.channel.varp(61)).value).toBe((6 << 1) | (2 << 4) | (1 << 7));
            }
        },
        PLAY,
    );

    it(
        'gives feed and suit once, at the feet of whoever has no room, and nothing before their box is read (23)',
        async () => {
            set(Stage.notStarted);
            fillPack(hero.player);
            const gives = 'The councillor gives you some poisoned sheep feed.';
            await talksUntil('Councillor Halgrive', WITH_HALGRIVE, gives, ["What's wrong?", 'I can do that for you.']);
            await leavesAndComesBack();
            expect([stageOf(hero.player), atFeet(hero.player, FEED)]).toEqual([0, 0]);
            const talk = await talksUntil('Councillor Halgrive', WITH_HALGRIVE, gives, ["What's wrong?", 'I can do that for you.']);
            await talk.click(CONTINUE);
            await until(() => stageOf(hero.player) === Stage.needsSuit, 5);
            expect(atFeet(hero.player, FEED)).toBe(1);

            fillPack(hero.player, { 'rs:coins': 100 });
            await talksUntil('Doctor Orbon', WITH_ORBON, 'He hands over a protective suit.', ["Ok, I'll take it."]);
            // The purse is empty, and so there is room for one of the two
            expect([held('rs:coins'), held(JACKET), atFeet(hero.player, TROUSERS)]).toEqual([0, 1, 1]);
            await leavesAndComesBack();
            expect([stageOf(hero.player), held(JACKET)]).toEqual([Stage.herdsSheep, 1]);
        },
        PLAY,
    );

    it(
        'sells no suit to who has too little for it (16)',
        async () => {
            set(Stage.needsSuit);
            carries(hero.player);
            hero.player.giveItem({ itemId: gameId('rs:coins'), amount: 99 });
            await talksUntil('Doctor Orbon', WITH_ORBON, 'When you can find the money come back here.', ["Ok, I'll take it."]);
            expect([held('rs:coins'), held(JACKET), stageOf(hero.player)]).toEqual([99, 0, Stage.needsSuit]);
        },
        PLAY,
    );

    it(
        'has the sheep over the gate though who prodded it is gone, and stand there 150 ticks (4, 20)',
        async () => {
            set(Stage.herdsSheep);
            carries(hero.player, FEED);
            isDressed(hero.player);
            const flock = those().length;
            const sheep = await prodsOneIn(hero, hero.player);
            await until(() => penned().includes(sheep), 6);
            await leavesAndComesBack();
            await until(() => penned().length === 1 && !sheep.exists, 6);
            const [stands] = penned();
            expect([stands.position.x, stands.position.y]).toEqual([PEN_X, PEN_Y]);
            const came = scene.world.currentTick;
            await until(() => !stands.exists, PEN_STAYS + 5);
            expect(scene.world.currentTick - came).toBeGreaterThanOrEqual(PEN_STAYS - 6);
            expect(scene.world.currentTick - came).toBeLessThanOrEqual(PEN_STAYS);
            await until(() => those().length === flock, 200);
        },
        PLAY,
    );

    it(
        'has it alive when gone under the box of the feed, and its bones once when gone under its fall (11, 20)',
        async () => {
            set(Stage.herdsSheep);
            carries(hero.player, FEED);
            isDressed(hero.player);
            await prodsOneIn(hero, hero.player);
            await until(() => stateOfSheep(hero.player, FLOCK) === Sheep.penned, 8);
            await time.advance(2);
            const [sheep] = penned();
            await put(IN_PEN);
            await uses(hero, FEED, { npc: sheep });
            await boxSays('You feed some poisoned sheep-food to the sheep.');
            await leavesAndComesBack();
            expect([sheep.exists, held(FEED)]).toEqual([true, 1]);
            await uses(hero, FEED, { npc: sheep });
            await boxSays('You feed some poisoned sheep-food to the sheep.');
            await time.advance(1);
            await new Conversation(hero.channel, time).click(CONTINUE);
            await time.advance(2);
            await leavesAndComesBack();
            await until(() => !sheep.exists, 5);
            const lying = (await hero.channel.look(4)).groundItems.filter(({ id }) => id === gameId(FLOCK.bones));
            expect(lying).toHaveLength(1);
        },
        PLAY,
    );

    it(
        'has the bones burnt though gone before they are dust (12, 21)',
        async () => {
            set(Stage.herdsSheep);
            carries(hero.player, FLOCK.bones);
            isDressed(hero.player);
            const { at } = (await hero.channel.look(BY_INCINERATOR_WITHIN)).entities.find(({ name }) => name === 'Incinerator')!;
            expect(Math.abs(at.x - hero.player.position.x)).toBeLessThanOrEqual(BY_INCINERATOR_WITHIN);
            await uses(hero, FLOCK.bones, { name: 'Incinerator' });
            await until(() => held(FLOCK.bones) === 0, 20);
            await leavesAndComesBack();
            expect([held(FLOCK.bones), stateOfSheep(hero.player, FLOCK)]).toEqual([0, Sheep.burnt]);
        },
        PLAY,
    );

    it(
        'has room for two herders with the same kind, each on a tile of its own (22)',
        async () => {
            await nobodyInPen();
            set(Stage.herdsSheep);
            set(Stage.herdsSheep, undefined, them());
            isDressed(hero.player);
            isDressed(them());
            await put(BESIDE_IT);
            await prodsOneIn(friend, them());
            await until(() => stateOfSheep(them(), FLOCK) === Sheep.penned, 8);
            await put(BESIDE_IT, them());
            await prodsOneIn(hero, hero.player);
            await until(() => stateOfSheep(hero.player, FLOCK) === Sheep.penned, 8);
            await time.advance(2);
            const tiles = penned().map(({ position: { x, y } }) => `${x},${y}`);
            expect(tiles).toHaveLength(2);
            expect(new Set(tiles).size).toBe(2);
        },
        PLAY,
    );

    it(
        'is paid once, by the last box alone, and at the feet of whoever has no room (18, 23)',
        async () => {
            set(
                Stage.herdsSheep,
                FLOCKS.map(() => Sheep.burnt),
            );
            fillPack(hero.player);
            const pays = 'further 3000 coins as a reward.';
            await talksUntil('Councillor Halgrive', WITH_HALGRIVE, pays);
            await leavesAndComesBack();
            expect([stageOf(hero.player), atFeet(hero.player, 'rs:coins')]).toEqual([Stage.herdsSheep, 0]);
            await (await talksUntil('Councillor Halgrive', WITH_HALGRIVE, pays)).click(CONTINUE);
            await until(() => isDone(hero.player), 5);
            expect(atFeet(hero.player, 'rs:coins')).toBe(3100);
        },
        PLAY,
    );
});
