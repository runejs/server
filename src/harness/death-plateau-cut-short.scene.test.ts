import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { ORDER } from '@plugins/quests/death-plateau/castle';
import { CONTINUE, ROLL, TABLE } from '@plugins/quests/death-plateau/dice';
import {
    CERTIFICATE,
    CLIMBING_BOOTS,
    COINS,
    COMBINATION,
    HAROLDS_PURSE,
    IOU,
    QUEST_ID,
    SECRET_WAY_MAP,
    Stage,
    WayUp,
    haroldsMoney,
    isDone,
    stageOf,
    wayUpOf,
} from '@plugins/quests/death-plateau/stages';
import type { EntityView } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { Fighter } from './util/cut-short';
import { atFeet, fillPack } from './util/full-pack';
import { told } from './util/told';

/**
 * Death Plateau cut short: gone at every stage of both threads; up from Harold's table before, in and after a throw; a stake he will not take;
 * what is lost and given again; the balls in the wrong places; and the danger sign, read, walked off from and left. The page:
 * plans/server/review/quest-death-plateau.md.
 */
describe('Death Plateau, cut short', () => {
    const PLAY = 900_000;
    const BY_HAROLD = new Position(2906, 3541, 1);
    const BY_DENULTH = new Position(2896, 3529, 0);
    const BY_TENZING = new Position(2821, 3555, 0);
    const BY_STONES = new Position(2893, 3563, 0);
    const BY_DUNSTAN = new Position(2920, 3573, 0);
    const BY_SIGN = new Position(2840, 3594, 0);
    const STAKE = 40;
    const PACK_TAB = 3;
    const THROWS_FIRST = 'Harold rolls...';

    let scene: Scene;
    let time: Lockstep;
    let hero: Fighter;

    const at = () => [stageOf(hero.player), wayUpOf(hero.player)];
    const held = (key: string) => hero.player.inventory.amount(gameId(key));
    const set = (progress: QuestKey, metadata: Record<string, unknown> = {}, who: Player = hero.player) => {
        const quest = who.getQuest(QUEST_ID);
        Object.keys(quest.metadata).forEach(key => delete quest.metadata[key]);
        Object.assign(quest.metadata, metadata);
        Object.assign(quest, { progress, complete: progress === 'complete' });
        who.sendQuestVarps(QUEST_ID);
    };
    const carries = (...things: [key: string, amount?: number][]) => {
        hero.player.inventory.clear();
        things.forEach(([key, amount = 1]) => hero.player.giveItem({ itemId: gameId(key), amount }));
    };
    const put = async (where: Position) => {
        hero.player.interfaceState.closeAllSlots();
        hero.player.teleport(where.copy());
        await time.advance(3);
    };
    const leavesAndComesBack = async () => {
        await hero.isTakenOut();
        await hero.comesBack();
    };
    const until = async (done: () => boolean | Promise<boolean>, most = 40) => {
        for (let wait = 0; wait < most && !(await done()); wait++) {
            await time.advance(1);
        }
        expect(await done()).toBe(true);
    };
    const isNpc =
        (called: string) =>
        ({ type, name }: EntityView): boolean =>
            type === 'npc' && name === called;
    const isObject =
        (id: number) =>
        (entity: EntityView): boolean =>
            entity.type === 'object' && entity.id === id;
    const speaksTo = async (who: string, choices: string[] = []): Promise<string> => {
        await hero.clicks('Talk-to', isNpc(who));
        return (await new Conversation(hero.channel, time).through(choices)).join(' ');
    };
    const line = async (): Promise<string | undefined> =>
        ((await hero.channel.interfaces()).widgets.screen ?? []).find(({ ref }) => ref === `widget:${(TABLE << 16) | 33}`)?.text ??
        undefined;
    const press = (button: number) => hero.channel.click(`widget:${(TABLE << 16) | button}`);
    /** Asked to play, and the stake typed; until his last box is clicked away. */
    const offers = async (stake: number): Promise<void> => {
        await hero.clicks('Talk-to', isNpc('Harold'));
        await new Conversation(hero.channel, time).through(['Would you like to gamble?']);
        await time.advance(1);
        await hero.channel.say(String(stake));
        await time.advance(2);
    };
    const sitsDown = async (): Promise<void> => {
        await offers(STAKE);
        await new Conversation(hero.channel, time).through([]);
        await until(async () => (await line()) === THROWS_FIRST);
    };
    const atHisTable = async (metadata: Record<string, unknown> = {}): Promise<void> => {
        set(Stage.boughtHimAle, metadata);
        carries([COINS, 200]);
        await put(BY_HAROLD);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 315, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const where = { x: BY_DENULTH.x, y: BY_DENULTH.y, level: 0 };
        scene.placePlayer({ at: where });
        scene.placeSecondPlayer({ at: where, skills: { hitpoints: 90, defence: 90 } });
        const begun = await scene.begin();
        ({ time } = begun);
        hero = new Fighter(scene, time, begun.second!);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is kept at every stage of both threads',
        async () => {
            const ways = Object.values(WayUp);
            for (const [index, stage] of Object.values(Stage).entries()) {
                const wayUp = stage === Stage.notStarted ? WayUp.unknown : ways[index % ways.length];
                set(stage, { wayUp });
                await leavesAndComesBack();
                expect(at()).toEqual([stage, wayUp]);
                expect([(await hero.channel.varp(314)).value >>> 0, (await hero.channel.varp(315)).value >>> 0]).toEqual([stage, wayUp]);
            }
        },
        PLAY,
    );

    it(
        'has the stake lost by whoever gets up once Harold has begun, in every way there is to get up',
        async () => {
            await atHisTable();
            await sitsDown();
            await until(async () => (await line()) === 'Your roll...');
            // A step away shuts the window: to a tile they do not stand on, for the talk has taken them where it would
            const { x, y } = hero.player.position;
            await hero.channel.walkTo(x === BY_HAROLD.x ? x - 1 : BY_HAROLD.x, y);
            await until(() => held(COINS) === 200 - STAKE);
            expect(haroldsMoney(hero.player)).toBe(HAROLDS_PURSE + STAKE);

            await atHisTable();
            await sitsDown();
            await leavesAndComesBack();
            expect([held(COINS), haroldsMoney(hero.player)]).toEqual([200 - STAKE, HAROLDS_PURSE + STAKE]);
        },
        PLAY,
    );

    it(
        'pays by the dice, sober, and no coin comes or goes between the two of them',
        async () => {
            // Enough on either side for a long run of luck
            await atHisTable({ haroldsMoney: 5000 });
            carries([COINS, 5000]);
            const outcomes = new Set<string>();
            for (let game = 0; game < 60 && outcomes.size < 2; game++) {
                const before = held(COINS);
                await sitsDown();
                await until(async () => (await line()) === 'Your roll...');
                await press(ROLL);
                await until(async () => /^You (win|lose)!$/.test((await line()) ?? ''));
                const verdict = (await line())!;
                await press(CONTINUE);
                await until(async () => (await new Conversation(hero.channel, time).text()).length > 0);
                await new Conversation(hero.channel, time).through([]);
                expect(held(COINS) - before).toBe(verdict === 'You win!' ? STAKE : -STAKE);
                expect(held(COINS) + haroldsMoney(hero.player)).toBe(10_000);
                outcomes.add(verdict);
            }
            expect([...outcomes].sort()).toEqual(['You lose!', 'You win!']);
        },
        PLAY,
    );

    it(
        'takes no stake of nothing, of more than a thousand, or of more than is there',
        async () => {
            await atHisTable();
            const lines = told(hero.player);
            await offers(0);
            await until(() => lines.includes('You have to offer some money.'));
            await offers(201);
            await until(() => lines.includes('You do not have that much money!'));
            await offers(1001);
            await new Conversation(hero.channel, time).until("Do you think I'm made of money? Max bet is 1000 gold.");
            expect(held(COINS)).toBe(200);
        },
        PLAY,
    );

    it(
        'has the IOU at the feet of whoever has no room, and another written for one who has lost it',
        async () => {
            set(Stage.hasIou, { wayUp: WayUp.unknown, haroldsMoney: 0 });
            fillPack(hero.player);
            await put(BY_HAROLD);
            expect(await speaksTo('Harold')).toContain('Harold has given you an IOU scribbled on some paper.');
            expect(atFeet(hero.player, IOU)).toBe(1);

            set(Stage.hasCombination, { haroldsMoney: 0 });
            carries();
            await put(BY_HAROLD);
            expect(await speaksTo('Harold')).toContain('Harold has given you the IOU, which you know is the combination.');
            expect([held(IOU), held(COMBINATION)]).toEqual([0, 1]);
        },
        PLAY,
    );

    it(
        'opens nothing for balls in the wrong places, nor for whoever has not read the combination',
        async () => {
            const balls = Object.keys(ORDER);
            const stones = Object.values(ORDER);
            const lays = async (key: string, [x, y]: [number, number]): Promise<void> => {
                await hero.channel.openTab(PACK_TAB);
                await time.advance(1);
                await hero.channel.click(`item:${hero.player.inventory.findIndex(gameId(key))}`, 'Use');
                const { ref } = (await hero.channel.look(6)).entities.find(
                    ({ type, at, name }) => type === 'object' && name === 'Stone Mechanism' && at.x === x && at.y === y,
                )!;
                await hero.channel.click(ref, 'Use');
                await until(() => held(key) === 0, 12);
            };
            set(Stage.hasCombination);
            carries(...balls.map(key => [key] as [string]));
            await put(BY_STONES);
            for (const [index, ball] of balls.entries()) {
                await lays(ball, stones[(index + 1) % stones.length]);
            }
            expect(at()[0]).toBe(Stage.hasCombination);

            set(Stage.hasIou);
            carries(...balls.map(key => [key] as [string]));
            for (const [index, ball] of balls.entries()) {
                await lays(ball, stones[index]);
            }
            expect(at()[0]).toBe(Stage.hasIou);

            // They lie there for whoever laid them, also once they have been away: the last one opens it
            set(Stage.hasCombination);
            const [last] = balls;
            carries([last]);
            await leavesAndComesBack();
            await lays(last, stones[0]);
            expect(at()[0]).toBe(Stage.unlockedDoor);
        },
        PLAY,
    );

    it(
        'keeps the equipment room shut to whoever has not unlocked it, and nobody in it',
        async () => {
            const DOOR = 3743;
            const lines = told(hero.player);
            set(Stage.notStarted);
            await put(new Position(2894, 3565, 0));
            await hero.clicks('Open', isObject(DOOR));
            await until(() => lines.includes('The door is locked.'));
            expect(hero.player.position.y).toBeLessThan(3567);
            await put(new Position(2894, 3569, 0));
            await hero.clicks('Open', isObject(DOOR));
            await until(() => hero.player.position.y < 3567);
        },
        PLAY,
    );

    it(
        'has Dunstan answer whoever asks him to mend their things',
        async () => {
            set(Stage.started);
            await put(BY_DUNSTAN);
            expect(await speaksTo('Dunstan', ['Can you repair my items for me?'])).toContain("Of course I'll repair it");
        },
        PLAY,
    );

    it(
        'gives again what was lost: the certificate, the boots, the map',
        async () => {
            carries();
            set(Stage.started, { wayUp: WayUp.hasCertificate });
            await put(BY_DENULTH);
            expect(await speaksTo('Denulth')).toContain('No problem, I have a duplicate.');
            expect(held(CERTIFICATE)).toBe(1);
            expect(await speaksTo('Denulth')).toContain('I just need to give the certificate to Dunstan.');
            expect(held(CERTIFICATE)).toBe(1);

            carries();
            set(Stage.started, { wayUp: WayUp.gaveCertificate });
            await put(BY_TENZING);
            expect(await speaksTo('Tenzing')).toContain('These are expensive, do not lose another pair!');
            expect(held(CLIMBING_BOOTS)).toBe(1);
            expect(await speaksTo('Tenzing')).toContain("I don't have the: Spiked boots. Ten loaves of bread. Ten cooked trout.");

            carries();
            set(Stage.started, { wayUp: WayUp.hasMap });
            expect(await speaksTo('Tenzing')).toContain("I'll quickly draw you another one.");
            expect(held(SECRET_WAY_MAP)).toBe(1);
        },
        PLAY,
    );

    it(
        'takes the map and the combination of whoever brings one at a time, and thanks them once',
        async () => {
            set(Stage.unlockedDoor, { wayUp: WayUp.walked });
            carries([SECRET_WAY_MAP]);
            await put(BY_DENULTH);
            expect(await speaksTo('Denulth')).toContain("I have opened the door but I don't have the combination on me.");
            await leavesAndComesBack();
            expect([held(SECRET_WAY_MAP), isDone(hero.player)]).toEqual([0, false]);
            carries([COMBINATION]);
            // Gone in the middle of his thanks: they have it all the same
            await hero.clicks('Talk-to', isNpc('Denulth'));
            await hero.talksUntil(() => held(COMBINATION) === 0);
            await hero.channel.walkTo(BY_DENULTH.x, BY_DENULTH.y + 3);
            await until(() => isDone(hero.player));
            await time.advance(4);
            expect(held('rs:steel_claws')).toBe(1);
            await hero.player.interfaceState.closeAllSlots();
            expect(await speaksTo('Denulth', ['See you about Denulth!'])).toContain('Welcome back friend!');
            expect(held('rs:steel_claws')).toBe(1);
        },
        PLAY,
    );

    it(
        'shows whoever reads the danger sign the troll above it, and gives them their own eyes back, also when they are taken away',
        async () => {
            const watches = (): string[] => {
                const seen: string[] = [];
                const { outgoingPackets } = hero.player;
                for (const name of ['snapCameraTo', 'shakeCamera', 'resetCamera', 'sendProjectile'] as const) {
                    const sends = (outgoingPackets[name] as (...args: unknown[]) => unknown).bind(outgoingPackets);
                    (outgoingPackets as unknown as Record<string, unknown>)[name] = (...args: unknown[]) => {
                        seen.push(name);
                        return sends(...args);
                    };
                }
                return seen;
            };
            await put(BY_SIGN);
            const seen = watches();
            await hero.clicks('Read', isObject(3742));
            await until(() => seen.includes('resetCamera'));
            expect(seen[0]).toBe('snapCameraTo');
            expect(seen).toContain('sendProjectile');
            expect(seen.indexOf('shakeCamera')).toBeGreaterThan(seen.indexOf('sendProjectile'));
            expect(seen.at(-1)).toBe('resetCamera');

            await put(BY_SIGN);
            seen.length = 0;
            await hero.clicks('Read', isObject(3742));
            await until(() => seen.includes('snapCameraTo'));
            hero.player.teleport(BY_DENULTH.copy());
            await until(() => seen.includes('resetCamera'));
            expect(seen).not.toContain('sendProjectile');
            await time.advance(3);
            expect(hero.stands().held).toBe(false);
        },
        PLAY,
    );
});
