import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import {
    GUARD,
    Poison,
    QUEST_ID,
    SUSPECTS,
    Stage,
    type Suspect,
    THREAD,
    hasFoundThread,
    isDone,
    murdererOf,
    poisonOf,
    stageOf,
} from '@plugins/quests/murder-mystery/case';
import { DAGGER, SILVER } from '@plugins/quests/murder-mystery/evidence';
import type { EntityView } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { Fighter } from './util/cut-short';
import { atFeet, fillPack } from './util/full-pack';
import { told } from './util/told';

/**
 * Murder Mystery cut short: gone at every stage and in the last boxes, a pack without room, evidence lost, the salesman asked twice, a guess too soon, two
 * who work on a case each of their own; and each of the six as the murderer. plans/server/review/quest-murder-mystery.md.
 */
describe('Murder Mystery, cut short', () => {
    const PLAY = 900_000;
    const CONTINUE = 'Click here to continue';
    const ALL = Object.keys(SUSPECTS) as Suspect[];
    const BY_ANNAS_BARREL = new Position(2734, 3575, 0);
    const IN_THE_STUDY = new Position(2746, 3577, 0);
    /** Where one stands before each of the things poison was bought for. */
    const PLACES: Record<Suspect, [objectId: number, at: Position]> = {
        anna: [2650, new Position(2732, 3573, 0)],
        bob: [2651, new Position(2730, 3560, 0)],
        carol: [2652, new Position(2736, 3572, 0)],
        david: [2653, new Position(2740, 3575, 1)],
        elizabeth: [2654, new Position(2747, 3562, 0)],
        frank: [2655, new Position(2746, 3572, 0)],
    };
    const SOLVED = { poison: Poison.disproved, foundThread: true, matchedPrints: true };

    let scene: Scene;
    let time: Lockstep;
    let hero: Fighter;
    let other: Player;

    const held = (key: string, who: Player = hero.player) => who.inventory.amount(gameId(key));
    /** At a stage of the quest, with this found out and no more. */
    const set = (progress: QuestKey, found: object = {}, who: Player = hero.player) => {
        const quest = who.getQuest(QUEST_ID);
        Object.keys(quest.metadata).forEach(key => delete quest.metadata[key]);
        Object.assign(quest.metadata, found);
        Object.assign(quest, { progress, complete: progress === 'complete' });
        who.sendQuestVarps(QUEST_ID);
    };
    const carries = (...keys: string[]) => {
        hero.player.inventory.clear();
        keys.forEach(key => hero.player.giveItem({ itemId: gameId(key), amount: 1 }));
    };
    const until = async (done: () => boolean, most = 40) => {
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
        (id: number) =>
        (entity: EntityView): boolean =>
            entity.type === 'object' && entity.id === id;
    const talk = () => new Conversation(hero.channel, time);
    const box = async () => (await talk().text()).join(' ');
    const goesTo = async (key: string) => {
        const [npc] = scene.world.findNpcsByKey(key);
        await put(npc.position);
        // Themselves: another guard, or the other Gossip, may be in sight behind a wall
        await hero.clicks('Talk-to', ({ ref }) => ref === `npc:${npc.worldIndex}`);
        return npc;
    };
    /** Talks with somebody to the end, and what was said. */
    const hears = async (key: string, choices: string[] = []) => {
        await goesTo(key);
        return (await talk().through(choices)).join(' ');
    };
    const readsUntil = async (last: string) => {
        for (let step = 0; step < 60 && !(await box()).includes(last); step++) {
            await talk()
                .click(CONTINUE)
                .catch(() => time.advance(1));
        }
        expect(await box()).toContain(last);
    };
    const looksAt = async (option: string, objectId: number, at: Position) => {
        await put(at);
        await hero.clicks(option, isObject(objectId));
        await time.advance(3);
        const shown = await box();
        hero.player.interfaceState.closeAllSlots();
        await time.advance(1);
        return shown;
    };

    const opensAnnasBarrel = async () => {
        await put(BY_ANNAS_BARREL);
        await hero.clicks('Search', isObject(2656));
        await readsUntil(`You take Anna's Silver Necklace.`);
    };
    const findsNecklace = async () => {
        await opensAnnasBarrel();
        await talk().answer(CONTINUE);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 192, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const at = { x: BY_ANNAS_BARREL.x, y: BY_ANNAS_BARREL.y, level: 0 };
        scene.placePlayer({ at });
        scene.placeSecondPlayer({ at, skills: { hitpoints: 60, defence: 60 } });
        const begun = await scene.begin();
        ({ time } = begun);
        hero = new Fighter(scene, time, begun.second!);
        other = scene.world.playerList.find(player => player && player.username !== scene.secondUsername)!;
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'keeps the case through a logout: the stage, the murderer, and all that has been found out',
        async () => {
            const found = { murderer: 'elizabeth', ...SOLVED };
            set(Stage.started, found);
            await leavesAndComesBack();
            expect([stageOf(hero.player), hero.player.getQuest(QUEST_ID).metadata]).toEqual([Stage.started, found]);
            expect(murdererOf(hero.player)).toBe('elizabeth');
        },
        PLAY,
    );

    it(
        'is begun with a murderer though the helper walks off from the thanks',
        async () => {
            set(Stage.notStarted);
            await goesTo(GUARD);
            await hero.talksUntil(() => stageOf(hero.player) === Stage.started, [`Sure, I'll help.`]);
            await leavesAndComesBack();
            expect([stageOf(hero.player), ALL.includes(hero.player.getQuest(QUEST_ID).metadata.murderer)]).toEqual([Stage.started, true]);
        },
        PLAY,
    );

    it(
        'sends away whoever accuses somebody before they have looked, the murderer too',
        async () => {
            set(Stage.started, { murderer: 'anna' });
            const guess = await hears(GUARD, [
                'I know who did it!',
                'It was one of his family!',
                'It was one of the women...',
                'I KNOW it was Anna.',
            ]);
            expect(guess).toContain('Come see me when you have some proof of your accusations.');
            expect(stageOf(hero.player)).toBe(Stage.started);
        },
        PLAY,
    );

    it(
        'wants more of whoever comes with one proof or with two',
        async () => {
            set(Stage.started, { murderer: 'frank', foundThread: true });
            expect(await hears(GUARD, ['I know who did it!'])).toContain(`You still haven't proved who did do it though.`);
            set(Stage.started, { murderer: 'frank', foundThread: true, poison: Poison.disproved });
            const lied = await hears(GUARD, ['I know who did it!', 'I have proof one of the family lied about the poison.']);
            expect(lied).toContain('You tell the guard about the tarnished Sinclair Crest.');
            set(Stage.started, { murderer: 'frank', matchedPrints: true, poison: Poison.disproved });
            const prints = await hears(GUARD, ['I know who did it!', 'I have the finger prints of the culprit.']);
            expect(prints).toContain(`I have Frank's finger prints here.`);
            expect(stageOf(hero.player)).toBe(Stage.started);
        },
        PLAY,
    );

    it(
        'has what was found still to find for who leaves in the middle of the box, and lays it at the feet of who has no room',
        async () => {
            set(Stage.started, { murderer: 'bob' });
            fillPack(hero.player);
            await findsNecklace();
            await until(() => atFeet(hero.player, SILVER.anna.clean) === 1, 5);
            carries();
            await opensAnnasBarrel();
            await leavesAndComesBack();
            expect(held(SILVER.anna.clean)).toBe(0);
            await findsNecklace();
            await until(() => held(SILVER.anna.clean) === 1, 5);
        },
        PLAY,
    );

    it(
        'has the thread again at the window for who has lost it, and the dagger off the floor as often as it is gone',
        async () => {
            set(Stage.started, { murderer: 'carol' });
            carries();
            await put(IN_THE_STUDY);
            await hero.clicks('Investigate', isObject(2666));
            await readsUntil('Some thread seems to have been caught');
            await talk().answer(CONTINUE);
            await until(() => held(THREAD.red) === 1, 5);
            // The first box is gone from the client before the window is looked at again
            await time.advance(2);
            carries();
            expect(hasFoundThread(hero.player)).toBe(true);
            await hero.clicks('Investigate', isObject(2666));
            await readsUntil('Some thread seems to have been caught');
            await talk().answer(CONTINUE);
            await readsUntil(`Lucky for you there's some thread left.`);
            await talk().answer(CONTINUE);
            await until(() => held(THREAD.red) === 1, 5);
        },
        PLAY,
    );

    it(
        'lets the salesman be asked again without undoing what the place has proved',
        async () => {
            set(Stage.started, { murderer: 'david', poison: Poison.disproved });
            expect(await hears('rs:poison_salesman', ['Who did you sell Poison to at the house?'])).toContain('Frank all bought a bottle!');
            expect(poisonOf(hero.player)).toBe(Poison.disproved);
        },
        PLAY,
    );

    it(
        'has the lie of each of the six, the place that disproves it, and five that smell of poison',
        async () => {
            for (const murderer of ALL) {
                set(Stage.started, { murderer, poison: Poison.sold });
                const innocent = ALL[(ALL.indexOf(murderer) + 1) % ALL.length];
                await hears(`rs:${innocent}`, [`Why'd you buy poison the other day?`]);
                expect([murderer, poisonOf(hero.player)]).toEqual([murderer, Poison.sold]);
                await hears(`rs:${murderer}`, [`Why'd you buy poison the other day?`]);
                expect([murderer, poisonOf(hero.player)]).toEqual([murderer, Poison.liedAbout]);
                expect(await looksAt('Investigate', ...PLACES[innocent])).toContain('poison');
                expect([murderer, poisonOf(hero.player)]).toEqual([murderer, Poison.liedAbout]);
                await put(PLACES[murderer][1]);
                await hero.clicks('Investigate', isObject(PLACES[murderer][0]));
                await hero.talksUntil(() => poisonOf(hero.player) === Poison.disproved);
            }
        },
        PLAY,
    );

    it(
        'works two cases at one barrel, each their own, and has a dagger for both',
        async () => {
            set(Stage.started, { murderer: 'anna' });
            set(Stage.started, { murderer: 'frank' }, other);
            carries();
            other.inventory.clear();
            await put(IN_THE_STUDY);
            other.teleport(IN_THE_STUDY.copy());
            await time.advance(1);
            other.giveItem({ itemId: gameId(DAGGER), amount: 1 });
            const lies = (await hero.channel.look(6)).groundItems.find(({ id }) => id === gameId(DAGGER))!;
            await hero.channel.click(lies.ref, 'Take');
            await until(() => held(DAGGER) === 1);
            expect((await hero.channel.look(6)).groundItems.some(({ id }) => id === gameId(DAGGER))).toBe(true);
            expect([murdererOf(hero.player), murdererOf(other)]).toEqual(['anna', 'frank']);
        },
        PLAY,
    );

    it(
        'is solved once the evidence is handed over, whatever becomes of the last box, and paid once',
        async () => {
            for (const goes of [leavesAndComesBack, () => put(BY_ANNAS_BARREL)]) {
                set(Stage.started, { murderer: 'bob', ...SOLVED });
                fillPack(hero.player);
                const { exp } = hero.player.skills.crafting;
                const tellsAll = async (last: string) => {
                    await goesTo(GUARD);
                    await talk().until('I know who did it!');
                    await talk().answer('I know who did it!');
                    await readsUntil(last);
                };
                await tellsAll('You match');
                await goes();
                // Not handed over yet: nothing is lost, and it can be told again
                expect([isDone(hero.player), hero.player.skills.crafting.exp - exp]).toEqual([false, 0]);
                await tellsAll('Please accept this reward from the family!');
                await goes();
                await until(() => isDone(hero.player), 5);
                expect(hero.player.skills.crafting.exp - exp).toBe(1406);
            }
        },
        PLAY,
    );

    it(
        'has nothing more to be taken once it is over, and closes the case',
        async () => {
            set('complete');
            carries();
            const lines = told(hero.player);
            await put(BY_ANNAS_BARREL);
            await hero.clicks('Search', isObject(2656));
            await until(() => lines.includes(`I need the guards' permission to do that.`));
            expect(held(SILVER.anna.clean)).toBe(0);
            expect(await hears('rs:gossip')).toContain('Was I of any help to you at all?');
        },
        PLAY,
    );
});
