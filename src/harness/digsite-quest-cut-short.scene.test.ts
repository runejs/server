import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { hitpointsOf } from '@plugins/combat/core/combat-state';
import { RUNS } from '@plugins/quests/digsite-quest/cavern';
import { EXAMS } from '@plugins/quests/digsite-quest/exams';
import { DOUG, EXAMINER, EXPERT, GUIDE, WORKMAN } from '@plugins/quests/digsite-quest/people';
import { type DigsiteState, QUEST_ID, Stage, isDone, stageOf, stateOf } from '@plugins/quests/digsite-quest/stages';
import { STUDENTS } from '@plugins/quests/digsite-quest/students';
import { CURATOR } from '@plugins/quests/shield-of-arrav/stages';
import type { EntityView, Interfaces, PlayerChannel } from './player';
import { Scene } from './scene';
import { talkUntil } from './talk';
import type { Lockstep } from './time';
import { Fighter } from './util/cut-short';
import { atFeet, fillPack } from './util/full-pack';
import { standBeside } from './util/stand-beside';

/**
 * Digsite Quest cut short: every thing that can be lost, had again at its place; gone in an exam, at the bricks and on the run from them; below without
 * a way home; and two at one bush, one barrel and one tablet. Section 3 of plans/server/review/quest-digsite-quest.md, row by row.
 */
describe('Digsite Quest, cut short', () => {
    const PLAY = 900_000;
    const WITH_EXAMINER = new Position(3361, 3342, 0);
    const BUSH = { x: 3357, y: 3372 };
    const BY_BUSH = new Position(3358, 3372, 0);
    const BARREL = { x: 3364, y: 3378 };
    const BY_BARREL = new Position(3364, 3379, 0);
    const BESIDE_BRICKS = new Position(3378, 9825, 0);
    const BY_BRICKS = new Position(3379, 9826, 0);
    const BY_TABLET = new Position(3373, 9747, 0);
    const BY_SOUTH_WINCH = new Position(3352, 3416, 0);
    const ROPES = [
        { from: new Position(3369, 9827, 0), up: [3354, 3417] },
        { from: new Position(3369, 9763, 0), up: [3354, 3417] },
        { from: new Position(3353, 9818, 0), up: [3370, 3427] },
        { from: new Position(3353, 9754, 0), up: [3370, 3427] },
    ];
    const INVENTORY = 3;

    let scene: Scene;
    let time: Lockstep;
    let hero: Fighter;
    let friend: PlayerChannel;

    const them = (): Player => scene.world.findPlayer(scene.username)!;
    const held = (key: string, who = hero.player) => who.inventory.amount(gameId(key));
    const set = (progress: QuestKey, state: Partial<DigsiteState> = {}, who = hero.player) => {
        const quest = who.getQuest(QUEST_ID);
        Object.assign(quest, { progress, complete: progress === 'complete', metadata: { ...state } });
        who.sendQuestVarps(QUEST_ID);
    };
    const carries = (keys: string[], who = hero.player) => {
        who.inventory.clear();
        keys.forEach(key => who.giveItem({ itemId: gameId(key), amount: 1 }));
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
    const thing = (name: string) => (entity: { type: string; name: string | null }) => entity.type === 'object' && entity.name === name;
    /** Goes up to one of them, wherever they have strolled to, and says how to tell that one from the others in the picture. */
    const meets = async (key: string) => {
        hero.player.interfaceState.closeAllSlots();
        const [npc] = scene.world.findNpcsByKey(key);
        await standBeside(scene, time, npc, hero.player);
        return ({ type, index }: EntityView): boolean => type === 'npc' && index === npc.worldIndex;
    };
    const talksTo = async (key: string) => hero.clicks('Talk-to', await meets(key));
    /** The one on that tile: others of its name stand about it. */
    const at =
        ({ x, y }: { x: number; y: number }) =>
        (entity: EntityView) =>
            entity.type === 'object' && entity.at.x === x && entity.at.y === y && !!entity.name;
    const uses = async (key: string, on: Parameters<Fighter['clicks']>[1], who = hero) => {
        await who.channel.openTab(INVENTORY);
        await time.advance(1);
        const item = (await who.channel.look(0)).inventory.find(({ id }) => id === gameId(key))!;
        await who.channel.click(item.ref, 'Use');
        await who.clicks('Use', on);
    };
    const drops = async (key: string) => {
        await hero.channel.openTab(INVENTORY);
        await time.advance(1);
        const item = (await hero.channel.look(0)).inventory.find(({ id }) => id === gameId(key))!;
        await hero.channel.click(item.ref, 'Drop');
    };
    /** Clicks a talk to its end. */
    const hearsOut = async (choices: string[] = [], who = hero) => {
        let spoke = false;
        await who.talksUntil(() => {
            const isOpen = who.player.interfaceState.widgetOpen('chatbox');
            spoke ||= isOpen;
            return spoke && !isOpen;
        }, choices);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 119, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const at = { x: WITH_EXAMINER.x, y: WITH_EXAMINER.y, level: 0 };
        const skills = { hitpoints: 99, defence: 99, agility: 10, herblore: 10 };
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
        'has each letter again from whoever wrote it',
        async () => {
            const lost = 'I have lost the letter you gave me.';
            set(Stage.needsStamp);
            carries([]);
            await talksTo(EXAMINER);
            await hero.talksUntil(() => held('rs:unstamped_letter') === 1, [lost]);

            set(Stage.needsStamp, { letterWasStamped: true });
            carries([]);
            await talksTo(CURATOR);
            await hero.talksUntil(() => held('rs:sealed_letter') === 1);

            set(Stage.needsFind, { talismanWasSeen: true });
            carries([]);
            await talksTo(EXPERT);
            await hero.talksUntil(() => held('rs:invitation_letter') === 1, ['I lost the letter you gave me.']);
        },
        PLAY,
    );

    it(
        'has passed nothing and lost nothing, gone in the middle of an exam, and the prize at the feet with a full pack',
        async () => {
            set(Stage.firstExam, { asked: ['green', 'orange', 'purple'], told: ['green', 'orange', 'purple'] });
            const right = EXAMS[Stage.firstExam].questions.map(question => question.right);
            fillPack(hero.player);
            await talksTo(EXAMINER);
            const lastQuestion = ({ widgets }: Interfaces): boolean => JSON.stringify(widgets).includes('question 3');
            await talkUntil(hero.channel, time, lastQuestion, ['Yes, I certainly am.', ...right.slice(0, 2)]);
            await leavesAndComesBack();
            expect([stageOf(hero.player), stateOf(hero.player).told.length]).toEqual([Stage.firstExam, 3]);

            await talksTo(EXAMINER);
            await hero.talksUntil(() => stageOf(hero.player) === Stage.secondExam, ['Yes, I certainly am.', ...right]);
            expect(['rs:trowel', 'rs:level_1_certificate'].map(key => atFeet(hero.player, key))).toEqual([1, 1]);
            await leavesAndComesBack();
            expect(stageOf(hero.player)).toBe(Stage.secondExam);

            carries([]);
            await talksTo(EXAMINER);
            await hero.talksUntil(() => held('rs:trowel') === 1, ['I have lost my trowel.']);
        },
        PLAY,
    );

    it(
        'finds the teddy again when it is lost, and two find each their own in the one bush',
        async () => {
            const other = new Fighter(scene, time, friend);
            for (const who of [hero.player, them()]) {
                set(Stage.firstExam, { asked: ['purple'] }, who);
                carries([], who);
                await put(BY_BUSH, who);
            }
            await hero.clicks('Search', at(BUSH));
            await hero.talksUntil(() => held('rs:teddy') === 1);
            await other.clicks('Search', at(BUSH));
            await other.talksUntil(() => held('rs:teddy', them()) === 1);
            await leavesAndComesBack();
            carries([]);
            await put(BY_BUSH);
            await hero.clicks('Search', at(BUSH));
            await hero.talksUntil(() => held('rs:teddy') === 1);
        },
        PLAY,
    );

    it(
        'opens the barrel for themselves alone, and has the liquid as often as they like',
        async () => {
            for (const who of [hero.player, them()]) {
                set(Stage.mayGoDown, {}, who);
                await put(BY_BARREL, who);
            }
            carries(['rs:trowel', 'rs:vial', 'rs:vial']);
            for (const had of [1, 2]) {
                await uses('rs:trowel', at(BARREL));
                await until(() => stateOf(hero.player).barrelIsOpen);
                await hearsOut();
                await uses('rs:vial', at(BARREL));
                await until(() => held('rs:unidentified_liquid') === had);
                await hearsOut();
            }
            expect([stateOf(hero.player).barrelIsOpen, stateOf(them()).barrelIsOpen]).toEqual([false, false]);
        },
        PLAY,
    );

    it(
        'blows up with what is dropped, and has nothing of it left (19)',
        async () => {
            const HURTS: [string, number][] = [
                ['rs:unidentified_liquid', 25],
                ['rs:nitroglycerin', 35],
                ['rs:mixed_chemicals', 45],
                ['rs:mixed_chemicals:706', 55],
                ['rs:chemical_compound', 65],
            ];
            for (const [key, hurts] of HURTS) {
                hero.heal();
                carries([key]);
                await put(BY_BARREL);
                await drops(key);
                // From one tick to the next: a point may grow back while it hisses
                let hurt = 0;
                for (let wait = 0; wait < 12 && !hurt; wait++) {
                    const before = hitpointsOf(hero.player);
                    await time.advance(1);
                    hurt = Math.max(0, before - hitpointsOf(hero.player));
                }
                expect([key, hurt, held(key), atFeet(hero.player, key)]).toEqual([key, hurts, 0, 0]);
            }
            hero.heal();
        },
        PLAY,
    );

    it(
        'has another key from Doug, and climbs either rope of either cavern without a letter, a level or the quest',
        async () => {
            set(Stage.mayGoDown);
            for (let had = 0; had < 2; had++) {
                carries([]);
                await talksTo(DOUG);
                await hero.talksUntil(() => held('rs:chest_key:709') === 1, ['How could I move a large pile of rocks?']);
            }
            for (const stage of [Stage.notStarted, Stage.mayGoDown]) {
                for (const { from, up } of ROPES) {
                    set(stage);
                    hero.player.skills.setLevel('agility', 1);
                    await put(from);
                    await hero.clicks('Climb-up', thing('Rope'));
                    await until(() => hero.player.position.x === up[0] && hero.player.position.y === up[1], 12);
                }
            }
            hero.player.skills.setLevel('agility', 10);
        },
        PLAY,
    );

    it(
        'keeps the compound on the bricks for any tinderbox and any day, and the run for whoever was gone in the middle of it',
        async () => {
            set(Stage.mayGoDown, { ropes: ['south'] });
            carries(['rs:chemical_compound']);
            await put(BY_BRICKS);
            await uses('rs:chemical_compound', thing('Brick'));
            await until(() => stageOf(hero.player) === Stage.compoundPoured);
            await leavesAndComesBack();
            expect([stageOf(hero.player), held('rs:chemical_compound')]).toEqual([Stage.compoundPoured, 0]);

            carries(['rs:tinderbox']);
            await put(BY_BRICKS);
            await uses('rs:tinderbox', thing('Brick'));
            await hero.talksUntil(() => hero.player.position.x < 3377);
            await leavesAndComesBack();
            expect(stageOf(hero.player)).toBe(Stage.compoundPoured);

            // From the tile a click on them leads to, and by no stretch longer than the client draws as a run
            await put(BESIDE_BRICKS);
            await uses('rs:tinderbox', thing('Brick'));
            const stretches: number[] = [];
            let { x, y } = hero.player.position;
            const watch = scene.world.tickComplete.subscribe(() => {
                const now = hero.player.position;
                if (stageOf(hero.player) === Stage.compoundPoured) {
                    stretches.push(Math.max(Math.abs(now.x - x), Math.abs(now.y - y)));
                }
                ({ x, y } = now);
            });
            await hero.talksUntil(() => stageOf(hero.player) === Stage.wayIsOpen);
            watch.unsubscribe();
            expect([Math.max(...stretches), stretches.filter(Boolean).length]).toEqual([2, RUNS.length + 1]);
            expect([hero.player.position.x, hero.player.position.y]).toEqual([3368, 9767]);
            await leavesAndComesBack();
            expect([hero.player.position.x, hero.player.position.y]).toEqual([3368, 9767]);
        },
        PLAY,
    );

    it(
        'keeps what was done before it was asked for: the barrel, the tea, the teddy and the cup',
        async () => {
            set(Stage.notStarted);
            carries(['rs:trowel']);
            await put(BY_BARREL);
            await uses('rs:trowel', at(BARREL));
            await until(() => stateOf(hero.player).barrelIsOpen);
            await hearsOut();
            carries(['rs:cup_of_tea']);
            await talksTo(GUIDE);
            await hero.talksUntil(() => stateOf(hero.player).hadTea);
            await talksTo(EXAMINER);
            await hero.talksUntil(() => stageOf(hero.player) === Stage.needsStamp, ['Can I take an exam?']);
            expect(stateOf(hero.player)).toMatchObject({ barrelIsOpen: true, hadTea: true });

            // Found before its student has said a word of it: asked for all the same, and then given
            set(Stage.firstExam);
            carries(['rs:special_cup']);
            await talksTo(STUDENTS.orange);
            await hero.talksUntil(() => stateOf(hero.player).asked.includes('orange'));
            expect([held('rs:special_cup'), stateOf(hero.player).told]).toEqual([1, []]);
            await talksTo(STUDENTS.orange);
            await hero.talksUntil(() => stateOf(hero.player).told.includes('orange'));
            expect(held('rs:special_cup')).toBe(0);
        },
        PLAY,
    );

    it(
        'has the expert see the talisman before the exams are passed, and the workman wait with his leave until they are',
        async () => {
            set(Stage.thirdExam);
            carries(['rs:ancient_talisman']);
            await uses('rs:ancient_talisman', await meets(EXPERT));
            await hero.talksUntil(() => held('rs:invitation_letter') === 1);
            await uses('rs:invitation_letter', await meets(WORKMAN));
            await hearsOut();
            expect([stageOf(hero.player), held('rs:invitation_letter')]).toEqual([Stage.thirdExam, 1]);
            set(Stage.needsFind, stateOf(hero.player));
            await uses('rs:invitation_letter', await meets(WORKMAN));
            await hero.talksUntil(() => stageOf(hero.player) === Stage.mayGoDown);
            expect(held('rs:invitation_letter')).toBe(0);
        },
        PLAY,
    );

    it(
        'finds the tablet there again when it is lost before the expert has it, and is done with it',
        async () => {
            set(Stage.wayIsOpen, { ropes: ['south'] });
            set(Stage.wayIsOpen, {}, them());
            for (let had = 0; had < 2; had++) {
                carries([]);
                await put(BY_SOUTH_WINCH);
                await hero.clicks('Operate', thing('Winch'));
                await until(() => hero.player.position.y === 9763, 12);
                await put(BY_TABLET);
                await hero.clicks('Take', thing('Stone Tablet'));
                await until(() => held('rs:stone_tablet') === 1, 12);
                // Lost without the client being told what that means for the altar: the way down again is to show it
                expect((await hero.channel.look(4)).entities.some(thing('Stone Tablet'))).toBe(false);
                await drops('rs:stone_tablet');
                await time.advance(3);
                expect((await hero.channel.look(4)).entities.some(thing('Stone Tablet'))).toBe(true);
                hero.player.giveItem(gameId('rs:stone_tablet'));
                hero.player.sendQuestVarps(QUEST_ID);
                await time.advance(1);
            }
            // One taken is not everybody's
            await put(BY_TABLET, them());
            await new Fighter(scene, time, friend).clicks('Take', thing('Stone Tablet'));
            await until(() => held('rs:stone_tablet', them()) === 1, 12);

            await uses('rs:stone_tablet', await meets(EXPERT));
            await hero.talksUntil(() => isDone(hero.player));
            await leavesAndComesBack();
            expect([isDone(hero.player), held('rs:gold_bar'), held('rs:stone_tablet')]).toEqual([true, 2, 0]);
        },
        PLAY,
    );
});
