import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { Loc } from '@plugins/quests/clock-tower/cage';
import { QUEST_ID, Stage, type TowerState, isDone, stageOf, stateOf } from '@plugins/quests/clock-tower/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { Fighter } from './util/cut-short';
import { atFeet, fillPack } from './util/full-pack';
import { told } from './util/told';

/**
 * Clock Tower cut short: gone at every stage, under each box over the black cog and before the reward; a pack without room for the coins; and two
 * at once in the cellars. plans/server/review/quest-clock-tower.md, 25 to 28.
 */
describe('Clock Tower, cut short', () => {
    const PLAY = 900_000;
    const CONTINUE = 'Click here to continue';
    const WITH_KOJO = new Position(2569, 3248, 0);
    const BY_BLACK_COG = new Position(2612, 9639, 0);
    const BY_RED_COG = new Position(2583, 9614, 0);
    const BY_THE_LEVERS = new Position(2592, 9661, 0);
    const INSIDE_THE_GATE = new Position(2594, 9657, 0);
    const BY_BACK_GATE = new Position(2580, 9656, 0);
    const GATE = new Position(2595, 9657, 0);
    const GATE_OPEN = new Position(2596, 9657, 0);
    const CAGE_LEVER = new Position(2591, 9661, 0);
    const HOT = 'The cog is red hot from flames.';
    const COOL = 'The ice gloves cool down the cog.';
    const INVENTORY = 3;
    /** How long a cog is gone for, and how long the gate stands open. */
    const COMES_BACK = 100;
    const STANDS_OPEN = 499;

    let scene: Scene;
    let time: Lockstep;
    let hero: Fighter;
    let friend: Fighter;

    const them = (): Player => scene.world.findPlayer(scene.username)!;
    const stage = () => stageOf(hero.player);
    const held = (key: string, who = hero.player) => who.inventory.amount(gameId(key));
    const set = (progress: QuestKey, state: Partial<TowerState> = {}, who = hero.player) => {
        const quest = who.getQuest(QUEST_ID);
        Object.assign(quest, { progress, complete: progress === 'complete' });
        Object.assign(quest.metadata, { placed: [], isCooled: false, ratsPoisoned: false, ...state });
        who.sendQuestVarps(QUEST_ID);
    };
    const carries = (who: Player, ...keys: string[]) => {
        who.inventory.clear();
        keys.forEach(key => who.giveItem({ itemId: gameId(key), amount: 1 }));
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
    /** Clicks the cog that lies near, or uses something carried on it. */
    const reachesFor = async (channel: PlayerChannel, key: string, using?: string) => {
        if (using) {
            await channel.openTab(INVENTORY);
            await time.advance(1);
            const carried = (await channel.look(0)).inventory.find(({ id }) => id === gameId(using))!;
            await channel.click(carried.ref, 'Use');
        }
        const [lies] = (await channel.look(12)).groundItems.filter(({ id }) => id === gameId(key));
        expect(lies).toBeDefined();
        const { options } = await channel.menuFor(lies.ref);
        await channel.click(lies.ref, options.find(option => option.startsWith(using ? 'Use' : 'Take'))!);
    };
    const boxSays = (channel: PlayerChannel, text: string) => until(async () => (await box(channel)).includes(text));
    const uses = async (who: Fighter, option: string, at: Position) => {
        await who.clicks(option, ({ type, at: { x, y } }) => type === 'object' && x === at.x && y === at.y);
    };
    const spawnedOn = (at: Position) => hero.player.instance.getTileModifications(at).mods.spawnedObjects.map(({ objectId }) => objectId);
    const isOpen = () => spawnedOn(GATE_OPEN).includes(Loc.gateLeaf);
    /** Talks on until a box has this in it, and leaves that box open. */
    const talksUntil = async (last: string) => {
        const talk = new Conversation(hero.channel, time);
        await put(WITH_KOJO);
        await hero.clicks('Talk-to', ({ name, type }) => type === 'npc' && name === 'Brother Kojo');
        for (let step = 0; step < 30 && !(await box(hero.channel)).includes(last); step++) {
            await talk.click(CONTINUE).catch(() => time.advance(1));
        }
        expect(await box(hero.channel)).toContain(last);
        return talk;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 11, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const at = { x: WITH_KOJO.x, y: WITH_KOJO.y, level: 0 };
        const skills = { hitpoints: 99, defence: 99 };
        scene.placePlayer({ at, skills });
        scene.placeSecondPlayer({ at, skills });
        const begun = await scene.begin();
        ({ time } = begun);
        hero = new Fighter(scene, time, begun.second!);
        friend = new Fighter(scene, time, begun.player);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is kept at every stage, with its cogs, the cooled one and the poisoned rats (25)',
        async () => {
            const kept: Partial<TowerState> = { placed: ['white', 'black'], isCooled: true, ratsPoisoned: true };
            for (const at of Object.values(Stage)) {
                set(at, kept);
                await leavesAndComesBack();
                expect([stage(), stateOf(hero.player)]).toEqual([at, kept]);
                expect((await hero.channel.varp(10)).value).toBe(at + 16);
            }
        },
        PLAY,
    );

    it(
        'has the cog cooled and still lying when gone under the box of the gloves, and takes one cog by them (6, 7, 26)',
        async () => {
            set(Stage.looksForCogs);
            carries(hero.player);
            hero.player.equipment.set(equipmentIndex('hands'), { itemId: gameId('rs:ice_gloves'), amount: 1 });
            await put(BY_BLACK_COG);
            await reachesFor(hero.channel, 'rs:black_cog');
            await boxSays(hero.channel, COOL);
            expect(held('rs:black_cog')).toBe(0);
            await leavesAndComesBack();
            expect([stateOf(hero.player).isCooled, held('rs:black_cog')]).toEqual([true, 0]);

            // Cool for them now: no box any more
            await reachesFor(hero.channel, 'rs:black_cog');
            await until(() => held('rs:black_cog') === 1);
            await until(
                async () => (await hero.channel.look(12)).groundItems.some(({ id }) => id === gameId('rs:black_cog')),
                COMES_BACK + 10,
            );

            // And read to its end, the box itself hands it over
            set(Stage.looksForCogs);
            carries(hero.player);
            await reachesFor(hero.channel, 'rs:black_cog');
            await boxSays(hero.channel, COOL);
            await time.advance(1);
            await new Conversation(hero.channel, time).click(CONTINUE);
            await until(() => held('rs:black_cog') === 1);
            await until(
                async () => (await hero.channel.look(12)).groundItems.some(({ id }) => id === gameId('rs:black_cog')),
                COMES_BACK + 10,
            );
        },
        PLAY,
    );

    it(
        'has the bucket back and the cog cooled when gone under the box of the water, which cools it for nobody else (5, 26, 28)',
        async () => {
            set(Stage.looksForCogs);
            hero.player.equipment.clear();
            carries(hero.player, 'rs:bucket_of_water');
            set(Stage.looksForCogs, {}, them());
            carries(them());
            await put(BY_BLACK_COG);
            await put(new Position(BY_BLACK_COG.x, BY_BLACK_COG.y - 1, 0), them());
            await reachesFor(hero.channel, 'rs:black_cog', 'rs:bucket_of_water');
            await boxSays(hero.channel, 'You pour water over the cog.');
            await leavesAndComesBack();
            expect([held('rs:bucket_of_water'), held('rs:bucket'), stateOf(hero.player).isCooled]).toEqual([0, 1, true]);

            await reachesFor(friend.channel, 'rs:black_cog');
            await boxSays(friend.channel, HOT);
            expect(held('rs:black_cog', them())).toBe(0);
            await reachesFor(hero.channel, 'rs:black_cog');
            await until(() => held('rs:black_cog') === 1);
            await time.advance(2);
            expect((await friend.channel.look(12)).groundItems.filter(({ id }) => id === gameId('rs:black_cog'))).toEqual([]);
        },
        PLAY,
    );

    it(
        'gives one cog to two who reach for it, and the other when it comes back (28)',
        async () => {
            set(Stage.looksForCogs);
            set(Stage.looksForCogs, {}, them());
            carries(hero.player);
            carries(them());
            await put(BY_RED_COG);
            await put(BY_RED_COG, them());
            await reachesFor(hero.channel, 'rs:red_cog');
            await reachesFor(friend.channel, 'rs:red_cog');
            await until(() => held('rs:red_cog') + held('rs:red_cog', them()) > 0);
            await time.advance(4);
            expect(held('rs:red_cog') + held('rs:red_cog', them())).toBe(1);
            await until(
                async () => (await hero.channel.look(12)).groundItems.some(({ id }) => id === gameId('rs:red_cog')),
                COMES_BACK + 10,
            );
        },
        PLAY,
    );

    it(
        'opens the cage from inside, for both and for 500 ticks, the lever turning with it, though who opened it is gone (13, 15, 28)',
        async () => {
            await put(INSIDE_THE_GATE);
            await put(BY_THE_LEVERS, them());
            await uses(hero, 'Open', GATE);
            await until(isOpen, 8);
            const opened = scene.world.currentTick;
            expect(spawnedOn(CAGE_LEVER)).toContain(Loc.cageLeverPulled);
            await time.advance(2);
            const seen = (await friend.channel.look(12)).entities.filter(({ type }) => type === 'object').map(({ id }) => id);
            expect([seen.includes(Loc.gate), seen.includes(Loc.cageLeverPulled)]).toEqual([false, true]);
            await leavesAndComesBack();
            expect(isOpen()).toBe(true);
            await until(() => !isOpen(), STANDS_OPEN);
            expect(scene.world.currentTick - opened).toBe(STANDS_OPEN);
            expect(spawnedOn(CAGE_LEVER)).toEqual([]);
        },
        PLAY,
    );

    it(
        'lets nobody through the gate at the back but whoever has fed the rats (18, 28)',
        async () => {
            set(Stage.looksForCogs, { ratsPoisoned: true });
            set(Stage.looksForCogs, {}, them());
            await put(BY_BACK_GATE);
            await put(new Position(BY_BACK_GATE.x, BY_BACK_GATE.y + 1, 0), them());
            const theirs = told(them());
            await uses(friend, 'Go-through', new Position(2579, 9656, 0));
            await until(() => theirs.includes('This door does not seem to be openable.'));
            await uses(hero, 'Go-through', new Position(2579, 9656, 0));
            await boxSays(hero.channel, 'The death throes of the rats');
            // Gone under the box, they stand where they stood
            await leavesAndComesBack();
            expect(hero.player.position.x).toBeGreaterThanOrEqual(2579);
            await uses(hero, 'Go-through', new Position(2579, 9656, 0));
            await boxSays(hero.channel, 'The death throes of the rats');
            await time.advance(1);
            await new Conversation(hero.channel, time).click(CONTINUE);
            await until(() => hero.player.position.x < 2579, 8);
        },
        PLAY,
    );

    it(
        'is paid once, by the last box alone, and at the feet of whoever has no room (24, 27)',
        async () => {
            set(Stage.placedAll, { placed: ['red', 'blue', 'white', 'black'] });
            fillPack(hero.player);
            await talksUntil('And as promised, here is your reward!');
            await leavesAndComesBack();
            expect([stage(), atFeet(hero.player, 'rs:coins')]).toEqual([Stage.placedAll, 0]);
            const talk = await talksUntil('And as promised, here is your reward!');
            await time.advance(1);
            await talk.click(CONTINUE);
            await until(() => isDone(hero.player), 5);
            expect(atFeet(hero.player, 'rs:coins')).toBe(500);
            await leavesAndComesBack();
            await talksUntil("It's just like new.");
            expect([isDone(hero.player), held('rs:coins')]).toEqual([true, 0]);
        },
        PLAY,
    );
});
