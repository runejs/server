import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { QUEST_ID, Stage, type WorkshopState, isDone, stateOf } from '@plugins/quests/elemental-workshop/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Fighter } from './util/cut-short';
import { atFeet, fillPack } from './util/full-pack';

/**
 * Elemental Workshop I cut short: gone at the valve, with the lava poured, with the ore in the furnace and at the bench; key and book lost and
 * found again; packs without room; two at one machine and at one rock; and a woken rock left alone. plans/server/review/quest-elemental-workshop.md.
 */
describe('Elemental Workshop I, cut short', () => {
    const PLAY = 900_000;
    const BY_BOOKCASE = new Position(2715, 3481, 0);
    const BY_CONTROL = new Position(2713, 9907, 0);
    const BY_FURNACE = new Position(2724, 9875, 0);
    const BY_BENCH = new Position(2717, 9889, 0);
    const BY_BOXES = new Position(2724, 9893, 0);
    const AMONG_ROCKS = new Position(2696, 9879, 0);
    const FAR_OFF = new Position(2716, 9888, 0);
    const [ROCK, ELEMENTAL] = ['rs:elemental_rock', 'rs:earth_elemental:4910'];
    const ALL_ON: Partial<WorkshopState> = {
        foundKey: true,
        west: true,
        east: true,
        wheelTurns: true,
        bellowsMended: true,
        furnaceLit: true,
        bellowsPump: true,
        beenDown: true,
    };

    let scene: Scene;
    let time: Lockstep;
    let hero: Fighter;
    let friend: PlayerChannel;

    const them = (): Player => scene.world.findPlayer(scene.username)!;
    const held = (key: string) => hero.player.inventory.amount(gameId(key));
    const set = (progress: QuestKey, state: Partial<WorkshopState> = {}, who = hero.player) => {
        const quest = who.getQuest(QUEST_ID);
        Object.assign(quest, { progress, complete: progress === 'complete', metadata: { ...state } });
        who.sendQuestVarps(QUEST_ID);
    };
    const carries = (stacks: Record<string, number>, who = hero.player) => {
        who.inventory.clear();
        for (const [key, amount] of Object.entries(stacks)) {
            for (let n = 0; n < amount; n++) {
                who.giveItem({ itemId: gameId(key), amount: 1 });
            }
        }
    };
    const put = async (at: Position, who = hero.player) => {
        who.interfaceState.closeAllSlots();
        who.teleport(at.copy());
        await time.advance(2);
    };
    const until = async (done: () => boolean, most = 40) => {
        for (let wait = 0; wait < most && !done(); wait++) {
            await time.advance(1);
        }
        expect(done()).toBe(true);
    };
    const leavesAndComesBack = async () => {
        await hero.isTakenOut();
        await hero.comesBack();
    };
    const INVENTORY = 3;
    const usesOn = async (key: string, name: string) => {
        await hero.channel.openTab(INVENTORY);
        await time.advance(1);
        const slot = (await hero.channel.look(0)).inventory.find(({ id }) => id === gameId(key))!;
        await hero.channel.click(slot.ref, 'Use');
        await hero.clicks('Use', entity => entity.type === 'object' && entity.name === name);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 22, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const at = { x: FAR_OFF.x, y: FAR_OFF.y, level: 0 };
        const skills = { hitpoints: 99, defence: 99, mining: 40, smithing: 40, crafting: 40 };
        scene.placePlayer({ at, skills });
        scene.placeSecondPlayer({ at, skills });
        const begun = await scene.begin();
        ({ time, player: friend } = begun);
        hero = new Fighter(scene, time, begun.second!);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'has every machine as it was left, after a logout',
        async () => {
            set(Stage.started, ALL_ON);
            await time.advance(2);
            const before = (await hero.channel.varp(299)).value;
            expect(before).not.toBe(0);
            await leavesAndComesBack();
            expect(stateOf(hero.player)).toMatchObject(ALL_ON);
            expect((await hero.channel.varp(299)).value).toBe(before);
        },
        PLAY,
    );

    it(
        'has each machine for each player: one turns a control, the other sees it red',
        async () => {
            set(Stage.started);
            set(Stage.started, {}, them());
            await put(BY_CONTROL);
            await put(BY_CONTROL, them());
            await hero.clicks('Turn', ({ name, at }) => name === 'Water controls' && at.x === 2713);
            await until(() => stateOf(hero.player).west, 10);
            expect([stateOf(them()).west, (await friend.varp(299)).value]).toEqual([false, 2]);
        },
        PLAY,
    );

    it(
        'has turned nothing when gone at the valve, and lit nothing when gone with the lava poured',
        async () => {
            await hero.clicks('Turn', ({ name, at }) => name === 'Water controls' && at.x === 2713);
            await time.advance(1);
            await leavesAndComesBack();
            expect(stateOf(hero.player).west).toBe(true);

            set(Stage.started);
            carries({ 'rs:a_stone_bowl:2889': 1 });
            await put(BY_FURNACE);
            await usesOn('rs:a_stone_bowl:2889', 'Furnace');
            await until(() => held('rs:a_stone_bowl') === 1, 10);
            await leavesAndComesBack();
            expect([held('rs:a_stone_bowl'), held('rs:a_stone_bowl:2889')]).toEqual([1, 0]);
        },
        PLAY,
    );

    it(
        'has the metal when gone with the ore in the furnace, and the shield and the quest when gone at the bench',
        async () => {
            set(Stage.started, ALL_ON);
            carries({ 'rs:elemental_ore': 1, 'rs:coal': 4 });
            await put(BY_FURNACE);
            await usesOn('rs:elemental_ore', 'Furnace');
            await until(() => held('rs:elemental_ore') === 0, 10);
            expect(held('rs:elemental_metal')).toBe(0);
            await leavesAndComesBack();
            expect([held('rs:elemental_metal'), held('rs:coal')]).toEqual([1, 0]);

            carries({ 'rs:elemental_metal': 1, 'rs:hammer': 1, 'rs:slashed_book': 1 });
            await put(BY_BENCH);
            await usesOn('rs:elemental_metal', 'Workbench');
            await until(() => held('rs:elemental_metal') === 0, 10);
            expect(held('rs:elemental_shield')).toBe(0);
            await leavesAndComesBack();
            expect([held('rs:elemental_shield'), isDone(hero.player)]).toEqual([1, true]);
        },
        PLAY,
    );

    it(
        'finds the cut book and the key again in the bookcase, and leaves the book there when there is no room',
        async () => {
            set(Stage.started, { foundKey: true });
            carries({});
            await put(BY_BOOKCASE);
            const searches = () => hero.clicks('Search', ({ name, at }) => name === 'Bookcase' && at.x === 2716);
            await searches();
            await until(() => held('rs:slashed_book') === 1, 10);
            const boxOf = async () => (await hero.channel.interfaces()).widgets;
            for (let n = 0; n < 4 && held('rs:battered_key') === 0; n++) {
                await time.advance(1);
                const { chatbox = [], dialogue = [] } = await boxOf();
                const next = [...chatbox, ...dialogue].find(({ text }) => text === 'Click here to continue');
                if (next) {
                    await hero.channel.click(next.ref);
                }
                await time.advance(1);
            }
            expect([held('rs:slashed_book'), held('rs:battered_key')]).toEqual([1, 1]);

            set(Stage.started);
            fillPack(hero.player);
            await put(BY_BOOKCASE);
            await searches();
            await time.advance(5);
            expect([held('rs:battered_book'), atFeet(hero.player, 'rs:battered_book')]).toEqual([0, 0]);
        },
        PLAY,
    );

    it(
        'has the bowl at the feet of whoever has no room for it',
        async () => {
            fillPack(hero.player);
            await put(BY_BOXES);
            await hero.clicks('Search', ({ name }) => name === 'Boxes');
            await until(() => atFeet(hero.player, 'rs:a_stone_bowl') === 1, 10);
        },
        PLAY,
    );

    const isWoken = (npc: Npc | null): boolean => npc?.key === ELEMENTAL;
    const woken = (): Npc[] => scene.world.npcList.filter(isWoken) as Npc[];

    it(
        'wakes one rock for two who ask for it at once, and it lies down where it lay once it is left alone',
        async () => {
            for (const who of [hero.player, them()]) {
                set(Stage.started, ALL_ON, who);
                carries({ 'rs:bronze_pickaxe': 1 }, who);
                await put(AMONG_ROCKS, who);
            }
            const rocks = scene.world.npcList.filter(npc => npc?.key === ROCK).length;
            const nearest = (await hero.channel.look(8)).entities
                .filter(({ type, name }) => type === 'npc' && name === 'Elemental rock')
                .sort(
                    (one, other) => Math.hypot(one.at.x - 2696, one.at.y - 9879) - Math.hypot(other.at.x - 2696, other.at.y - 9879),
                )[0].at;
            const isIt = ({ name, at }: { name: string | null; at: { x: number; y: number } }) =>
                name === 'Elemental rock' && at.x === nearest.x && at.y === nearest.y;
            const other = new Fighter(scene, time, friend);
            const [mine, theirs] = [await hero.inReach('Mine', isIt), await other.inReach('Mine', isIt)];
            await hero.channel.click(mine, 'Mine');
            await friend.click(theirs, 'Mine');
            await until(() => woken().length > 0, 15);
            await time.advance(4);
            expect(woken()).toHaveLength(1);
            const [elemental] = woken();
            await put(FAR_OFF);
            await put(FAR_OFF, them());
            await until(() => woken().length === 0, 60);
            expect([elemental.key, elemental.position.x, elemental.position.y]).toEqual([ROCK, nearest.x, nearest.y]);
            expect(scene.world.npcList.filter(npc => npc?.key === ROCK)).toHaveLength(rocks);
        },
        PLAY,
    );
});
