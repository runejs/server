import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { type ObservatoryState, QUEST_ID, Stage, isDone, stageOf, stateOf } from '@plugins/quests/observatory-quest/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Fighter } from './util/cut-short';
import { atFeet, fillPack } from './util/full-pack';

/**
 * Observatory Quest cut short: gone in the middle of a gift and at the telescope, packs without room, and two at one gate and one telescope.
 * plans/server/review/quest-observatory-quest.md.
 */
describe('Observatory Quest, cut short', () => {
    const PLAY = 900_000;
    const RECEPTION = new Position(2438, 3187, 0);
    const DOME = new Position(2440, 3161, 0);
    const BEFORE_GATE = new Position(2391, 9459, 0);
    const GATE_Y = 9457;
    const INVENTORY = 3;

    let scene: Scene;
    let time: Lockstep;
    let hero: Fighter;
    let friend: PlayerChannel;

    const them = (): Player => scene.world.findPlayer(scene.username)!;
    const held = (key: string) => hero.player.inventory.amount(gameId(key));
    const set = (progress: QuestKey, state: Partial<ObservatoryState> = {}, who = hero.player) => {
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
    const talksTo = (name: string) => hero.clicks('Talk-to', entity => entity.type === 'npc' && entity.name === name);
    const seesStars = async (who: Fighter, player: () => Player) => {
        await who.clicks('Use', ({ name }) => name === 'Telescope');
        await who.talksUntil(() => player().interfaceState.widgetOpen('screen'));
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 96, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const at = { x: RECEPTION.x, y: RECEPTION.y, level: 0 };
        const skills = { hitpoints: 99, defence: 99, crafting: 40 };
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
        'has given the planks and stands at the next stage, gone in the very box',
        async () => {
            set(Stage.needsPlanks);
            carries({ 'rs:plank': 3 });
            await put(RECEPTION);
            await talksTo('Observatory professor');
            await hero.talksUntil(() => held('rs:plank') === 0);
            await leavesAndComesBack();
            expect([stageOf(hero.player), held('rs:plank')]).toEqual([Stage.needsBronze, 0]);
        },
        PLAY,
    );

    it(
        'is given the glass once there is room for it, and not before (3)',
        async () => {
            set(Stage.needsMould);
            fillPack(hero.player, { 'rs:lens_mould': 1 });
            await put(RECEPTION);
            await talksTo('Observatory professor');
            let spoke = false;
            await hero.talksUntil(() => {
                const isOpen = hero.player.interfaceState.widgetOpen('chatbox');
                spoke ||= isOpen;
                return spoke && !isOpen;
            });
            expect([stageOf(hero.player), held('rs:molten_glass'), atFeet(hero.player, 'rs:molten_glass')]).toEqual([
                Stage.needsMould,
                0,
                0,
            ]);
            hero.player.removeFirstItem('rs:jug');
            await put(RECEPTION);
            await talksTo('Observatory professor');
            await hero.talksUntil(() => held('rs:molten_glass') === 1);
            await leavesAndComesBack();
            expect([stageOf(hero.player), held('rs:molten_glass'), held('rs:lens_mould')]).toEqual([Stage.needsLens, 1, 1]);
        },
        PLAY,
    );

    it(
        'looks once more when gone before the professor spoke, and has the gift at the feet when there is no room (13, 14)',
        async () => {
            set(Stage.mayLook);
            fillPack(hero.player);
            await put(DOME);
            await seesStars(hero, () => hero.player);
            await leavesAndComesBack();
            expect(stageOf(hero.player)).toBe(Stage.mayLook);

            await put(DOME);
            await seesStars(hero, () => hero.player);
            hero.player.interfaceState.closeAllSlots();
            await hero.talksUntil(() => isDone(hero.player), ['What am I looking at?']);
            expect(atFeet(hero.player, 'rs:uncut_sapphire')).toBe(1);
            await leavesAndComesBack();
            expect(isDone(hero.player)).toBe(true);
        },
        PLAY,
    );

    it(
        'opens the gate to whoever has the key, and to nobody beside them (9)',
        async () => {
            set(Stage.needsMould);
            set(Stage.needsMould, {}, them());
            carries({ 'rs:keep_key': 1 });
            await put(BEFORE_GATE);
            await put(BEFORE_GATE, them());
            const other = new Fighter(scene, time, friend);
            const isGate = ({ name }: { name: string | null }) => name === 'Keep gate';
            await hero.channel.openTab(INVENTORY);
            await time.advance(1);
            const key = (await hero.channel.look(0)).inventory.find(({ id }) => id === gameId('rs:keep_key'))!;
            await hero.channel.click(key.ref, 'Use');
            await hero.clicks('Use', isGate);
            await until(() => stateOf(hero.player).gateIsOpen, 12);
            await until(() => hero.player.position.y <= GATE_Y, 12);
            await other.clicks('Open', isGate);
            await time.advance(6);
            expect([them().position.y > GATE_Y, stateOf(them()).gateIsOpen]).toEqual([true, false]);
            await leavesAndComesBack();
            expect([stateOf(hero.player).gateIsOpen, held('rs:keep_key')]).toEqual([true, 0]);
        },
        PLAY,
    );

    it(
        'shows two at one telescope a sign each',
        async () => {
            for (const who of [hero.player, them()]) {
                set(Stage.mayLook, {}, who);
                carries({}, who);
                await put(DOME, who);
            }
            await seesStars(hero, () => hero.player);
            await seesStars(new Fighter(scene, time, friend), them);
            expect([stateOf(hero.player).sign, stateOf(them()).sign].filter(Boolean)).toHaveLength(2);
        },
        PLAY,
    );
});
