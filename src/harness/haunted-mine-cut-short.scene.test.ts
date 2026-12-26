import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import type { MineState } from '@plugins/quests/haunted-mine/stages';
import type { EntityView, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { Fighter, LUMBRIDGE } from './util/cut-short';
import { atFeet, fillPack } from './util/full-pack';
import { told } from './util/told';

/**
 * Haunted Mine cut short: a player gone at every stage and in the middle of what goes on (the cart, the lift, the ghost at the valve, the key
 * that slips away, the fight), a pack without room, each thing lost and had again, and two players at the board, the cart and in Treus
 * Dayth's room at once, each of whom sees their own. plans/server/review/haunted-mine-should-be-so.md, L1 to L6 and 35, 36.
 */
describe('Haunted Mine, cut short', () => {
    const QUEST = 'rs:haunted_mine';
    const VARPS = [382, 383];
    const BOARD = 144;
    const START = 221;
    const CONTINUE = 'Click here to continue';
    const INVENTORY_TAB = 3;
    const PLAY = 600_000;
    type Tile = { x: number; y: number; level?: number };

    const BY_ZEALOT: Tile = { x: 3443, y: 3257 };
    const BY_FUNGUS: Tile = { x: 2793, y: 4495 };
    const FUNGUS: Tile = { x: 2793, y: 4493 };
    const BY_NEAR_CART: Tile = { x: 2779, y: 4507 };
    const NEAR_CART: Tile = { x: 2778, y: 4506 };
    const BY_FAR_CART: Tile = { x: 2774, y: 4539 };
    const FAR_CART: Tile = { x: 2774, y: 4537 };
    const BY_BOARD: Tile = { x: 2770, y: 4522 };
    const POINTS_BOARD: Tile = { x: 2769, y: 4522 };
    const BY_LIFT: Tile = { x: 2807, y: 4494 };
    const BEFORE_GHOST: Tile = { x: 2802, y: 4509 };
    const DRY_GROUND: Tile = { x: 2725, y: 4452 };
    const BY_KEY: Tile = { x: 2788, y: 4454 };
    const OUTSIDE_HIS_ROOM: Tile = { x: 2811, y: 4454 };
    const BY_CRYSTAL: Tile = { x: 2786, y: 4428 };
    const BY_CHISELS: Tile = { x: 2803, y: 4493 };

    /** What the quest holds of somebody who has done all there is to do up to each stage. */
    const RIGHT: Partial<MineState> = { heardOfKey: true, pointsThrown: true, leverB: true, leverA: true };
    const SENT: Partial<MineState> = { ...RIGHT, fungusInFarCart: true };
    const UNLOCKED: Partial<MineState> = { ...RIGHT, valveUnlocked: true };
    const WAY: [QuestKey, Partial<MineState>][] = [
        [0, {}],
        [1, { heardOfKey: true }],
        [3, { ...RIGHT, fungusInNearCart: true }],
        [4, SENT],
        [5, UNLOCKED],
        [6, UNLOCKED],
        [7, UNLOCKED],
        [8, UNLOCKED],
        [9, UNLOCKED],
        [10, UNLOCKED],
        ['complete', UNLOCKED],
    ];

    let scene: Scene;
    let time: Lockstep;
    let other: PlayerChannel;
    let hero: Fighter;

    const them = (): Player => scene.world.findPlayer(scene.username)!;
    const held = (key: string, who = hero.player) => who.inventory.amount(gameId(key));
    const stage = (who = hero.player) => who.getQuest(QUEST).progress;
    const state = (who = hero.player) => who.getQuest(QUEST).metadata as Partial<MineState>;
    const set = (progress: QuestKey, metadata: Partial<MineState>, who = hero.player) => {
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
    const where = (who = hero.player) => [who.position.x, who.position.y];
    const objectAt =
        ({ x, y }: Tile) =>
        ({ type, at, name }: EntityView) =>
            type === 'object' && !!name && at.x === x && at.y === y;
    const called =
        (wanted: string) =>
        ({ name }: EntityView) =>
            name === wanted;
    const npcsOf = (...keys: string[]) => scene.world.npcList.filter(npc => npc?.exists && keys.includes(npc.key));
    const dayths = () => npcsOf('rs:treus_dayth', 'rs:ghost:1541');
    const sees = async (channel: PlayerChannel, name: string) => (await channel.look(20)).entities.filter(called(name));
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
    const box = async () => (await new Conversation(hero.channel, time).text()).join(' ');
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
    const varps = async (channel = hero.channel) => [(await channel.varp(VARPS[0])).value, (await channel.varp(VARPS[1])).value];
    const starts = async (who: Player, channel: PlayerChannel) => {
        const { ref } = (await channel.look(8)).entities.find(objectAt(POINTS_BOARD))!;
        await channel.click(ref, 'Check');
        await until(() => who.interfaceState.widgetOpen('screen', BOARD));
        await channel.click(`widget:${(BOARD << 16) | START}`);
    };
    const takesKey = () => hero.clicks('Take', called('Innocent looking key'));
    /** From the click on the key to his first call. */
    const callsHim = async () => {
        const before = dayths().length;
        await takesKey();
        await readsTo('Poor puny mortal.');
        await readsOut();
        await until(() => dayths().length === before + 1);
        await time.advance(18);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 383, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const skills = { attack: 99, strength: 99, defence: 99, hitpoints: 99, agility: 40, crafting: 40, magic: 30 };
        const settings = { autoRetaliateEnabled: false };
        const equipment = { main_hand: gameId('rs:rune_scimitar') };
        scene.placePlayer({ at: { x: 3444, y: 3258 }, skills, settings, equipment });
        scene.placeSecondPlayer({ at: BY_ZEALOT, skills, settings, equipment });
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
                const before = { stage: stage(), state: { ...state() }, varps: await varps() };
                await leavesAndComesBack();
                expect({ stage: stage(), state: { ...state() }, varps: await varps() }).toEqual(before);
            }
        },
        PLAY,
    );

    it(
        'keeps points and fungus as they were for who is gone while the cart rolls, whichever way it goes',
        async () => {
            for (const points of [RIGHT, { ...RIGHT, leverB: false }, { ...RIGHT, leverA: false }]) {
                for (const ticks of [1, 5, 8]) {
                    set(3, { ...points, fungusInNearCart: true });
                    await puts(hero.player, BY_BOARD);
                    const before = await varps();
                    await starts(hero.player, hero.channel);
                    await time.advance(ticks);
                    expect(hero.stands().held).toBe(true);
                    await leavesAndComesBack();
                    expect(await varps()).toEqual(before);
                    expect(state().fungusInNearCart).toBe(true);
                }
            }
        },
        PLAY,
    );

    it(
        'leaves nobody in the water who is gone in the lift, and shuts the valve for who is gone before the ghost',
        async () => {
            set(4, { ...UNLOCKED, waterFlows: true });
            carry('rs:tinderbox');
            await puts(hero.player, BY_LIFT);
            await hero.clicks('Go down in', called('Lift'));
            await until(() => where()[0] === DRY_GROUND.x);
            await leavesAndComesBack();
            expect(stage()).toBe(5);
            await hero.channel.walkTo(2726, 4449);
            await time.advance(12);
            expect(where()).toEqual([2726, 4449]);

            set(4, { ...UNLOCKED, waterFlows: true });
            await puts(hero.player, BEFORE_GHOST);
            await hero.channel.walkTo(2802, 4513);
            await until(() => npcsOf('rs:mischievous_ghost').length === 1);
            await leavesAndComesBack();
            expect(state().waterFlows).toBe(false);
            await until(() => !npcsOf('rs:mischievous_ghost').length);
        },
        PLAY,
    );

    it(
        'has the key slip away anew, and Treus Dayth come anew, for who is gone in the middle of it',
        async () => {
            set(7, UNLOCKED);
            carry();
            await puts(hero.player, BY_KEY);
            const lies = npcsOf('rs:innocent_looking_key')[0]!.position.copy();
            await takesKey();
            await until(() => hero.stands().held);
            await leavesAndComesBack();
            expect(npcsOf('rs:innocent_looking_key')[0]!.position.equals(lies)).toBe(true);

            await takesKey();
            await readsTo('What the... ?');
            await leavesAndComesBack();
            expect([stage(), dayths()]).toEqual([7, []]);

            // While he rises
            await takesKey();
            await readsTo('Poor puny mortal.');
            await readsOut();
            await until(() => dayths().length === 1);
            await leavesAndComesBack();
            await time.advance(3);
            expect([stage(), dayths()]).toEqual([8, []]);

            // In the fight: gone, by magic, dead
            await callsHim();
            await leavesAndComesBack();
            await time.advance(3);
            expect(dayths()).toEqual([]);
            await callsHim();
            await hero.teleports();
            expect(dayths()).toEqual([]);
            await puts(hero.player, BY_KEY);
            await callsHim();
            await hero.dies();
            await time.advance(5);
            expect(dayths()).toEqual([]);
            expect(hero.player.position.withinInteractionDistance(new Position(LUMBRIDGE.x, LUMBRIDGE.y, 0), 10)).toBe(true);
            hero.heal();
            await puts(hero.player, BY_KEY);
            await callsHim();
            expect(stage()).toBe(8);
        },
        PLAY,
    );

    it(
        'has beaten him who is gone with the last blow',
        async () => {
            const [ghost] = dayths();
            for (let tick = 0; tick < 200 && ghost!.exists && ghost!.skills.hitpoints.level > 0 && stage() === 8; tick++) {
                hero.heal();
                setHitpoints(ghost!, 1);
                if (!hero.player.interaction.active) {
                    const { x, y } = ghost!.position;
                    await hero.channel.walkTo(x, y - 2).catch(() => undefined);
                    await time.advance(6);
                    await hero.clicks('Attack', called('Treus Dayth')).catch(() => undefined);
                }
                await time.advance(1);
            }
            await leavesAndComesBack();
            expect(stage()).toBe(9);
            await time.advance(6);
            expect(dayths()).toEqual([]);
        },
        PLAY,
    );

    it(
        'loses nothing of what a full pack has no room for',
        async () => {
            set(1, { heardOfKey: true });
            await puts(hero.player, BY_ZEALOT);
            fillPack(hero.player);
            await hero.clicks('Pickpocket', called('Zealot'));
            await until(() => atFeet(hero.player, 'rs:zealot_s_key') === 1);

            set(3, SENT);
            await puts(hero.player, BY_FUNGUS);
            fillPack(hero.player);
            const lines = told(hero.player);
            await hero.clicks('Pick', objectAt(FUNGUS));
            await until(() => lines.includes("You don't have enough inventory space to hold the fungus."));
            expect([held('rs:glowing_fungus'), atFeet(hero.player, 'rs:glowing_fungus')]).toEqual([0, 0]);
            await puts(hero.player, BY_FAR_CART);
            await hero.clicks('Search', objectAt(FAR_CART));
            await readsTo('Take it.');
            await new Conversation(hero.channel, time).click('Take it.');
            await until(() => atFeet(hero.player, 'rs:glowing_fungus') === 1);
            expect(state().fungusInFarCart).toBe(false);

            set(9, UNLOCKED);
            await puts(hero.player, BY_KEY);
            fillPack(hero.player);
            await takesKey();
            await readsTo('You take the key.');
            expect(atFeet(hero.player, 'rs:crystal_mine_key')).toBe(1);

            set(10, UNLOCKED);
            await puts(hero.player, BY_CRYSTAL);
            const { crafting } = hero.player.skills;
            const { level } = crafting;
            crafting.level = 34;
            hero.player.inventory.clear();
            hero.player.giveItem('rs:chisel');
            await hero.clicks('Cut', called('Crystal outcrop'));
            await until(() => lines.includes('You need a Crafting level of 35 to cut a shard from the crystal.'));
            expect([stage(), held('rs:salve_shard')]).toEqual([10, 0]);
            crafting.level = level;
            fillPack(hero.player, { 'rs:chisel': 1 });
            await hero.clicks('Cut', called('Crystal outcrop'));
            await until(() => lines.includes("You don't have enough inventory space to hold the crystal."));
            expect([stage(), held('rs:salve_shard'), atFeet(hero.player, 'rs:salve_shard')]).toEqual([10, 0, 0]);
        },
        PLAY,
    );

    it(
        'has each thing that was lost to be had again',
        async () => {
            const twice = async (again: () => Promise<void>, key: string) => {
                for (let lost = 0; lost < 2; lost++) {
                    carry(...(key === 'rs:salve_shard' ? ['rs:chisel'] : []));
                    await again();
                    await until(() => held(key) === 1);
                    await time.advance(3);
                    hero.player.interfaceState.closeAllSlots();
                }
            };
            set(5, UNLOCKED);
            await puts(hero.player, BY_ZEALOT);
            await twice(() => hero.clicks('Pickpocket', called('Zealot')), 'rs:zealot_s_key');
            await puts(hero.player, BY_FUNGUS);
            await twice(() => hero.clicks('Pick', objectAt(FUNGUS)), 'rs:glowing_fungus');
            set(9, UNLOCKED);
            await puts(hero.player, BY_KEY);
            await twice(takesKey, 'rs:crystal_mine_key');
            set('complete', UNLOCKED);
            await puts(hero.player, BY_CRYSTAL);
            await twice(() => hero.clicks('Cut', called('Crystal outcrop')), 'rs:salve_shard');
            await puts(hero.player, BY_CHISELS);
            carry();
            await hero.clicks('Search', called('Crate'));
            await readsTo('You take a chisel.', ['Yes.']);
            await readsOut();
            expect(held('rs:chisel')).toBe(1);
        },
        PLAY,
    );

    it(
        'has two players at the board at once, each with their own points, and one of them send off a cart the other does not see',
        async () => {
            set(3, { ...RIGHT, fungusInNearCart: true });
            set(3, { ...RIGHT, leverB: false }, them());
            carry();
            await puts(hero.player, BY_BOARD);
            await puts(them(), { ...BY_BOARD, y: BY_BOARD.y - 1 });
            const theirs = await varps(other);
            await starts(hero.player, hero.channel);
            await time.advance(7);
            expect([hero.stands().held, them().lock.locked]).toEqual([true, false]);
            expect(them().interfaceState.widgetOpen('screen')).toBe(false);
            await until(() => state().fungusInFarCart === true);
            expect(await varps(other)).toEqual(theirs);

            // The far cart is full for the one, and empty for the other
            hero.player.interfaceState.closeAllSlots();
            await puts(hero.player, BY_FAR_CART);
            await puts(them(), { ...BY_FAR_CART, y: BY_FAR_CART.y + 1 });
            const theirLines = told(them());
            await other.click((await other.look(8)).entities.find(objectAt(FAR_CART))!.ref, 'Search');
            await until(() => theirLines.includes('The cart is empty.'));
            expect((await new Conversation(other, time).text()).join(' ')).not.toContain('Take it.');
            await hero.clicks('Search', objectAt(FAR_CART));
            await readsTo('Take it.');
            await puts(hero.player, BY_NEAR_CART);
            expect(state().fungusInFarCart).toBe(true);
            const lines = told(hero.player);
            await hero.clicks('Search', objectAt(NEAR_CART));
            await until(() => lines.includes('The cart is empty.'));
            expect(await box()).toBe('');
        },
        PLAY,
    );

    it(
        'has two players in his room at once, each with a Treus Dayth nobody else sees',
        async () => {
            set(8, UNLOCKED);
            set(8, UNLOCKED, them());
            await puts(them(), { ...OUTSIDE_HIS_ROOM });
            await puts(hero.player, BY_KEY);
            await callsHim();
            await puts(them(), { ...BY_KEY, x: BY_KEY.x + 2 });
            expect([(await sees(hero.channel, 'Treus Dayth')).length, (await sees(other, 'Treus Dayth')).length]).toEqual([1, 0]);

            const key = (await sees(other, 'Innocent looking key'))[0];
            await other.click(key.ref, 'Take');
            for (let wait = 0; wait < 40 && dayths().length < 2; wait++) {
                hero.heal();
                await new Conversation(other, time).click(CONTINUE).catch(() => time.advance(1));
            }
            // From his coming on: until he has faded, run his first way and is himself again
            await time.advance(18);
            hero.heal();
            expect(dayths()).toHaveLength(2);
            expect([(await sees(hero.channel, 'Treus Dayth')).length, (await sees(other, 'Treus Dayth')).length]).toEqual([1, 1]);

            // The one leaves, and takes only their own with them
            await leavesAndComesBack();
            await time.advance(3);
            expect(dayths()).toHaveLength(1);
            expect(await sees(other, 'Treus Dayth')).toHaveLength(1);
        },
        PLAY,
    );
});
