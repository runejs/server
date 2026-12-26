import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { RUNES } from '@plugins/quests/waterfall/falls';
import type { FallsState } from '@plugins/quests/waterfall/stages';
import type { EntityView, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';
import { Fighter, LUMBRIDGE } from './util/cut-short';
import { atFeet, fillPack } from './util/full-pack';

/**
 * Waterfall Quest cut short: a player gone at every stage, and in the river, at the rope and in the flood; one killed by the fall; a pack without
 * room at every find; each thing lost and had again; and two players at the rope and among the pillars at once.
 * plans/server/review/waterfall-should-be-so.md, L1 to L5.
 */
describe('Waterfall Quest, cut short', () => {
    const QUEST = 'rs:waterfall_quest';
    const CONTINUE = 'Click here to continue';
    const INVENTORY_TAB = 3;
    const PLAY = 600_000;
    type Tile = { x: number; y: number; level?: number };

    const MOUND: Tile = { x: 2512, y: 3478 };
    const ROCK: Tile = { x: 2512, y: 3468 };
    const BY_TREE: Tile = { x: 2513, y: 3468 };
    const WASHED_UP = [2527, 3413];
    const BY_BOOKCASE: Tile = { x: 2520, y: 3425, level: 1 };
    const BY_KEY_CRATE: Tile = { x: 2547, y: 9565 };
    const BY_GATE: Tile = { x: 2515, y: 9575 };
    const GATE: Tile = { x: 2515, y: 9575 };
    const BY_TOMBSTONE: Tile = { x: 2558, y: 3446 };
    const BY_CHEST: Tile = { x: 2531, y: 9844 };
    const BY_COFFIN: Tile = { x: 2542, y: 9813 };
    const BY_FALLS_CRATE: Tile = { x: 2589, y: 9887 };
    const BY_PILLAR: Tile = { x: 2563, y: 9910 };
    const PILLAR: Tile = { x: 2562, y: 9910 };
    const BY_CHALICE: Tile = { x: 2603, y: 9912 };
    const ALL_RUNES = Array.from({ length: 6 }, (_, pillar) => RUNES.map(rune => `${pillar}:${rune}`)).flat();

    /** What the quest holds of somebody at each stage. */
    const WAY: [QuestKey, Partial<FallsState>][] = [
        [0, {}],
        [1, {}],
        [2, {}],
        [3, { golrieHasKey: true }],
        [4, { golrieHasKey: true }],
        [5, { golrieHasKey: true }],
        [6, { golrieHasKey: true, runes: ALL_RUNES.slice(0, 7) }],
        [8, { golrieHasKey: true, runes: ALL_RUNES }],
        ['complete', { golrieHasKey: true, runes: ALL_RUNES }],
    ];

    let scene: Scene;
    let time: Lockstep;
    let other: PlayerChannel;
    let hero: Fighter;

    const them = (): Player => scene.world.findPlayer(scene.username)!;
    const held = (key: string, who = hero.player) => who.inventory.amount(gameId(key));
    const stage = (who = hero.player) => who.getQuest(QUEST).progress;
    const state = (who = hero.player) => who.getQuest(QUEST).metadata as Partial<FallsState>;
    const set = (progress: QuestKey, metadata: Partial<FallsState> = {}, who = hero.player) => {
        Object.assign(who.getQuest(QUEST), { progress, complete: progress === 'complete', metadata: { ...metadata } });
        who.sendQuestVarps(QUEST);
    };
    const carry = (...items: string[]) => {
        hero.player.inventory.clear();
        items.forEach(item => hero.player.giveItem(item));
    };
    const where = () => [hero.player.position.x, hero.player.position.y];
    const puts = async (who: Player, { x, y, level = 0 }: Tile) => {
        who.teleport(new Position(x, y, level));
        await time.advance(3);
    };
    const objectAt =
        ({ x, y }: Tile) =>
        ({ type, at, name }: EntityView) =>
            type === 'object' && !!name && at.x === x && at.y === y;
    const called =
        (wanted: string) =>
        ({ name }: EntityView) =>
            name === wanted;
    const until = async (done: () => boolean, most = 40) => {
        for (let wait = 0; wait < most && !done(); wait++) {
            await time.advance(1);
        }
        expect(done()).toBe(true);
    };
    const uses = async (key: string, on: (each: EntityView) => boolean) => {
        await hero.inReach('', on);
        await hero.channel.openTab(INVENTORY_TAB);
        await time.advance(1);
        await hero.channel.click(`item:${hero.player.inventory.findIndex(gameId(key))}`, 'Use');
        await time.advance(1);
        const ref = await hero.inReach('Use', on);
        const row = (await hero.channel.menuFor(ref)).menu.find(each => each.option.startsWith('Use'))!;
        await hero.channel.click(ref, row.option);
        await time.advance(1);
    };
    /** Reads on, picking each choice as it is offered, until the box says this. */
    const readsTo = async (text: string, choices: string[] = []) => {
        const talk = new Conversation(hero.channel, time);
        const left = [...choices];
        for (let step = 0; step < 60; step++) {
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
    const readsOut = async () => {
        await new Conversation(hero.channel, time).click(CONTINUE).catch(() => undefined);
        await time.advance(1);
    };
    const leavesAndComesBack = async () => {
        await hero.isTakenOut();
        await hero.comesBack();
        expect(hero.stands().held).toBe(false);
    };
    const told = (who: Player): string[] => {
        const lines: string[] = [];
        const { sendMessage } = who;
        who.sendMessage = ((line: string, ...rest: []) => {
            lines.push(String(line));
            return sendMessage.call(who, line, ...rest);
        }) as never;
        return lines;
    };
    /** Leaves the world as soon as this is so, and is found on the bank, free to go. */
    const isFoundOnTheBank = async (once: () => boolean) => {
        await until(once);
        await leavesAndComesBack();
        expect(where()).toEqual(WASHED_UP);
        await hero.channel.walkTo(2527, 3411);
        await time.advance(6);
        expect(where()).not.toEqual(WASHED_UP);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 66, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const skills = { attack: 60, strength: 60, defence: 60, hitpoints: 99 };
        const settings = { autoRetaliateEnabled: false };
        scene.placePlayer({ at: { x: 2526, y: 3414 }, skills, settings });
        scene.placeSecondPlayer({ at: { x: 2527, y: 3413 }, skills, settings });
        const begun = await scene.begin();
        ({ time, player: other } = begun);
        hero = new Fighter(scene, time, begun.second!);
        // The giants, spiders and skeletons are not what is tried here
        for (const npc of scene.world.npcList.filter(each => each?.exists && each.position.y > 9000 && each.key !== 'rs:golrie')) {
            npc.despawn();
        }
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is as it was at every stage for who logs in again',
        async () => {
            for (const [progress, metadata] of WAY) {
                set(progress, metadata);
                await time.advance(1);
                const before = { stage: stage(), state: { ...state() }, varp: (await hero.channel.varp(65)).value };
                await leavesAndComesBack();
                expect({ stage: stage(), state: { ...state() }, varp: (await hero.channel.varp(65)).value }).toEqual(before);
            }
        },
        PLAY,
    );

    it(
        'leaves nobody in the water: not in the swim, at the rope or in the flood',
        async () => {
            set(2);
            carry('rs:rope');
            await puts(hero.player, MOUND);
            await hero.clicks('Swim to', objectAt(ROCK));
            await isFoundOnTheBank(() => hero.player.position.y < 3475);

            await puts(hero.player, MOUND);
            await uses('rs:rope', objectAt(ROCK));
            await isFoundOnTheBank(() => hero.player.position.y < 3473);
            expect(held('rs:rope')).toBe(1);

            set(8, { runes: ALL_RUNES });
            await puts(hero.player, BY_CHALICE);
            await hero.clicks('Take treasure', called('Chalice of Eternity'));
            await isFoundOnTheBank(() => hero.player.position.x < 2560 && hero.player.position.y > 9000);
        },
        PLAY,
    );

    it(
        'kills whom the fall kills, and washes nobody up dead',
        async () => {
            await puts(hero.player, BY_TREE);
            hero.player.skills.setHitpoints(5);
            const tree = (await hero.channel.look(12)).entities.find(objectAt({ x: 2512, y: 3465 }))!;
            await clickInView(hero.channel, time, tree.ref, 'Climb');
            await until(() => hero.player.position.withinInteractionDistance(new Position(LUMBRIDGE.x, LUMBRIDGE.y, 0), 10));
            expect(hero.stands().held).toBe(false);
            await time.advance(4);
            hero.heal();
        },
        PLAY,
    );

    it(
        'loses nothing of what a full pack has no room for, and has each lost thing to be had again',
        async () => {
            const finds: [string, Tile, string, (each: EntityView) => boolean][] = [
                ['rs:book_on_baxtorian', BY_BOOKCASE, 'Search', objectAt({ x: 2520, y: 3426 })],
                ['rs:a_key', BY_KEY_CRATE, 'Search', objectAt({ x: 2548, y: 9565 })],
                ['rs:glarial_s_urn', BY_COFFIN, 'Search', called("Glarial's tomb")],
                ['rs:a_key:298', BY_FALLS_CRATE, 'Search', objectAt({ x: 2589, y: 9888 })],
            ];
            set(6, { golrieHasKey: true });
            for (const [item, at, option, what] of finds) {
                await puts(hero.player, at);
                fillPack(hero.player);
                await hero.clicks(option, what);
                await until(() => atFeet(hero.player, item) === 1);
                carry();
                await hero.clicks(option, what);
                await until(() => held(item) === 1);
                await time.advance(3);
            }
            await puts(hero.player, BY_CHEST);
            await hero.clicks('Open', called('Closed chest'));
            await time.advance(3);
            fillPack(hero.player);
            await hero.clicks('Search', called('Open chest'));
            await until(() => atFeet(hero.player, 'rs:glarial_s_amulet') === 1);
        },
        PLAY,
    );

    it(
        'gives another pebble to whoever lost it, though Golrie has locked himself in',
        async () => {
            set(4, { golrieHasKey: true });
            carry();
            const lines = told(hero.player);
            await puts(hero.player, BY_GATE);
            await hero.clicks('Open', objectAt(GATE));
            await until(() => lines.includes('Golrie has locked himself in.'));
            await puts(hero.player, BY_KEY_CRATE);
            await hero.clicks('Search', objectAt({ x: 2548, y: 9565 }));
            await until(() => held('rs:a_key') === 1);
            await puts(hero.player, BY_GATE);
            await uses('rs:a_key', objectAt(GATE));
            await until(() => hero.player.position.y > GATE.y);
            fillPack(hero.player, { 'rs:a_key': 1 });
            await hero.clicks('Talk-to', called('Golrie'));
            await readsTo('Oh that, yes have it');
            await readsOut();
            await until(() => atFeet(hero.player, 'rs:glarial_s_pebble') === 1);
            expect(held('rs:a_key')).toBe(0);
        },
        PLAY,
    );

    it(
        'has the tomb refuse whoever is armed, and nobody else',
        async () => {
            const lines = told(hero.player);
            await puts(hero.player, BY_TOMBSTONE);
            for (const arms of [
                'rs:bronze_dagger',
                'rs:abyssal_whip',
                'rs:law_rune',
                'rs:bronze_arrow',
                'rs:leather_body',
                'rs:logs',
                'rs:knife',
            ]) {
                carry('rs:glarial_s_pebble', arms);
                lines.splice(0);
                await uses('rs:glarial_s_pebble', called("Glarial's tombstone"));
                await until(() => lines.includes('But nothing happens.'));
            }
            carry('rs:glarial_s_pebble', 'rs:lobster', 'rs:rope', 'rs:gold_ring', 'rs:leather_boots');
            await uses('rs:glarial_s_pebble', called("Glarial's tombstone"));
            await until(() => hero.player.position.y > 9000);
        },
        PLAY,
    );

    it(
        'has two players at the rope at once, and among the pillars, each with their own runes',
        async () => {
            set(6, { runes: ALL_RUNES.filter(each => each !== ALL_RUNES[0]) });
            set(6, {}, them());
            carry('rs:rope');
            them().inventory.clear();
            them().giveItem('rs:rope');
            await puts(them(), { ...MOUND, x: MOUND.x + 1 });
            await puts(hero.player, MOUND);
            await uses('rs:rope', objectAt(ROCK));
            await until(() => where().join() === `${BY_TREE.x},${BY_TREE.y}`);
            expect((await other.look(12)).entities.filter(called('Rope')).length).toBeLessThanOrEqual(7);
            const ropes = async () => (await other.look(12)).entities.filter(called('Rope'));
            for (let wait = 0; wait < 20 && (await ropes()).length > 0; wait++) {
                await time.advance(1);
            }
            expect(await ropes()).toEqual([]);

            await puts(them(), { ...BY_PILLAR, y: BY_PILLAR.y + 1 });
            await puts(hero.player, BY_PILLAR);
            carry(RUNES[0], 'rs:glarial_s_amulet');
            await uses(RUNES[0], objectAt(PILLAR));
            await until(() => state().runes?.length === ALL_RUNES.length);
            expect([held(RUNES[0]), state(them()).runes ?? []]).toEqual([0, []]);
            await uses('rs:glarial_s_amulet', called('Statue of Glarial'));
            await until(() => stage() === 8);
            expect([stage(them()), them().position.x]).toEqual([6, BY_PILLAR.x]);
        },
        PLAY,
    );

    it(
        'asks for room before it takes the ashes',
        async () => {
            const lines = told(hero.player);
            await puts(hero.player, BY_CHALICE);
            fillPack(hero.player, { 'rs:glarial_s_urn': 1 });
            await uses('rs:glarial_s_urn', called('Chalice of Eternity'));
            await until(() => lines.includes('accept it.'));
            expect([stage(), held('rs:glarial_s_urn')]).toEqual([8, 1]);

            carry('rs:glarial_s_urn');
            await uses('rs:glarial_s_urn', called('Chalice of Eternity'));
            await until(() => lines.includes('as you remove the Treasure of Baxtorian.'));
            await leavesAndComesBack();
            // Gone before the ashes were: both are as they were
            expect([stage(), held('rs:glarial_s_urn'), held('rs:diamond')]).toEqual([8, 1, 0]);
        },
        PLAY,
    );
});
