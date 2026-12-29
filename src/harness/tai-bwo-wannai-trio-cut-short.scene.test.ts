import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import * as rng from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { BANANA_RUM, Lubufu, Tamayu, Tiadeche, Tinsay, type TrioState, stateOf, update } from '@plugins/quests/tai-bwo-wannai-trio/stages';
import type { EntityView, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { Fighter } from './util/cut-short';
import { atFeet, fillPack } from './util/full-pack';
import { keepJournal, ticksOf } from './util/journal';
import { SentToPlayer } from './util/sent';
import { told } from './util/told';

/**
 * Tai Bwo Wannai Trio cut short: a player gone at every step, in the middle of a hunt and with something in a son's hands; the sons in any
 * order; packs without room; what is lost had again; two players at one hunt. plans/server/review/trio-should-be-so.md, L1 to L5 and W2.
 */
describe('Tai Bwo Wannai Trio, cut short', () => {
    const QUEST = 'rs:tai_bwo_wannai_trio';
    const VARP = 320;
    const PLAY = 900_000;
    type Tile = { x: number; y: number; level?: number };
    const VESSEL = 'rs:karambwan_vessel';
    const BAITED = 'rs:karambwan_vessel:3159';
    const MANUAL = 'rs:crafting_manual';
    const COOKED_PASTE = 'rs:pasty_jogre_bones:3132';
    const FIRE = 2732;
    const CLEAR_TO_THE_WEST = { x: 2772, y: 3169 };
    const PUTS_OVER_FIRE = 896;
    const SMOKE = 86;
    const Sound = { fries: 2577, explodes: 1487 };
    const CONTINUE = 'Click here to continue';
    const INVENTORY_TAB = 3;
    const AT_FIRST: TrioState = {
        title: 'adventurer',
        tiadeche: 0,
        tinsay: 0,
        tamayu: 0,
        lubufu: 0,
        bait: 0,
        questions: 0,
        hasFirstCatch: false,
        agilityDoses: 0,
        spear: { isGoodEnough: false, poison: 'none' },
    };
    const ARMED: Partial<TrioState> = {
        tamayu: Tamayu.wasWatched,
        agilityDoses: 4,
        spear: { isGoodEnough: true, poison: 'karambwan' },
    };
    const inArena = ({ position: { x, y } }: Player): boolean => x >= 2512 && x < 2560 && y >= 4544 && y < 4608;

    let scene: Scene;
    let time: Lockstep;
    let other: PlayerChannel;
    let hero: Fighter;

    const them = (): Player => scene.world.findPlayer(scene.username)!;
    const held = (key: string, who = hero.player) => who.inventory.amount(gameId(key));
    const stage = (who = hero.player) => who.getQuest(QUEST).progress;
    const set = (progress: QuestKey, state: Partial<TrioState> = {}, who = hero.player) => {
        Object.assign(who.getQuest(QUEST), { progress, complete: progress === 'complete' });
        update(who, { ...AT_FIRST, ...state });
        who.sendQuestVarps(QUEST);
    };
    const carry = (...keys: string[]) => {
        hero.player.inventory.clear();
        keys.forEach(key => hero.player.giveItem(key));
    };
    const until = async (done: () => boolean, most = 60) => {
        for (let wait = 0; wait < most && !done(); wait++) {
            await time.advance(1);
        }
        expect(done()).toBe(true);
    };
    const someone = (key: string) => scene.world.npcList.find(npc => npc?.exists && npc.key === key)!;
    /** Beside somebody who strolls about, and has them stay there. */
    const besides = async (key: string, who = hero.player) => {
        const npc = someone(key);
        npc.haltRandomMovement();
        npc.walkingQueue.clear();
        const { position, pathfinding } = npc;
        const beside = [
            [0, -1],
            [1, 0],
            [0, 1],
            [-1, 0],
        ]
            .map(([dx, dy]) => new Position(position.x + dx, position.y + dy, position.level))
            .find(tile => pathfinding.canMoveTo(position, tile))!;
        who.teleport(beside);
        await time.advance(3);
    };
    const called =
        (name: string) =>
        ({ type, name: named }: EntityView) =>
            type === 'npc' && named === name;
    const usesOn = async (key: string, name: string) => {
        await hero.channel.openTab(INVENTORY_TAB);
        await time.advance(1);
        await hero.channel.click(`item:${hero.player.inventory.findIndex(gameId(key))}`, 'Use');
        await time.advance(1);
        const { ref } = (await hero.channel.look(12)).entities.find(called(name))!;
        const row = (await hero.channel.menuFor(ref)).menu.find(each => each.option.startsWith('Use'))!;
        await hero.channel.click(ref, row.option);
    };
    /** Clicks a talk on, picking what is offered of `choices`, until something is so; the box then up is left there. */
    const talksUntil = async (done: () => boolean, choices: string[] = []) => {
        const talk = new Conversation(hero.channel, time);
        for (let step = 0; step < 160 && !done(); step++) {
            const shown = await talk.text();
            // The player says the words of what was picked, so what goes on comes first
            const next = [CONTINUE, ...choices].find(each => shown.includes(each));
            await (next ? talk.click(next).catch(() => time.advance(1)) : time.advance(1));
        }
        expect(done()).toBe(true);
    };
    const talksTo = async (name: string, ...choices: string[]) => {
        await hero.clicks('Talk-to', called(name));
        return (await new Conversation(hero.channel, time).through(choices, 120)).join(' ');
    };
    const leavesAndComesBack = async () => {
        await hero.isTakenOut();
        await hero.comesBack();
        expect(hero.stands().held).toBe(false);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 3200, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const skills = { hitpoints: 99, cooking: 40, fishing: 70, agility: 60, firemaking: 40, defence: 90 };
        const quests = { 'rs:jungle_potion': 'complete' } as const;
        const settings = { autoRetaliateEnabled: false };
        const at = { x: 2844, y: 3042, level: 0 };
        scene.placePlayer({ at, skills, quests, settings });
        scene.placeSecondPlayer({ at: { ...at, y: 3041 }, skills, quests, settings });
        const begun = await scene.begin();
        ({ time, player: other } = begun);
        hero = new Fighter(scene, time, begun.second!);
        // A bite shuts the box that is open
        for (const npc of scene.world.npcList.filter(
            each => each?.exists && each.combatLevel > 1 && each.position.x > 2700 && each.position.x < 2960 && each.position.y < 3230,
        )) {
            npc.despawn();
        }
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is as it was at every stage and every step for who logs in again',
        async () => {
            for (const progress of [0, 1, 2, 3, 4, 5, 'complete'] as const) {
                const state = {
                    ...AT_FIRST,
                    ...ARMED,
                    title: 'nobody',
                    tiadeche: 5,
                    tinsay: 4,
                    lubufu: Lubufu.wantsBait,
                    bait: 7,
                } as const;
                set(progress, state);
                await leavesAndComesBack();
                expect([stage(), (await hero.channel.varp(VARP)).value]).toEqual([progress, progress === 'complete' ? 6 : progress]);
                expect(stateOf(hero.player)).toEqual(state);
            }
        },
        PLAY,
    );

    it(
        'comes to its end with whichever son is the last to say that he will come',
        async () => {
            const done = { tiadeche: Tiadeche.done, tinsay: Tinsay.done, tamayu: Tamayu.done };
            for (const [key, name] of [
                ['rs:unnamed_2483', 'Tiadeche'],
                ['rs:unnamed_2485', 'Tinsay'],
                ['rs:unnamed_2487', 'Tamayu'],
            ]) {
                set(3, { ...done, lubufu: Lubufu.hasBait });
                await besides(key);
                await talksTo(name);
                expect(stage()).toBe(3);
                set(3, { ...done, lubufu: Lubufu.done });
                await time.advance(2);
                await talksTo(name);
                expect(stage()).toBe(4);
            }
        },
        PLAY,
    );

    it(
        'leaves whoever goes in the middle of a hunt beside Tamayu, and after its end with the end seen',
        async () => {
            for (const [state, step] of [
                [{ tamayu: Tamayu.hunts }, Tamayu.wasWatched],
                [ARMED, Tamayu.done],
            ] as [Partial<TrioState>, number][]) {
                set(3, state);
                await besides('rs:unnamed_2487');
                await hero.clicks('Talk-to', called('Tamayu'));
                await talksUntil(
                    () => inArena(hero.player),
                    ['When will you succeed?', 'Yes', 'Take me on your next hunt for the Shaikahan.'],
                );
                expect(hero.stands().held).toBe(true);
                await time.advance(4);
                await leavesAndComesBack();
                expect(stateOf(hero.player).tamayu).toBe(step);
                expect(inArena(hero.player)).toBe(false);
                expect(Math.abs(hero.player.position.x - 2846)).toBeLessThan(14);
                expect(hero.player.camera.active).toBe(false);
            }
        },
        PLAY,
    );

    it(
        'shows two players one end, and lets both have it',
        async () => {
            const both = [hero.player, them()];
            both.forEach(player => set(3, ARMED, player));
            await besides('rs:unnamed_2487');
            await besides('rs:unnamed_2487', them());
            const cries: number[] = [];
            const last = someone('rs:tamayu:1170');
            const says = last.say.bind(last);
            last.say = (line: string) => {
                cries.push(scene.world.currentTick);
                says(line);
            };
            await hero.clicks('Talk-to', called('Tamayu'));
            const theirs = (await other.look(15)).entities.find(called('Tamayu'))!;
            await other.click(theirs.ref, 'Talk-to');
            const mine = new Conversation(hero.channel, time);
            const second = new Conversation(other, time);
            for (let step = 0; step < 120 && !both.every(player => stateOf(player).tamayu === Tamayu.done); step++) {
                for (const talk of [mine, second]) {
                    const shown = await talk.text();
                    const next = [CONTINUE, 'Take me on your next hunt for the Shaikahan.'].find(each => shown.includes(each));
                    if (next) {
                        await talk.click(next).catch(() => undefined);
                    }
                }
                await time.advance(1);
            }
            expect(both.map(player => stateOf(player).tamayu)).toEqual([Tamayu.done, Tamayu.done]);
            expect(both.some(inArena)).toBe(false);
            // Two calls for each showing: one showing for both, or two that did not run into each other
            expect([2, 4]).toContain(cries.length);
        },
        PLAY,
    );

    it(
        'has nothing stay in a hand it was only lent to',
        async () => {
            // The vessel without bait: Tiadeche tries it, and the player is gone before he has done
            set(3, { tiadeche: Tiadeche.wantsKarambwan });
            carry(VESSEL);
            await besides('rs:unnamed_2483');
            const lines = told(hero.player);
            await usesOn(VESSEL, 'Tiadeche');
            await talksUntil(() => lines.some(line => line.startsWith('Tiadeche attempts')));
            expect(held(VESSEL)).toBe(0);
            await leavesAndComesBack();
            expect([held(VESSEL), stateOf(hero.player).tiadeche]).toEqual([1, Tiadeche.wantsKarambwan]);
            // And walked off from the first box of it
            await besides('rs:unnamed_2483');
            await usesOn(VESSEL, 'Tiadeche');
            await talksUntil(() => held(VESSEL) === 0);
            hero.player.interfaceState.closeAllSlots();
            await time.advance(2);
            expect(held(VESSEL)).toBe(1);

            // The whole banana: walked off from what he says of it
            set(3, { tinsay: Tinsay.wantsRum });
            carry(BANANA_RUM);
            await besides('rs:unnamed_2485');
            await usesOn(BANANA_RUM, 'Tinsay');
            await talksUntil(() => held(BANANA_RUM) === 0);
            hero.player.interfaceState.closeAllSlots();
            await time.advance(3);
            expect(held(BANANA_RUM)).toBe(1);
        },
        PLAY,
    );

    it(
        'has the manual written for who goes meanwhile, and again for another vessel',
        async () => {
            set(3, { tinsay: Tinsay.done, tiadeche: Tiadeche.wantsManual });
            carry(VESSEL);
            await besides('rs:unnamed_2485');
            const lines = told(hero.player);
            await usesOn(VESSEL, 'Tinsay');
            await talksUntil(() => lines.some(line => line.startsWith('Tinsay studies it')));
            await leavesAndComesBack();
            expect([held(MANUAL), held(VESSEL), stateOf(hero.player).tiadeche]).toEqual([1, 0, Tiadeche.manualWritten]);

            carry(BAITED);
            await besides('rs:unnamed_2485');
            await usesOn(BAITED, 'Tinsay');
            await talksUntil(() => held(MANUAL) === 1);
            expect((await new Conversation(hero.channel, time).through([])).join(' ')).toContain('Try not to lose it this time...');
        },
        PLAY,
    );

    it(
        'puts at the feet what has no room in the pack: vessel, coins, spear',
        async () => {
            set(3, { lubufu: Lubufu.accepted });
            await besides('rs:lubufu');
            fillPack(hero.player);
            await talksTo('Lubufu');
            expect([atFeet(hero.player, VESSEL), stateOf(hero.player).lubufu]).toEqual([1, Lubufu.done]);

            set(4);
            await besides('rs:timfraku');
            fillPack(hero.player);
            await hero.clicks('Talk-to', called('Timfraku'));
            await talksUntil(() => stage() === 'complete', ['Eternal gratitude accepted.']);
            expect(atFeet(hero.player, 'rs:coins')).toBe(2000);
            await time.advance(3);
            hero.player.interfaceState.closeAllSlots();
            await time.advance(3);
            hero.player.interfaceState.closeAllSlots();

            set('complete', { tamayu: Tamayu.done });
            await besides('rs:unnamed_2488');
            fillPack(hero.player);
            await talksTo('Tamayu');
            expect([atFeet(hero.player, 'rs:rune_spear_kp'), stateOf(hero.player).tamayu]).toEqual([1, Tamayu.rewarded]);
        },
        PLAY,
    );

    it(
        'has none of the three rewarded twice',
        async () => {
            set('complete', { tamayu: Tamayu.rewarded, tinsay: Tinsay.rewarded, tiadeche: Tiadeche.rewarded });
            carry();
            const before = (['attack', 'strength', 'cooking', 'fishing'] as const).map(skill => hero.player.skills[skill].exp);
            await besides('rs:unnamed_2488');
            expect(await talksTo('Tamayu', 'No.')).toContain('As you wish, stranger.');
            await besides('rs:unnamed_2486');
            expect(await talksTo('Tinsay')).toContain('Why hello there!');
            await besides('rs:unnamed_2484');
            expect(await talksTo('Tiadeche', 'No.')).toContain('Let me know if you change your mind.');
            expect((['attack', 'strength', 'cooking', 'fishing'] as const).map(skill => hero.player.skills[skill].exp)).toEqual(before);
            expect(held('rs:rune_spear_kp')).toBe(0);
        },
        PLAY,
    );

    it(
        'has Lubufu send whoever comes straight back to him off again, as far as four steps to the west',
        async () => {
            set(0);
            await besides('rs:lubufu');
            // Where nothing stands in the way for four tiles: his crates are all about
            const { x, y } = CLEAR_TO_THE_WEST;
            const lubufu = someone('rs:lubufu');
            lubufu.haltRandomMovement();
            lubufu.teleport(new Position(x, y + 1, 0));
            hero.player.teleport(new Position(x, y, 0));
            await time.advance(3);
            await talksTo('Lubufu', "What's a whippersnapper?");
            expect(hero.player.position).toEqual(expect.objectContaining({ x, y }));
            const steps: number[][] = [];
            const walks = hero.player.walkingQueue.movementEvent$.subscribe(step => steps.push([step.x, step.y]));
            // Up to four, by chance: the most
            const draw = rng.randomBetween;
            const most = jest
                .spyOn(rng, 'randomBetween')
                .mockImplementation((low, high) => (low === 0 && high === 4 ? high : draw(low, high)));
            expect(await talksTo('Lubufu')).toMatch(/I said go away!.*Ok, I'm going\.\.\./);
            await time.advance(6);
            most.mockRestore();
            walks.unsubscribe();
            expect(steps).toEqual([1, 2, 3, 4].map(gone => [x - gone, y]));
            // Forgotten once he has calmed down
            await time.advance(10);
            await besides('rs:lubufu');
            expect(await talksTo('Lubufu', 'Who are you?')).toContain("Watch where you're going, young whippersnapper!");
        },
        PLAY,
    );

    it(
        'has bones in the wrong paste explode over a fire: three ticks, smoke and two of damage',
        async () => {
            set(3);
            carry(COOKED_PASTE);
            const { x, y } = hero.player.position;
            hero.player.instance.spawnGameObject({ objectId: FIRE, x: x + 1, y, level: 0, type: 10, orientation: 0 } as never);
            const journal = keepJournal(hero.player);
            const sent = new SentToPlayer(hero.player, scene.world);
            const hitpoints = () => hero.player.skills.hitpoints.level;
            const before = hitpoints();
            await time.advance(2);
            await hero.channel.openTab(INVENTORY_TAB);
            await time.advance(1);
            await hero.channel.click(`item:${hero.player.inventory.findIndex(gameId(COOKED_PASTE))}`, 'Use');
            await time.advance(1);
            const { ref } = (await hero.channel.look(12)).entities.find(({ type, name }) => type === 'object' && name === 'Fire')!;
            const row = (await hero.channel.menuFor(ref)).menu.find(each => each.option.startsWith('Use'))!;
            await hero.channel.click(ref, row.option);
            const exploded = () => ticksOf(journal, 'line', 'The cooked karambwanji paste catches fire and explodes.');
            await until(() => exploded().length > 0, 20);
            await time.advance(2);
            const [begun] = ticksOf(journal, 'gesture', PUTS_OVER_FIRE);
            expect(ticksOf(journal, 'sound', Sound.fries)).toEqual([begun]);
            expect(exploded()).toEqual([begun + 3]);
            expect(ticksOf(journal, 'sound', Sound.explodes)).toEqual([begun + 3]);
            const at = hero.player.position;
            expect(sent.graphics.filter(({ id }) => id === SMOKE).map(({ x, y, height }) => [x, y, height])).toEqual([[at.x, at.y, 160]]);
            expect([held(COOKED_PASTE), held('rs:ashes'), before - hitpoints()]).toEqual([0, 1, 2]);
        },
        PLAY,
    );
});
