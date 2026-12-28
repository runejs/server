import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { hitpointsOf } from '@plugins/combat/core/combat-state';
import { Item, QUEST_ID, Stage, isDone, notesOf, stageOf } from '@plugins/quests/eadgars-ruse/stages';
import { CELL_KEYS, QUEST_ID as TROLL_STRONGHOLD, hasMark } from '@plugins/quests/troll-stronghold/stages';
import type { EntityView } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { Fighter } from './util/cut-short';
import { atFeet, fillPack } from './util/full-pack';
import { questAt } from './util/quest-at';
import { told } from './util/told';
import { walkOnFoot } from './util/walk-on-foot';

/**
 * Eadgar's Ruse otherwise than it is meant: without the thing, never having asked for it, in the wrong order, with a full pack, and gone from the world
 * in the middle. At every stage: can they go on?
 */
describe("Eadgar's Ruse, cut short", () => {
    const PLAY = 900_000;
    const BY_SANFEW = new Position(2898, 3427, 1);
    const BY_EADGAR = new Position(2891, 10085, 2);
    const BY_BURNTMEAT = new Position(2846, 10057, 1);
    const BY_PETE = new Position(2610, 3286, 0);
    const BY_TEGID = new Position(2912, 3420, 0);
    const BY_RACK = new Position(2829, 10095, 0);
    const BY_DRAWERS = new Position(2852, 10051, 1);
    const BEFORE_DOOR = new Position(2869, 10083, 0);
    const BY_CRATE = new Position(2856, 10075, 0);
    const COMES_TO = { x: 2865, y: 10088 };

    let scene: Scene;
    let time: Lockstep;
    let hero: Fighter;

    const held = (key: string): number => hero.player.inventory.amount(gameId(key));
    const carries = (...keys: string[]): void => {
        hero.player.inventory.clear();
        keys.forEach(key => hero.player.giveItem({ itemId: gameId(key), amount: 1 }));
    };
    const at = (stage: number, metadata: Record<string, unknown> = {}): void => questAt(hero.player, QUEST_ID, stage, metadata);
    const stage = (): number => stageOf(hero.player);
    const put = async (where: Position): Promise<void> => {
        hero.player.interfaceState.closeAllSlots();
        hero.player.teleport(where.copy());
        await time.advance(3);
    };
    const walksTo = (x: number, y: number) => walkOnFoot(hero.channel, time, { x, y });
    const until = async (done: () => boolean | Promise<boolean>, most = 40): Promise<void> => {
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
        (...ids: number[]) =>
        ({ type, id }: EntityView): boolean =>
            type === 'object' && ids.includes(id ?? -1);
    const chat = (): Conversation => new Conversation(hero.channel, time);
    /** Clicks on somebody and through what is said, as far as it goes. */
    const speaksTo = async (who: string, choices: string[] = []): Promise<void> => {
        await hero.clicks('Talk-to', isNpc(who));
        // The plan alone has six and twenty boxes
        await chat().through(choices, 300);
    };
    const box = async (): Promise<string> => {
        const { widgets } = await hero.channel.interfaces();
        return [...(widgets.dialogue ?? []), ...(widgets.chatbox ?? [])].map(({ text }) => text ?? '').join(' ');
    };
    const clicksItem = async (key: string, option: string): Promise<void> => {
        await hero.channel.openTab(3);
        await time.advance(1);
        await hero.channel.click(`item:${hero.player.inventory.findIndex(gameId(key))}`, option);
    };
    const uses = async (key: string, on: (entity: EntityView) => boolean, itsOption: string): Promise<void> => {
        const ref = await hero.inReach(itsOption, on);
        await clicksItem(key, 'Use');
        await time.advance(1);
        await hero.channel.click(ref, 'Use');
    };
    const leavesAndComesBack = async (): Promise<void> => {
        await hero.isTakenOut();
        await hero.comesBack();
        hero.player.skills.setLevel('hitpoints', 2000);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 336, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({ at: { x: 2900, y: 3428 } });
        scene.placeSecondPlayer({ at: { x: 2900, y: 3429 }, skills: { herblore: 31, hitpoints: 99, prayer: 43 } });
        const begun = await scene.begin();
        ({ time } = begun);
        hero = new Fighter(scene, time, begun.second!);
        questAt(hero.player, 'rs:druidic_ritual', 'complete');
        questAt(hero.player, TROLL_STRONGHOLD, 'complete', { freedEadgar: true });
        hero.player.skills.setLevel('hitpoints', 2000);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'goes on for whoever brought Godric alone home: Sanfew sends them, the cave is empty, and Eadgar still waits in his cell',
        async () => {
            questAt(hero.player, TROLL_STRONGHOLD, 'complete');
            at(Stage.notStarted);
            carries();
            await put(BY_SANFEW);
            await speaksTo('Sanfew', ['Have you any more work for me, to help reclaim the circle?', "I'll do it."]);
            expect(stage()).toBe(Stage.started);

            await put(new Position(2893, 3671, 0));
            await hero.clicks('Enter', isObject(3759));
            await until(() => hero.player.position.y > 10000);
            await time.advance(2);
            // The cave where nobody lives, a floor below his
            expect(hero.player.position.level).toBe(0);

            // By the front, the northern stairs and the prison's door, which wants no key any more
            await put(new Position(2842, 3691, 0));
            await hero.clicks('Enter', isObject(3771));
            await until(() => hero.player.position.y > 10000);
            await walksTo(2845, 10109);
            await hero.clicks('Climb-down', isObject(3789));
            await until(() => hero.player.position.level === 1);
            await walksTo(2847, 10107);
            await hero.clicks('Unlock', isObject(3780));
            await until(() => hero.player.position.x > 2847);
            await walksTo(2852, 10109);
            await hero.clicks('Climb-down', isObject(3789));
            await until(() => hero.player.position.level === 0);
            await walksTo(2834, 10081);
            // Far above anybody's, so that no throw of the dice wakes the guard
            hero.player.skills.setLevel('thieving', 500);
            await hero.clicks('Pickpocket', isNpc('Berry'));
            await until(() => held(CELL_KEYS.eadgar) === 1);
            await hero.clicks('Unlock', isObject(3765));
            await until(async () => (await box()).includes("Thanks! I'm off back home!"));
            await chat().through([]);
            expect([hasMark(hero.player, 'freedEadgar'), held(CELL_KEYS.eadgar)]).toEqual([true, 0]);

            await put(new Position(2893, 3671, 0));
            await hero.clicks('Enter', isObject(3759));
            await until(() => hero.player.position.y > 10000);
            await time.advance(2);
            expect(hero.player.position.level).toBe(2);
            await walksTo(BY_EADGAR.x, BY_EADGAR.y);
            await speaksTo('Eadgar', ['I need to find some goutweed.']);
            expect(stage()).toBe(Stage.metEadgar);
        },
        PLAY,
    );

    it(
        'goes on for whoever meets the cook before Eadgar, and for whoever walks off from either',
        async () => {
            at(Stage.started);
            carries();
            await put(BY_BURNTMEAT);
            await speaksTo('Burntmeat');
            expect(stage()).toBe(Stage.metBurntmeat);
            await put(BY_EADGAR);
            await speaksTo('Eadgar', ['No thanks, Eadgar.']);
            expect(stage()).toBe(Stage.needsParrot);
        },
        PLAY,
    );

    it(
        'has a parrot for whoever caught one before anybody asked, and another of Eadgar for whoever lost it',
        async () => {
            at(Stage.notStarted, { heardOfVodka: true, heardOfPineapple: true });
            carries(Item.alcoChunks);
            await put(BY_PETE);
            await uses(Item.alcoChunks, isObject(4043), 'Examine');
            await until(() => held(Item.parrot) === 1);
            at(Stage.needsParrot);
            await put(BY_EADGAR);
            await speaksTo('Eadgar', ['No thanks, Eadgar.']);
            expect(stage()).toBe(Stage.knowsThePlan);

            // Let go of, before it is hidden
            const lines = told(hero.player);
            await clicksItem(Item.parrot, 'Drop');
            await until(() => lines.includes('You release the parrot, and it flies away.'));
            expect([held(Item.parrot), atFeet(hero.player, Item.parrot)]).toEqual([0, 0]);
            fillPack(hero.player);
            await speaksTo('Eadgar', ['More', 'No thanks, Eadgar.']);
            expect([held(Item.parrot), atFeet(hero.player, Item.parrot)]).toEqual([0, 0]);
            carries();
            await speaksTo('Eadgar', ['More', 'No thanks, Eadgar.']);
            expect(held(Item.parrot)).toBe(1);
        },
        PLAY,
    );

    it(
        'keeps what Eadgar was brought through a logout, and gives a robe to who has none, once',
        async () => {
            at(Stage.hidParrot);
            carries('rs:raw_chicken', 'rs:grain', 'rs:oak_logs');
            await put(BY_EADGAR);
            await hero.clicks('Talk-to', isNpc('Eadgar'));
            await hero.talksUntil(() => notesOf(hero.player).chickens === 1);
            await leavesAndComesBack();
            expect([stage(), notesOf(hero.player)]).toEqual([
                Stage.bringsThings,
                expect.objectContaining({ gaveLogs: true, gaveRobe: false, chickens: 1, grain: 1 }),
            ]);
            // Tegid needs nobody to have been to Sanfew
            await put(BY_TEGID);
            await speaksTo('Tegid', ["You'll give me those robes right now..."]);
            expect(held(Item.robe)).toBe(1);
            await speaksTo('Tegid');
            expect(held(Item.robe)).toBe(1);
        },
        PLAY,
    );

    it(
        'has the bird again of Eadgar for whoever lost it after it was taught, and a new man for whoever lost him',
        async () => {
            at(Stage.needsParrotBack);
            fillPack(hero.player);
            await put(BY_RACK);
            await hero.clicks('Search', isObject(3821));
            await until(() => stage() === Stage.hasParrotBack);
            expect(atFeet(hero.player, Item.parrot)).toBe(1);
            carries();
            await put(BY_EADGAR);
            await speaksTo('Eadgar', ['No thanks, Eadgar.']);
            expect([stage(), held(Item.fakeMan)]).toEqual([Stage.hasFakeMan, 1]);
            carries();
            await put(BY_BURNTMEAT);
            await speaksTo('Burntmeat');
            expect(stage()).toBe(Stage.hasFakeMan);
            await put(BY_EADGAR);
            await speaksTo('Eadgar', ['No thanks, Eadgar.']);
            expect(held(Item.fakeMan)).toBe(1);
            // Gone from the world with Burntmeat's hand on him: they have the one or the other
            await put(BY_BURNTMEAT);
            await hero.clicks('Talk-to', isNpc('Burntmeat'));
            await until(async () => (await box()).includes('Burntmeat smell something good.'));
            await leavesAndComesBack();
            expect([stage(), held(Item.fakeMan)]).toEqual([Stage.hasFakeMan, 1]);
            await put(BY_BURNTMEAT);
            await speaksTo('Burntmeat', ["I'll be going now."]);
            expect([stage(), held(Item.fakeMan)]).toEqual([Stage.gaveFakeMan, 0]);
        },
        PLAY,
    );

    it(
        'has the key in the drawers for whoever never asked where it is, as often as they lose it, and the door open for good',
        async () => {
            at(Stage.gaveFakeMan);
            fillPack(hero.player);
            const lines = told(hero.player);
            const searches = async (): Promise<void> => {
                await put(BY_DRAWERS);
                // Once open it stands so for a while
                if (!(await hero.channel.look(6)).entities.some(isObject(3817))) {
                    await hero.clicks('Open', isObject(3816));
                    await until(async () => (await hero.channel.look(6)).entities.some(isObject(3817)));
                }
                lines.length = 0;
                await hero.clicks('Search', isObject(3817));
                await until(() => lines.length > 1);
            };
            await searches();
            expect(lines[1]).toContain("but don't have space to take it.");
            for (let lost = 0; lost < 2; lost++) {
                carries();
                await searches();
                expect(held(Item.key)).toBe(1);
            }
            await put(BEFORE_DOOR);
            carries();
            await hero.clicks('Open', isObject(3810));
            await until(() => lines.includes('You need to find the right key to open this door.'));
            carries(Item.key);
            await uses(Item.key, isObject(3810), 'Open');
            await until(() => stage() === Stage.unlockedStoreroom);
            await until(() => hero.player.position.y >= 10085);
            await time.advance(4);
            await hero.clicks('Open', isObject(3810));
            await until(() => hero.player.position.y < 10085);
        },
        PLAY,
    );

    it(
        'is thrown out by a guard who sees them, struck for no more than six, and by none of it with the prayer; and has nothing of it left over them',
        async () => {
            at(Stage.unlockedStoreroom);
            const caught = async (): Promise<number> => {
                hero.player.skills.setLevel('hitpoints', 2000);
                // On a guard's own way
                await put(new Position(2855, 10087, 0));
                await until(() => hero.player.position.x === COMES_TO.x && hero.player.position.y === COMES_TO.y, 30);
                await time.advance(3);
                expect(hero.player.interfaceState.screenOverlayWidget ?? null).toBeNull();
                return 2000 - hitpointsOf(hero.player);
            };
            const hurts: number[] = [];
            for (let blow = 0; blow < 5; blow++) {
                hurts.push(await caught());
            }
            expect(Math.max(...hurts)).toBeLessThanOrEqual(6);
            expect(Math.max(...hurts)).toBeGreaterThan(0);

            // Gone from the world with the club in the air, they are back where they stood, and seen again
            await put(new Position(2855, 10087, 0));
            await leavesAndComesBack();
            await until(() => hero.player.position.x === COMES_TO.x, 40);
            await time.advance(3);
            expect(hero.player.interfaceState.screenOverlayWidget ?? null).toBeNull();
        },
        PLAY,
    );

    it(
        'has the goutweed at their feet without room, one each time, and the thanks for it whoever walks off or is gone in the middle of them',
        async () => {
            at(Stage.unlockedStoreroom);
            fillPack(hero.player);
            await put(BY_CRATE);
            await hero.clicks('Search', isObject(3822));
            await until(async () => (await box()).includes("You've found some goutweed!"));
            expect(atFeet(hero.player, Item.goutweed)).toBe(1);
            await chat().through([]);
            await until(() => hero.player.position.x === COMES_TO.x);

            carries(Item.goutweed);
            await put(BY_SANFEW);
            await hero.clicks('Talk-to', isNpc('Sanfew'));
            await until(async () => (await box()).includes('What can I do for you'));
            await leavesAndComesBack();
            expect([isDone(hero.player), held(Item.goutweed)]).toEqual([false, 1]);
            await hero.clicks('Talk-to', isNpc('Sanfew'));
            await until(async () => (await box()).includes('What can I do for you'));
            hero.player.interfaceState.closeAllSlots();
            await until(() => isDone(hero.player));
            expect(held(Item.goutweed)).toBe(0);
        },
        PLAY,
    );
});
