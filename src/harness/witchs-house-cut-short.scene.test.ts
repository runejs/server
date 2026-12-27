import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { experiment } from '@plugins/quests/witchs-house/experiment';
import { BALL, DOOR_KEY, MAGNET, NORA, QUEST_ID, SHED_KEY, Stage, isDone, stageOf } from '@plugins/quests/witchs-house/stages';
import type { EntityView } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { Fighter } from './util/cut-short';
import { atFeet, fillPack } from './util/full-pack';
import { told } from './util/told';

/**
 * Witch's House cut short: gone at every stage, under Nora's curse, in the middle of the shed's fight and between the boy's thanks and the
 * scroll; what she takes and what she leaves; a pack without room; and two at the shed's door.
 * plans/server/review/witchs-house-should-be-so.md, 13, 14, 17, 19, 20 and 23.
 */
describe("Witch's House, cut short", () => {
    const PLAY = 900_000;
    const CONTINUE = 'Click here to continue';
    const INVENTORY_TAB = 3;
    /** Behind plants, where she sees whoever stands there as she passes. */
    const IN_HER_SIGHT = new Position(2912, 3460, 0);
    const BEFORE_THE_SHED = new Position(2933, 3463, 0);
    const IN_THE_SHED = new Position(2935, 3461, 0);
    const BY_THE_BOY = new Position(2928, 3455, 0);
    const OUTSIDE = { x: 2929, y: 3456 };

    let scene: Scene;
    let time: Lockstep;
    let hero: Fighter;

    const them = (): Player => scene.world.findPlayer(scene.username)!;
    const nora = () => scene.world.findNpcsByKey(NORA)[0];
    const stage = () => stageOf(hero.player);
    const held = (key: string) => hero.player.inventory.amount(gameId(key));
    const where = () => ({ x: hero.player.position.x, y: hero.player.position.y });
    const set = (progress: QuestKey) => {
        Object.assign(hero.player.getQuest(QUEST_ID), { progress, complete: progress === 'complete' });
        hero.player.sendQuestVarps(QUEST_ID);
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
    const objectAt =
        (x: number, y: number) =>
        ({ type, at, name }: EntityView): boolean =>
            type === 'object' && !!name && at.x === x && at.y === y;
    const usesKeyOnShed = async () => {
        await hero.channel.openTab(INVENTORY_TAB);
        await time.advance(1);
        await hero.channel.click(`item:${hero.player.inventory.findIndex(gameId(SHED_KEY))}`, 'Use');
        await time.advance(1);
        const ref = await hero.inReach('Use', objectAt(2934, 3463));
        const row = (await hero.channel.menuFor(ref)).menu.find(({ option }) => option.startsWith('Use'))!;
        await hero.channel.click(ref, row.option);
        await time.advance(4);
    };
    const takesBall = async () => {
        const lies = (await hero.channel.look(10)).groundItems.find(({ id }) => id === gameId(BALL))!;
        await hero.channel.click(lies.ref, 'Take');
        await time.advance(4);
    };
    const box = async () => (await new Conversation(hero.channel, time).text()).join(' ');

    beforeAll(async () => {
        scene = await Scene.create({ seed: 227, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const skills = { hitpoints: 99, attack: 90, strength: 90, defence: 90 };
        const settings = { autoRetaliateEnabled: false };
        const at = { x: BY_THE_BOY.x, y: BY_THE_BOY.y, level: 0 };
        scene.placePlayer({ at: { ...at, x: 2926 }, skills, settings });
        scene.placeSecondPlayer({ at, skills, settings });
        const begun = await scene.begin();
        ({ time } = begun);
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
        'lies at the feet when there is no room for the key or the magnet, and the magnet counts all the same',
        async () => {
            set(Stage.started);
            fillPack(hero.player);
            await put(new Position(2899, 3474, 0));
            await hero.clicks('Look-under', objectAt(2900, 3474));
            await time.advance(3);
            expect(atFeet(hero.player, DOOR_KEY)).toBe(1);
            await put(new Position(2899, 9873, 0));
            await hero.clicks('Open', objectAt(2898, 9873));
            await time.advance(3);
            await hero.clicks('Search', objectAt(2898, 9873));
            await time.advance(3);
            expect([atFeet(hero.player, MAGNET), stage()]).toEqual([1, Stage.foundMagnet]);
        },
        PLAY,
    );

    it(
        'loses key and ball to Nora, and not what was learnt from the diary',
        async () => {
            set(Stage.readDiary);
            carries(SHED_KEY, BALL, DOOR_KEY);
            await put(IN_HER_SIGHT);
            await until(() => where().x === OUTSIDE.x && where().y === OUTSIDE.y);
            expect([held(SHED_KEY), held(BALL), held(DOOR_KEY), stage()]).toEqual([0, 0, 1, Stage.readDiary]);
            expect(hero.stands().held).toBe(false);

            set(Stage.unlockedBackDoor);
            await put(IN_HER_SIGHT);
            await until(() => where().x === OUTSIDE.x && where().y === OUTSIDE.y);
            expect(stage()).toBe(Stage.started);
        },
        PLAY,
    );

    it(
        'leaves nobody held who goes under her curse, and she walks on and sees the next',
        async () => {
            set(Stage.unlockedBackDoor);
            carries(SHED_KEY);
            await put(IN_HER_SIGHT);
            await until(() => hero.stands().held);
            await leavesAndComesBack();
            // Not put out by her, and not held for good: back where they stood, they are seen like anybody else
            expect([where(), stage(), held(SHED_KEY)]).toEqual([{ x: IN_HER_SIGHT.x, y: IN_HER_SIGHT.y }, Stage.unlockedBackDoor, 1]);
            await until(() => where().x === OUTSIDE.x && where().y === OUTSIDE.y);
            await time.advance(2);
            expect([hero.stands().held, stage(), held(SHED_KEY)]).toEqual([false, Stage.started, 0]);
            const from = nora().position.x;
            await until(() => Math.abs(nora().position.x - from) > 4, 40);
        },
        PLAY,
    );

    it(
        'lets nobody into the shed while another is in it, and begins with the first form again for whoever comes back',
        async () => {
            set(Stage.readDiary);
            carries(SHED_KEY);
            // The other in there
            await put(IN_THE_SHED, them());
            await until(() => nora().position.x < 2922);
            await put(BEFORE_THE_SHED);
            await usesKeyOnShed();
            expect(await box()).toContain('I think I can hear someone inside!');
            expect(where().x).toBe(2933);
            await put(BY_THE_BOY, them());

            await until(() => nora().position.x < 2922);
            await put(BEFORE_THE_SHED);
            await usesKeyOnShed();
            expect(where().x).toBeGreaterThanOrEqual(2934);
            await put(IN_THE_SHED);
            await takesBall();
            expect(experiment()?.key).toBe('rs:witches_experiment');
            const lines = told(hero.player);
            dealDamage(experiment()!, { damage: 60, source: hero.player });
            await until(() => experiment()?.key === 'rs:witches_experiment_second_form', 10);
            expect(lines).toContain('The shapeshifter turns into a spider!');
            const spider = experiment()!.position;
            expect([spider.x, spider.y]).toEqual([2935, 3462]);
            await leavesAndComesBack();
            expect(stage()).toBe(Stage.readDiary);

            await until(() => nora().position.x < 2922);
            await put(BEFORE_THE_SHED);
            await usesKeyOnShed();
            expect(experiment()).toBeUndefined();
            await put(IN_THE_SHED);
            await takesBall();
            expect(experiment()?.key).toBe('rs:witches_experiment');
            for (const next of ['second', 'third', 'fourth']) {
                hero.heal();
                dealDamage(experiment()!, { damage: 60, source: hero.player });
                await until(() => experiment()?.key === `rs:witches_experiment_${next}_form`, 10);
            }
            dealDamage(experiment()!, { damage: 60, source: hero.player });
            await until(() => stage() === Stage.beatExperiment, 20);
            expect(experiment()).toBeUndefined();
            // One at a time
            await takesBall();
            await until(() => held(BALL) === 1, 10);
        },
        PLAY,
    );

    it(
        'keeps the ball until the scroll, and is paid once',
        async () => {
            set(Stage.beatExperiment);
            carries(BALL);
            const { hitpoints } = hero.player.skills;
            const before = hitpoints.exp;
            const talksTo = async (last: string) => {
                await put(BY_THE_BOY);
                await hero.clicks('Talk-to', ({ name, type }) => type === 'npc' && name === 'Boy');
                const talk = new Conversation(hero.channel, time);
                for (let step = 0; step < 20 && !(await box()).includes(last); step++) {
                    await talk.click(CONTINUE).catch(() => time.advance(1));
                }
                expect(await box()).toContain(last);
            };
            await talksTo('Thank you so much!');
            await leavesAndComesBack();
            expect([stage(), held(BALL)]).toEqual([Stage.beatExperiment, 1]);
            await talksTo('Thank you so much!');
            await new Conversation(hero.channel, time).click(CONTINUE);
            await until(() => isDone(hero.player), 10);
            expect([held(BALL), hero.player.skills.hitpoints.exp - before]).toEqual([0, 6325]);
            await leavesAndComesBack();
            expect(isDone(hero.player)).toBe(true);
        },
        PLAY,
    );
});
