import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { LOCK } from '@plugins/quests/tribal-totem/mansion';
import { LABEL, QUEST_ID, Stage, TOTEM, finds, hasFound, isDone, stageOf } from '@plugins/quests/tribal-totem/stages';
import type { EntityView } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { Fighter } from './util/cut-short';
import { atFeet, fillPack } from './util/full-pack';
import { told } from './util/told';

/**
 * Tribal Totem cut short: gone at every stage, before a box is clicked away, at the lock and in the middle of the fall; a pack without room; a
 * thief not good enough for the stairs; and a totem lost. plans/server/review/totem-should-be-so.md.
 */
describe('Tribal Totem, cut short', () => {
    const PLAY = 900_000;
    const CONTINUE = 'Click here to continue';
    const BY_KANGAI = new Position(2791, 3181, 0);
    const DEPOT = new Position(2649, 3273, 0);
    const BY_THE_LOCK = new Position(2634, 3322, 0);
    const BY_THE_STAIRS = new Position(2632, 3325, 0);
    const BY_THE_CHEST = new Position(2638, 3323, 1);

    let scene: Scene;
    let time: Lockstep;
    let hero: Fighter;

    const stage = () => stageOf(hero.player);
    const held = (key: string) => hero.player.inventory.amount(gameId(key));
    const where = () => ({ x: hero.player.position.x, y: hero.player.position.y, level: hero.player.position.level });
    const set = (progress: QuestKey, who: Player = hero.player) => {
        Object.assign(who.getQuest(QUEST_ID), { progress, complete: progress === 'complete' });
        who.sendQuestVarps(QUEST_ID);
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
        (...ids: number[]) =>
        ({ type, id }: EntityView): boolean =>
            type === 'object' && ids.includes(id ?? -1);
    const box = async () => (await new Conversation(hero.channel, time).text()).join(' ');
    const readsUntil = async (last: string) => {
        const talk = new Conversation(hero.channel, time);
        for (let step = 0; step < 20 && !(await box()).includes(last); step++) {
            await talk.click(CONTINUE).catch(() => time.advance(1));
        }
        expect(await box()).toContain(last);
        return talk;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 201, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const at = { x: DEPOT.x, y: DEPOT.y, level: 0 };
        scene.placePlayer({ at });
        scene.placeSecondPlayer({ at, skills: { hitpoints: 60, defence: 60 } });
        const begun = await scene.begin();
        ({ time } = begun);
        hero = new Fighter(scene, time, begun.second!);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is kept at every stage, and so is what has been found out',
        async () => {
            for (const at of Object.values(Stage)) {
                set(at);
                await leavesAndComesBack();
                expect(stage()).toBe(at);
            }
            finds(hero.player, 'openedLock');
            finds(hero.player, 'foundTrap');
            await leavesAndComesBack();
            expect([hasFound(hero.player, 'openedLock'), hasFound(hero.player, 'foundTrap')]).toEqual([true, true]);
            const { metadata } = hero.player.getQuest(QUEST_ID);
            Object.keys(metadata).forEach(key => delete metadata[key]);
        },
        PLAY,
    );

    it(
        'has the label only once its box is clicked away, and swaps it only so; a full pack has it at the feet',
        async () => {
            set(Stage.started);
            carries();
            await put(DEPOT);
            await hero.clicks('Investigate', isObject(2707));
            await readsUntil('You carefully peel it off and take it.');
            await leavesAndComesBack();
            expect(held(LABEL)).toBe(0);
            fillPack(hero.player);
            await hero.clicks('Investigate', isObject(2707));
            await (await readsUntil('You carefully peel it off and take it.')).click(CONTINUE);
            await time.advance(1);
            expect(atFeet(hero.player, LABEL)).toBe(1);
        },
        PLAY,
    );

    it(
        'has a lock at AAAA for whoever comes back, and tells nobody else what it is at',
        async () => {
            set(Stage.insideMansion);
            carries();
            await put(BY_THE_LOCK);
            await hero.clicks('Open', isObject(2705));
            await time.advance(2);
            await hero.channel.click(`widget:${(LOCK.widgetId << 16) | LOCK.forth[0]}`);
            await time.advance(1);
            await leavesAndComesBack();
            await put(BY_THE_LOCK);
            await hero.clicks('Open', isObject(2705));
            await time.advance(2);
            const { screen = [] } = (await hero.channel.interfaces()).widgets;
            const first = screen.find(({ ref }) => ref === `widget:${(LOCK.widgetId << 16) | LOCK.letters[0]}`);
            expect([first?.text, hasFound(hero.player, 'openedLock')]).toEqual(['A', false]);
        },
        PLAY,
    );

    it(
        'finds no trap below 21 Thieving, and falls; gone in the middle of it, stands by the stairs again',
        async () => {
            await put(BY_THE_STAIRS);
            const lines = told(hero.player);
            await hero.clicks('Investigate', isObject(2711));
            await until(() => lines.includes("You don't find anything interesting"));
            expect(hasFound(hero.player, 'foundTrap')).toBe(false);
            await hero.clicks('Climb-up', isObject(2711));
            await until(() => lines.includes('As you climb the stairs you hear a click...'));
            await leavesAndComesBack();
            await time.advance(6);
            expect([where(), hero.stands().held]).toEqual([{ x: 2631, y: 3325, level: 0 }, false]);

            const after = told(hero.player);
            await hero.clicks('Climb-up', isObject(2711));
            await until(() => after.includes('You have fallen through a trap!'));
            const { level } = hero.player.skills.hitpoints;
            await leavesAndComesBack();
            await time.advance(6);
            expect([where().y, hero.stands().held]).toEqual([9719, false]);
            expect(hero.player.skills.hitpoints.level).toBe(level);
        },
        PLAY,
    );

    it(
        'has another totem out of the chest for whoever has lost theirs, and at the feet without room',
        async () => {
            fillPack(hero.player);
            for (let round = 0; round < 2; round++) {
                await put(BY_THE_CHEST);
                await hero.clicks('Open', isObject(2709));
                await time.advance(4);
                await hero.clicks('Search', isObject(2710));
                await (await readsUntil('Inside the chest you find the tribal totem.')).click(CONTINUE);
                await time.advance(2);
            }
            expect(atFeet(hero.player, TOTEM)).toBe(2);
        },
        PLAY,
    );

    it(
        'keeps the totem until the last box, and is paid once, at the feet when there is no room',
        async () => {
            set(Stage.insideMansion);
            fillPack(hero.player);
            hero.player.inventory.remove(0);
            hero.player.giveItem({ itemId: gameId(TOTEM), amount: 1 });
            const talksToKangai = async () => {
                await put(BY_KANGAI);
                await hero.clicks('Talk-to', ({ name, type }) => type === 'npc' && name === 'Kangai Mau');
                return readsUntil('You hand over the Tribal Totem.');
            };
            await talksToKangai();
            await leavesAndComesBack();
            expect([stage(), held(TOTEM)]).toEqual([Stage.insideMansion, 1]);
            const { exp } = hero.player.skills.thieving;
            await (await talksToKangai()).click(CONTINUE);
            await until(() => isDone(hero.player), 5);
            // One in the totem's place, and four at the feet
            expect([held('rs:swordfish'), atFeet(hero.player, 'rs:swordfish')]).toEqual([1, 4]);
            await leavesAndComesBack();
            expect([isDone(hero.player), held(TOTEM), hero.player.skills.thieving.exp - exp]).toEqual([true, 0, 1775]);
        },
        PLAY,
    );
});
