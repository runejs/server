import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import type { GolemState } from '@plugins/quests/the-golem/stages';
import type { EntityView, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { Fighter } from './util/cut-short';
import { atFeet, fillPack } from './util/full-pack';

/**
 * The Golem cut short: a window shut at every stage and in the middle of what goes on, talks walked away from, a pack without room, each
 * thing lost and had again, and two players at the golem, the door and the museum's case at once, each of whom sees their own.
 */
describe('The Golem, cut short', () => {
    const QUEST = 'rs:the_golem';
    const GOLEM = 'rs:unnamed_1907';
    const VARP = 437;
    const CONTINUE = 'Click here to continue';
    const INVENTORY_TAB = 3;
    const PLAY = 600_000;
    type Tile = { x: number; y: number; level?: number };

    const BY_BOOKCASE: Tile = { x: 3365, y: 3333 };
    const BOOKCASE: Tile = { x: 3366, y: 3332 };
    /** At the Exam Centre, north of the desert. */
    const OUT_OF_THE_SUN: Tile = BY_BOOKCASE;
    const BY_CURATOR: Tile = { x: 3257, y: 3448 };
    const BY_CASE: Tile = { x: 3260, y: 3452, level: 1 };
    const CASE: Tile = { x: 3261, y: 3450 };
    const IN_TEMPLE: Tile = { x: 2721, y: 4900 };
    const DOOR: Tile = { x: 2720, y: 4912 };
    const ALCOVE_B: Tile = { x: 2718, y: 4896 };
    const ALCOVE_D: Tile = { x: 2725, y: 4896 };
    const BY_THRONE: Tile = { x: 2719, y: 4911, level: 2 };
    const BY_MUSHROOMS: Tile = { x: 3494, y: 3088 };

    /** What the quest holds of somebody who has done all there is to do up to each stage. */
    const HEARD: Partial<GolemState> = { trail: 3, clay: 4, seenBelow: true };
    const BROUGHT: Partial<GolemState> = { ...HEARD, statuetteTaken: true, a: 1, b: 0, c: 0, d: 2 };
    const OPENED: Partial<GolemState> = { ...BROUGHT, b: 1 };
    const WAY: [QuestKey, Partial<GolemState>][] = [
        [0, { trail: 1 }],
        [1, { trail: 1, clay: 3 }],
        [2, { ...HEARD, trail: 2 }],
        [3, HEARD],
        [4, BROUGHT],
        [5, OPENED],
        [6, { ...OPENED, gems: true }],
        [7, { ...OPENED, gems: true }],
        ['complete', { ...OPENED, gems: true }],
    ];

    let scene: Scene;
    let time: Lockstep;
    let other: PlayerChannel;
    let hero: Fighter;

    const them = (): Player => scene.world.findPlayer(scene.username)!;
    const held = (key: string, who = hero.player) => who.inventory.amount(gameId(key));
    const stage = (who = hero.player) => who.getQuest(QUEST).progress;
    const state = (who = hero.player) => who.getQuest(QUEST).metadata as Partial<GolemState>;
    const set = (progress: QuestKey, metadata: Partial<GolemState>, who = hero.player) => {
        Object.assign(who.getQuest(QUEST), { progress, complete: progress === 'complete', metadata: { ...metadata } });
        who.sendQuestVarps(QUEST);
    };
    const carry = (...items: string[]) => {
        hero.player.inventory.clear();
        items.forEach(item => hero.player.giveItem(item));
    };
    const puts = async (who: Player, { x, y, level = 0 }: Tile) => {
        who.teleport(new Position(x, y, level));
        await time.advance(3);
    };
    /**
     * Puts somebody beside the golem, who strolls about, and has him stay there. They come out of the shade: the desert's thirst hurts who has no
     * water every 150 ticks, and a blow shuts the box that is open, so its wait begins anew here and runs out in nobody's talk.
     */
    const besidesGolem = async (who: Player) => {
        await puts(who, OUT_OF_THE_SUN);
        const npc = scene.world.npcList.find(each => each?.exists && each.key === GOLEM)!;
        npc.haltRandomMovement();
        npc.walkingQueue.clear();
        const { position, pathfinding } = npc;
        const taken = [them(), hero.player].filter(each => each !== who).map(each => each.position);
        const beside = [
            [0, 1],
            [-1, 0],
            [1, 0],
            [0, -1],
        ]
            .map(([dx, dy]) => new Position(position.x + dx, position.y + dy, position.level))
            .find(tile => pathfinding.canMoveTo(position, tile) && !taken.some(each => each.equals(tile)))!;
        await puts(who, beside);
    };
    const stands =
        ({ x, y }: Tile) =>
        ({ type, at }: EntityView) =>
            type === 'object' && at.x === x && at.y === y;
    const isGolem = ({ type, name }: EntityView) => type === 'npc' && /clay golem/i.test(name ?? '');
    const sees = async (channel: PlayerChannel, wanted: (each: EntityView) => boolean) =>
        (await channel.look(20)).entities.find(each => wanted(each) && (each.type === 'npc' || each.name))!;
    const uses = async (key: string, on: (each: EntityView) => boolean) => {
        await hero.inReach('', on);
        await hero.channel.openTab(INVENTORY_TAB);
        await time.advance(1);
        await hero.channel.click(`item:${hero.player.inventory.findIndex(gameId(key))}`, 'Use');
        await time.advance(1);
        const ref = await hero.inReach('Use', on);
        const row = (await hero.channel.menuFor(ref)).menu.find(each => each.option.startsWith('Use'))!;
        await hero.channel.click(ref, row.option);
    };
    /** Uses one thing carried on another. */
    const combines = async (key: string, onKey: string) => {
        await hero.channel.openTab(INVENTORY_TAB);
        await time.advance(1);
        await hero.channel.click(`item:${hero.player.inventory.findIndex(gameId(key))}`, 'Use');
        await time.advance(1);
        const target = `item:${hero.player.inventory.findIndex(gameId(onKey))}`;
        const row = (await hero.channel.menuFor(target)).menu.find(each => each.option.startsWith('Use'))!;
        await hero.channel.click(target, row.option);
        await time.advance(3);
        hero.player.interfaceState.closeAllSlots();
        await time.advance(1);
    };
    const box = async () => (await new Conversation(hero.channel, time).text()).join(' ');
    /** Reads on, picking each choice as it is offered, until the box says this. */
    const readsTo = async (text: string, choices: string[] = []) => {
        const talk = new Conversation(hero.channel, time);
        const left = [...choices];
        for (let step = 0; step < 90; step++) {
            const shown = await talk.text();
            if (shown.join(' ').includes(text)) {
                return;
            }
            const next = left.length > 0 && shown.includes(left[0]) ? left.shift()! : shown.includes(CONTINUE) ? CONTINUE : null;
            if (next) {
                await talk.click(next).catch(() => time.advance(1));
            } else {
                await time.advance(1);
            }
        }
        throw new Error(`never got to "${text}"; the box says ${JSON.stringify(await talk.text())}`);
    };
    const readsOut = async (boxes: number) => {
        for (let read = 0; read < boxes; read++) {
            await new Conversation(hero.channel, time).click(CONTINUE).catch(() => undefined);
            await time.advance(1);
        }
    };
    const walksOff = async () => {
        const { position, pathfinding } = hero.player;
        const to = [
            [0, -1],
            [1, 0],
            [-1, 0],
            [0, 1],
        ]
            .map(([dx, dy]) => new Position(position.x + dx, position.y + dy, position.level))
            .find(tile => pathfinding.canMoveTo(position, tile))!;
        await hero.channel.walkTo(to.x, to.y);
        await time.advance(3);
        expect(await box()).toBe('');
    };
    const leavesAndComesBack = async () => {
        await hero.isTakenOut();
        await hero.comesBack();
    };
    const varpOf = async () => (await hero.channel.varp(VARP)).value;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 437, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const skills = { attack: 70, strength: 70, defence: 70, hitpoints: 99, crafting: 40, thieving: 60 };
        const settings = { autoRetaliateEnabled: false };
        scene.placePlayer({ at: { x: 3486, y: 3093 }, skills, settings });
        scene.placeSecondPlayer({ at: { x: 3487, y: 3093 }, skills, settings });
        const begun = await scene.begin();
        ({ time, player: other } = begun);
        hero = new Fighter(scene, time, begun.second!);
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is as it was at every stage for who logs in again, to the last bit',
        async () => {
            for (const [progress, metadata] of WAY) {
                set(progress, metadata);
                await time.advance(1);
                const before = { stage: stage(), state: { ...state() }, varp: await varpOf() };
                await leavesAndComesBack();
                expect({ stage: stage(), state: { ...state() }, varp: await varpOf() }).toEqual(before);
            }
        },
        PLAY,
    );

    it(
        'keeps the last piece of clay on him, and his skull shut, for who is gone in the middle',
        async () => {
            set(1, { trail: 1, clay: 3 });
            carry('rs:soft_clay');
            await besidesGolem(hero.player);
            await uses('rs:soft_clay', isGolem);
            await readsTo('Damage repaired...');
            await leavesAndComesBack();
            expect([stage(), state().clay, held('rs:soft_clay')]).toEqual([2, 4, 0]);

            set(7, OPENED);
            carry('rs:strange_implement', 'rs:golem_program');
            await besidesGolem(hero.player);
            await uses('rs:strange_implement', isGolem);
            await time.advance(2);
            expect((await varpOf()) & (1 << 15)).not.toBe(0);
            await uses('rs:golem_program', isGolem);
            await readsTo('Task complete!');
            await leavesAndComesBack();
            expect([stage(), held('rs:golem_program'), (await varpOf()) & (1 << 15)]).toEqual([7, 1, 0]);
        },
        PLAY,
    );

    it(
        'gives nothing half to who walks off, and everything to who comes back',
        async () => {
            set(6, OPENED);
            carry();
            await besidesGolem(hero.player);
            await hero.clicks('Talk-to', isGolem);
            await readsTo('The demon must be defeated...');
            await walksOff();
            expect(stage()).toBe(6);
            await hero.clicks('Talk-to', isGolem);
            await readsTo('Demon must be defeated!');
            await readsOut(1);
            expect(stage()).toBe(7);

            carry('rs:strange_implement', 'rs:golem_program');
            await uses('rs:strange_implement', isGolem);
            await time.advance(1);
            await uses('rs:golem_program', isGolem);
            await readsTo('Thank you. Now my mind is at rest.');
            await walksOff();
            expect([stage(), held('rs:golem_program')]).toEqual([7, 1]);
            // His skull shuts, and is opened again
            await time.advance(12);
            await uses('rs:strange_implement', isGolem);
            await time.advance(1);
            await uses('rs:golem_program', isGolem);
            await readsTo('Thank you. Now my mind is at rest.');
            await readsOut(1);
            expect([stage(), held('rs:golem_program')]).toEqual(['complete', 0]);
            await time.advance(5);
        },
        PLAY,
    );

    it(
        'lets what a full pack has no room for fall at the player’s feet, and leaves the gems where they are',
        async () => {
            set(2, { ...HEARD, trail: 2 });
            await puts(hero.player, BY_BOOKCASE);
            fillPack(hero.player);
            await hero.clicks('Search', stands(BOOKCASE));
            await readsTo("You find Varmen's expedition notes.");
            expect(atFeet(hero.player, 'rs:varmen_s_notes')).toBe(1);

            set(3, HEARD);
            await puts(hero.player, BY_CURATOR);
            await hero.clicks('Pickpocket', ({ type, name }) => type === 'npc' && name === 'Curator');
            await readsTo('You steal a tiny key.');
            expect(atFeet(hero.player, 'rs:display_cabinet_key')).toBe(1);

            await puts(hero.player, BY_CASE);
            fillPack(hero.player, { 'rs:display_cabinet_key': 1 });
            await uses('rs:display_cabinet_key', stands(CASE));
            await readsTo('You open the cabinet and retrieve the statuette.');
            expect(atFeet(hero.player, 'rs:statuette')).toBe(1);

            await puts(hero.player, BY_MUSHROOMS);
            fillPack(hero.player);
            await hero.clicks('Pick', ({ name }) => name === 'Black mushrooms');
            await readsTo('You pick a mushroom.');
            expect(atFeet(hero.player, 'rs:black_mushroom')).toBe(1);

            set(6, OPENED);
            await puts(hero.player, BY_THRONE);
            fillPack(hero.player, { 'rs:hammer': 1, 'rs:chisel': 1 });
            await uses('rs:chisel', ({ name }) => name === 'Throne');
            await time.advance(3);
            expect([state().gems ?? false, held('rs:ruby'), atFeet(hero.player, 'rs:ruby')]).toEqual([false, 0, 0]);
            hero.player.inventory.clear();
            hero.player.giveItem('rs:hammer');
            hero.player.giveItem('rs:chisel');
            await uses('rs:chisel', ({ name }) => name === 'Throne');
            await readsTo("You prise the gems from the demon's throne.");
            expect(['rs:ruby', 'rs:emerald', 'rs:sapphire'].map(gem => held(gem))).toEqual([2, 2, 2]);
        },
        PLAY,
    );

    it(
        'has each thing that was lost to be had again',
        async () => {
            // The notes, read or not
            set(3, HEARD);
            carry();
            await puts(hero.player, BY_BOOKCASE);
            await hero.clicks('Search', stands(BOOKCASE));
            await readsTo("You find Varmen's expedition notes.");
            expect(held('rs:varmen_s_notes')).toBe(1);
            // The key, as long as the case is not empty
            await puts(hero.player, BY_CURATOR);
            for (let lost = 0; lost < 2; lost++) {
                carry();
                await hero.clicks('Pickpocket', ({ type, name }) => type === 'npc' && name === 'Curator');
                await readsTo('You steal a tiny key.');
                expect(held('rs:display_cabinet_key')).toBe(1);
                await readsOut(1);
            }
            // The words for his skull, and all it takes to write them
            set(7, OPENED);
            for (let lost = 0; lost < 2; lost++) {
                await puts(hero.player, BY_MUSHROOMS);
                carry('rs:pestle_and_mortar', 'rs:vial', 'rs:papyrus', 'rs:phoenix_feather');
                await hero.clicks('Pick', ({ name }) => name === 'Black mushrooms');
                await readsTo('You pick a mushroom.');
                await readsOut(1);
                await combines('rs:pestle_and_mortar', 'rs:black_mushroom');
                await combines('rs:phoenix_feather', 'rs:black_mushroom_ink');
                await combines('rs:phoenix_quill_pen', 'rs:papyrus');
                expect(held('rs:golem_program')).toBe(1);
            }
        },
        PLAY,
    );

    it(
        'has two players at him at once, each with their own golem',
        async () => {
            set(1, { trail: 1, clay: 1 });
            set(2, { trail: 1, clay: 4 }, them());
            carry('rs:soft_clay');
            await besidesGolem(hero.player);
            await besidesGolem(them());
            expect([(await sees(hero.channel, isGolem)).name, (await sees(other, isGolem)).name]).toEqual([
                'Broken clay golem',
                'Clay golem',
            ]);

            const golem = await sees(other, isGolem);
            await uses('rs:soft_clay', isGolem);
            await other.click(golem.ref, 'Talk-to');
            await readsTo("You fix the golem's legs.");
            await time.advance(4);
            const theirs = (await new Conversation(other, time).text()).join(' ');
            expect(theirs).toContain('My task is incomplete.');
            expect([state().clay, state(them()).clay, stage(), stage(them())]).toEqual([2, 4, 1, 2]);
            expect([(await sees(hero.channel, isGolem)).name, (await sees(other, isGolem)).name]).toEqual([
                'Damaged clay golem',
                'Clay golem',
            ]);
            them().interfaceState.closeAllSlots();
        },
        PLAY,
    );

    it(
        'has two players before the door at once, and opens it to the one who has turned the statuettes',
        async () => {
            const lastButOne = { ...BROUGHT, a: 1, b: 0 };
            set(4, lastButOne);
            set(3, HEARD, them());
            await puts(them(), { ...IN_TEMPLE, x: 2722 });
            await puts(hero.player, IN_TEMPLE);
            const doorOf = async (channel: PlayerChannel) =>
                (await sees(channel, stands(DOOR))).options.filter(option => /Open|Enter/.test(option));
            const fourthOf = async (channel: PlayerChannel) => (await sees(channel, stands(ALCOVE_D))).options.includes('Turn');
            expect([await doorOf(hero.channel), await doorOf(other)]).toEqual([['Open'], ['Open']]);
            expect([await fourthOf(hero.channel), await fourthOf(other)]).toEqual([true, false]);

            const told: string[] = [];
            const { sendMessage } = them();
            them().sendMessage = ((line: string, ...rest: []) => {
                told.push(String(line));
                return sendMessage.call(them(), line, ...rest);
            }) as never;
            await hero.clicks('Turn', stands(ALCOVE_B));
            for (let wait = 0; wait < 20 && stage() !== 5; wait++) {
                await time.advance(1);
            }
            await time.advance(2);
            expect([stage(), stage(them())]).toEqual([5, 3]);
            expect([await doorOf(hero.channel), await doorOf(other)]).toEqual([['Enter'], ['Open']]);
            expect(told).toEqual([]);
        },
        PLAY,
    );

    it(
        'has two players at the museum’s case at once, and a statuette in it for each',
        async () => {
            set(3, HEARD);
            set(3, HEARD, them());
            carry('rs:display_cabinet_key');
            await puts(them(), { ...BY_CASE, x: 3259 });
            await puts(hero.player, BY_CASE);
            await uses('rs:display_cabinet_key', stands(CASE));
            await readsTo('You open the cabinet and retrieve the statuette.');
            const isFull = async (channel: PlayerChannel) => (await sees(channel, stands(CASE))).options.includes('Open');
            expect([held('rs:statuette'), held('rs:statuette', them())]).toEqual([1, 0]);
            expect([await isFull(hero.channel), await isFull(other)]).toEqual([false, true]);

            // Gone the moment it is out, before a word is said of it: it is theirs all the same
            set(3, HEARD);
            carry('rs:display_cabinet_key');
            await time.advance(2);
            await uses('rs:display_cabinet_key', stands(CASE));
            for (let wait = 0; wait < 20 && !held('rs:statuette'); wait++) {
                await time.advance(1);
            }
            await leavesAndComesBack();
            expect([held('rs:statuette'), state().statuetteTaken]).toEqual([1, true]);
        },
        PLAY,
    );
});
