import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { LADDER, LADDER_AT } from '@plugins/quests/monks-friend/ladder';
import { BLANKET, JUG_OF_WATER, LAW_RUNE, LOGS, QUEST_ID, Stage, isDone, stageOf } from '@plugins/quests/monks-friend/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { Fighter } from './util/cut-short';
import { atFeet, fillPack } from './util/full-pack';
import { told } from './util/told';

/**
 * Monk's Friend cut short: gone at every stage, before a gift is taken and in the middle of the party; a pack without room for the runes; and two
 * at once, at the ring and at the party. plans/server/review/monks-friend-should-be-so.md.
 */
describe("Monk's Friend, cut short", () => {
    const PLAY = 900_000;
    const CONTINUE = 'Click here to continue';
    const WITH_OMAD = new Position(2604, 3210, 0);
    const WITH_CEDRIC = new Position(2611, 3258, 0);
    const BY_THE_LADDER = new Position(2561, 3221, 0);
    const AWAY_FROM_IT = new Position(2561, 3228, 0);
    const APPEARS = 'A ladder mysteriously appears.';

    let scene: Scene;
    let time: Lockstep;
    let hero: Fighter;
    let friend: PlayerChannel;

    const them = (): Player => scene.world.findPlayer(scene.username)!;
    const stage = () => stageOf(hero.player);
    const held = (key: string) => hero.player.inventory.amount(gameId(key));
    const set = (progress: QuestKey, who = hero.player) => {
        Object.assign(who.getQuest(QUEST_ID), { progress, complete: progress === 'complete' });
        who.sendQuestVarps(QUEST_ID);
    };
    const carries = (...keys: string[]) => {
        hero.player.inventory.clear();
        keys.forEach(key => hero.player.giveItem({ itemId: gameId(key), amount: 1 }));
    };
    const until = async (done: () => boolean, most = 200) => {
        for (let wait = 0; wait < most && !done(); wait++) {
            await time.advance(1);
        }
        expect(done()).toBe(true);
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
    const ladder = () =>
        hero.player.instance.getTileModifications(LADDER_AT).mods.spawnedObjects.some(({ objectId }) => objectId === LADDER);
    /** Talks on until a box has this in it, and leaves that box open. */
    const talksUntil = async (name: string, at: Position, last: string, channel = hero.channel) => {
        const talk = new Conversation(channel, time);
        const box = async () => (await talk.text()).join(' ');
        await put(at, channel === hero.channel ? hero.player : them());
        await new Fighter(scene, time, channel).clicks('Talk-to', ({ name: each, type }) => type === 'npc' && each === name);
        for (let step = 0; step < 30 && !(await box()).includes(last); step++) {
            await talk.click(CONTINUE).catch(() => time.advance(1));
        }
        expect(await box()).toContain(last);
        return talk;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 31, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const at = { x: AWAY_FROM_IT.x, y: AWAY_FROM_IT.y, level: 0 };
        scene.placePlayer({ at });
        scene.placeSecondPlayer({ at });
        const begun = await scene.begin();
        ({ time, player: friend } = begun);
        hero = new Fighter(scene, time, begun.second!);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is kept at every stage',
        async () => {
            for (const at of Object.values(Stage)) {
                set(at);
                await leavesAndComesBack();
                expect(stage()).toBe(at);
            }
        },
        PLAY,
    );

    it(
        'keeps what is given until the talk about it is over',
        async () => {
            for (const [at, key, name, where, last, next] of [
                [Stage.looksForBlanket, BLANKET, 'Brother Omad', WITH_OMAD, 'Farewell brave traveller!', Stage.returnedBlanket],
                [Stage.findsWater, JUG_OF_WATER, 'Brother Cedric', WITH_CEDRIC, "Aah! That's better!", Stage.gaveWater],
                [Stage.findsWood, LOGS, 'Brother Cedric', WITH_CEDRIC, "Ok! I'll see you later!", Stage.cartIsMended],
            ] as const) {
                set(at);
                carries(key, key);
                await talksUntil(name, where, last);
                await leavesAndComesBack();
                expect([key, stage(), held(key)]).toEqual([key, at, 2]);
                await (await talksUntil(name, where, last)).click(CONTINUE);
                await until(() => stage() === next, 5);
                expect([key, held(key)]).toEqual([key, 1]);
            }
        },
        PLAY,
    );

    it(
        'has one ladder for everybody at the ring, and comes for whoever logs in there',
        async () => {
            set(Stage.looksForBlanket);
            await put(AWAY_FROM_IT, them());
            const theirs = told(them());
            // Who has not heard of the cave has none come, and sees one that has
            await put(BY_THE_LADDER, them());
            expect([ladder(), theirs]).toEqual([false, []]);
            await put(BY_THE_LADDER);
            expect(ladder()).toBe(true);
            await time.advance(3);
            expect(theirs).not.toContain(APPEARS);
            await put(AWAY_FROM_IT, them());

            await leavesAndComesBack();
            await until(() => !ladder(), 200);
            const lines = told(hero.player);
            await until(ladder, 3);
            expect(lines.filter(line => line === APPEARS)).toHaveLength(1);
        },
        PLAY,
    );

    it(
        'has the party again after leaving it, and no runes for half of one',
        async () => {
            set(Stage.cartIsMended);
            carries();
            await (await talksUntil('Brother Omad', WITH_OMAD, "OK, let's party!")).click(CONTINUE);
            await time.advance(10);
            expect(hero.player.delayManager.isDelayed()).toBe(true);
            await leavesAndComesBack();
            await time.advance(40);
            expect([stage(), held(LAW_RUNE), hero.stands().held]).toEqual([Stage.cartIsMended, 0, false]);
        },
        PLAY,
    );

    it(
        'dances two at once, each to their own end, and lays the runes at the feet of whoever has no room',
        async () => {
            set(Stage.cartIsMended, them());
            fillPack(hero.player);
            const { woodcutting } = hero.player.skills;
            const before = woodcutting.exp;
            const theirs = await talksUntil('Brother Omad', WITH_OMAD, "OK, let's party!", friend);
            await (await talksUntil('Brother Omad', WITH_OMAD, "OK, let's party!")).click(CONTINUE);
            await time.advance(4);
            await theirs.click(CONTINUE);
            await until(() => isDone(hero.player), 40);
            expect([atFeet(hero.player, LAW_RUNE), woodcutting.exp - before]).toEqual([8, 2000]);
            await until(() => isDone(them()), 20);
            expect(them().inventory.amount(gameId(LAW_RUNE))).toBe(8);
            await time.advance(40);
            await leavesAndComesBack();
            expect([isDone(hero.player), hero.player.skills.woodcutting.exp - before]).toEqual([true, 2000]);
        },
        PLAY,
    );
});
