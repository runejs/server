import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { hitpointsOf } from '@plugins/combat/core/combat-state';
import { Item, QUEST_ID, Stage, isDone, stageOf } from '@plugins/quests/eadgars-ruse/stages';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { walksPastTheGuards } from './util/past-the-guards';
import { questAt } from './util/quest-at';
import { told } from './util/told';
import { Walker } from './util/walker/walker';

/**
 * Eadgar's Ruse from Sanfew's herb to his thanks, by clicks: the two talks in either order are in the scene of it cut short; here Eadgar first, as Sanfew
 * sends one. The mountain, the stronghold and its storeroom are walked; from one land to another the player is taken by hand.
 * The page: plans/server/review/quest-eadgars-ruse.md.
 */
describe("Eadgar's Ruse", () => {
    const PLAY = 900_000;
    let scene: Scene;
    let time: Lockstep;
    let walker: Walker;
    let lines: string[];
    let channel: Awaited<ReturnType<Scene['begin']>>['player'];

    const put = async (x: number, y: number, level = 0): Promise<void> => {
        walker.me.interfaceState.closeAllSlots();
        walker.me.teleport(new Position(x, y, level));
        await time.advance(3);
    };
    const give = (...keys: string[]): void => keys.forEach(key => walker.me.giveItem({ itemId: gameId(key), amount: 1 }));
    const heard = (boxes: string[]): string => boxes.join(' / ');
    const stage = (): number => stageOf(walker.me);
    const SANFEW = [2898, 3427, 1] as const;
    /** Into Eadgar's cave from the top of the mountain, where he is once somebody has freed him. */
    const toEadgar = async (): Promise<void> => {
        await put(2892, 3672);
        await walker.use('Cave Entrance', 'Enter');
        expect(walker.at).toMatchObject({ level: 2 });
    };
    const toKitchen = async (): Promise<void> => {
        await put(2842, 3691);
        await walker.use('Stronghold', 'Enter');
        await walker.go(2845, 10052, 1);
        await walker.climb('Climb-down', { x: 2843, y: 10051 });
        expect(walker.at.level).toBe(1);
        await walker.go(2846, 10057, 2);
    };
    const toRack = async (): Promise<void> => {
        await put(2846, 10107, 1);
        await walker.use('Prison Door', 'Unlock', { near: { x: 2848, y: 10107 } });
        await walker.climb('Climb-down', { x: 2852, y: 10107 });
        expect(walker.at.level).toBe(0);
        await walker.go(2828, 10095, 1);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 335, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 2900, y: 3428 },
            skills: { herblore: 31, hitpoints: 99, defence: 99, prayer: 43, thieving: 30, agility: 15 },
            settings: { autoRetaliateEnabled: false },
        });
        const begun = await scene.begin();
        ({ time } = begun);
        channel = begun.player;
        walker = new Walker(scene, channel, time);
        questAt(walker.me, 'rs:druidic_ritual', 'complete');
        questAt(walker.me, 'rs:death_plateau', 'complete');
        questAt(walker.me, 'rs:troll_stronghold', 'complete', { freedEadgar: true });
        // The stronghold's trolls are many, and this scene is not about who is the stronger
        walker.me.skills.setLevel('hitpoints', 2000);
        lines = told(walker.me);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is asked for by Sanfew, who sends to Eadgar; and Eadgar to the cook, and the cook wants a human',
        async () => {
            await put(...SANFEW);
            const asked = heard(await walker.talk('Sanfew', ['Have you any more work for me, to help reclaim the circle?', "I'll do it."]));
            expect(asked).toContain("find the secret of the herb the trolls call 'goutweed'.");
            expect(asked).toContain('Thank you, adventurer!');
            expect(stage()).toBe(Stage.started);
            expect(heard(await walker.talk('Sanfew', ['What was I meant to be doing again?']))).toContain("I've told you already.");

            await toEadgar();
            expect(heard(await walker.talk('Eadgar', ['I need to find some goutweed.']))).toContain('You should ask one of their cooks.');
            expect(stage()).toBe(Stage.metEadgar);
            expect(heard(await walker.talk('Eadgar', ['No thanks, Eadgar.']))).toContain('Have you talked to the troll cook yet?');

            await toKitchen();
            expect(heard(await walker.talk('Burntmeat'))).toContain('But Burntmeat also has quest for human!');
            expect(stage()).toBe(Stage.metBoth);
            expect(heard(await walker.talk('Burntmeat'))).toContain("Erm, not yet, but I'm working on it...");
        },
        PLAY,
    );

    it(
        'has the plan of Eadgar, and a parrot of the zoo, whose keeper has told how to have one drunk',
        async () => {
            await toEadgar();
            expect(heard(await walker.talk('Eadgar', ['No thanks, Eadgar.']))).toContain('First of all, I will need a parrot!');
            expect(stage()).toBe(Stage.needsParrot);

            give('rs:vodka', 'rs:pineapple_chunks', 'rs:pineapple_chunks');
            await put(2609, 3286);
            await walker.combine('rs:pineapple_chunks', 'rs:vodka');
            expect(lines).toContain('Why would you want to do that?');
            await walker.talk('Parroty Pete', ['When did you add it?']);
            await walker.talk('Parroty Pete', ['What do you feed them?']);
            const HATCH = { near: { x: 2611, y: 3287 } };
            expect(heard(await walker.useOn('rs:vodka', 4043, 'object', HATCH))).toContain(
                "They won't drink it straight from the bottle...",
            );
            expect(heard(await walker.useOn('rs:pineapple_chunks', 4043, 'object', HATCH))).toContain('I need some way to slow it down...');
            expect([walker.count('rs:vodka'), walker.count('rs:pineapple_chunks')]).toEqual([1, 1]);
            await walker.combine('rs:pineapple_chunks', 'rs:vodka');
            expect([walker.count('rs:vodka'), walker.count('rs:pineapple_chunks'), walker.count(Item.alcoChunks)]).toEqual([0, 0, 1]);
            const caught = heard(await walker.useOn(Item.alcoChunks, 4043, 'object', HATCH));
            expect(caught).toContain('Parrot Sqwaawk...*hic*');
            expect(caught).toContain('You should NEVER feed alcohol to a parrot!');
            expect([walker.count(Item.alcoChunks), walker.count(Item.parrot)]).toEqual([0, 1]);
        },
        PLAY,
    );

    it(
        'shows it to Eadgar, hides it under the rack, and brings what a man is made of, piece by piece',
        async () => {
            await toEadgar();
            const plan = heard(await walker.talk('Eadgar', ['No thanks, Eadgar.']));
            expect(plan).toContain('Raaawk! Polly wanna cracker!');
            expect(plan).toContain('Everything tastes like chicken!');
            expect(stage()).toBe(Stage.knowsThePlan);

            await toRack();
            await walker.useOn(Item.parrot, 'Rack', 'object');
            expect([stage(), walker.count(Item.parrot)]).toEqual([Stage.hidParrot, 0]);
            expect(heard(await walker.use('Rack', 'Search'))).toContain("I don't think it's done yet.");

            give('rs:logs', 'rs:logs', 'rs:raw_chicken', 'rs:raw_chicken');
            await toEadgar();
            const some = heard(await walker.talk('Eadgar', ['No thanks, Eadgar.']));
            expect(some).toContain('I have the logs, two chickens, no grain and no dirty clothes.');
            expect(some).toContain('You now need no logs, three chickens, ten bundles of grain and the dirty clothes.');
            expect([stage(), walker.count('rs:logs'), walker.count('rs:raw_chicken')]).toEqual([Stage.bringsThings, 1, 0]);

            await put(...SANFEW);
            expect(heard(await walker.talk('Sanfew'))).toContain('I think Tegid is doing his laundry');
            await put(2912, 3420);
            expect(heard(await walker.use('Laundry Basket', 'Search'))).toContain("It's full of dirty robes.");
            expect(heard(await walker.talk('Tegid', ["Sanfew won't be happy..."]))).toContain('I suppose you can borrow one...');
            expect(walker.count(Item.robe)).toBe(1);

            give(...Array<string>(4).fill('rs:raw_chicken'), ...Array<string>(12).fill('rs:grain'));
            await toEadgar();
            const all = heard(await walker.talk('Eadgar', ['No thanks, Eadgar.']));
            expect(all).toContain('I have no logs, three chickens, ten bundles of grain and the dirty clothes.');
            expect(all).toContain('I call it Troll Thistle.');
            // No more than was wanted
            expect([stage(), walker.count('rs:raw_chicken'), walker.count('rs:grain'), walker.count(Item.robe)]).toEqual([
                Stage.needsPotion,
                1,
                2,
                0,
            ]);
        },
        PLAY,
    );

    it(
        'picks the thistle wherever it stands, dries, grinds and mixes it; and Eadgar has the fake man for the bird',
        async () => {
            const thistle = scene.world.npcList.find(npc => npc?.key === 'rs:thistle')!;
            const stood = thistle.position.copy();
            await put(stood.x - 1, stood.y - 1);
            await walker.useNpc('Thistle', 'Pick');
            expect(walker.count(Item.thistle)).toBe(1);
            expect(thistle.position.equals(stood)).toBe(false);

            give('rs:tinderbox', 'rs:pestle_and_mortar', 'rs:unfinished_potion:99');
            await walker.combine(Item.thistle, 'rs:unfinished_potion:99');
            expect(lines).toContain('I need to dry it over a fire first.');
            await walker.combine('rs:tinderbox', 'rs:logs', { quiet: 12 });
            await walker.useOn(Item.thistle, 'Fire', 'object');
            expect([walker.count(Item.thistle), walker.count(Item.driedThistle)]).toEqual([0, 1]);
            await walker.combine(Item.driedThistle, 'rs:unfinished_potion:99');
            expect(lines).toContain("It's too big to fit in the vial.");
            await walker.combine('rs:pestle_and_mortar', Item.driedThistle);
            await walker.combine(Item.groundThistle, 'rs:unfinished_potion:99');
            expect([walker.count(Item.groundThistle), walker.count(Item.potion)]).toEqual([0, 1]);

            await toEadgar();
            expect(heard(await walker.talk('Eadgar'))).toContain('Excellent, hand it here.');
            expect([stage(), walker.count(Item.potion)]).toEqual([Stage.needsParrotBack, 0]);
            await toRack();
            expect(heard(await walker.use('Rack', 'Search'))).toContain("That's my spleen!");
            expect([stage(), walker.count(Item.parrot)]).toEqual([Stage.hasParrotBack, 1]);
            await toEadgar();
            const made = heard(await walker.talk('Eadgar', ['No thanks, Eadgar.']));
            expect(made).toContain("Can you tell this isn't a bona fide human being?");
            expect(made).toContain('Fake man What am I doing here?');
            expect([stage(), walker.count(Item.parrot), walker.count(Item.fakeMan)]).toEqual([Stage.hasFakeMan, 0, 1]);
        },
        PLAY,
    );

    it(
        'gives him to Burntmeat, finds the key in the drawers, and unlocks the storeroom with it, once',
        async () => {
            await toKitchen();
            await walker.use(3816, 'Open', { near: { x: 2852, y: 10049 } });
            await walker.use(3817, 'Search', { near: { x: 2852, y: 10049 } });
            expect(lines).toContain("You don't find anything.");
            const given = heard(await walker.talk('Burntmeat', ['So, where can I get some goutweed?']));
            expect(given).toContain('Heeeeeeelp!');
            expect(given).toContain('Burntmeat hide key in fake bottom of kitchen drawer.');
            expect([stage(), walker.count(Item.fakeMan), walker.count('rs:burnt_meat')]).toEqual([Stage.gaveFakeMan, 0, 1]);
            await walker.use(3817, 'Search', { near: { x: 2852, y: 10049 } });
            expect(lines).toContain('You open the fake bottom of the drawer and find the storeroom key.');
            expect(walker.count(Item.key)).toBe(1);

            await walker.go(2853, 10058, 2);
            await walker.climb('Climb-down', { x: 2852, y: 10061 });
            await walker.go(2869, 10083, 1);
            await walker.use('Storeroom Door', 'Open');
            expect(lines).toContain('You unlock the door.');
            expect([stage(), walker.count(Item.key), walker.at.y >= 10085]).toEqual([Stage.unlockedStoreroom, 0, true]);
        },
        PLAY,
    );

    it(
        'gets by the guards unseen to the goutweed, is thrown out by the one who slept, and has it all the same',
        async () => {
            await walker.go(2862, 10092, 0);
            await walker.use('Door', 'Open', { near: { x: 2861, y: 10092 }, quiet: 2 });
            const before = lines.length;
            await walksPastTheGuards(scene, channel, time, () => walker.me, { x: 2857, y: 10076 });
            expect(lines.slice(before)).toEqual([]);
            expect(heard(await walker.use('Goutweed Crate', 'Search', { quiet: 6 }))).toContain("You've found some goutweed!");
            expect(walker.count(Item.goutweed)).toBe(1);
            // Back beside the door, which opens from within
            expect(walker.at).toEqual({ x: 2865, y: 10088, level: 0 });
            await walker.use('Storeroom Door', 'Open');
            expect(walker.at.y).toBeLessThan(10085);
        },
        PLAY,
    );

    it(
        'has the thanks of Sanfew: the spell, his learning, and herbs for more of it',
        async () => {
            await put(...SANFEW);
            const { exp } = walker.me.skills.herblore;
            expect(heard(await walker.talk('Sanfew'))).toContain('I will teach you a new spell and give you');
            expect([isDone(walker.me), walker.count(Item.goutweed), walker.me.skills.herblore.exp - exp]).toEqual([true, 0, 11_000]);
            const { widgets } = await channel.interfaces();
            const scroll = Object.values(widgets)
                .flat()
                .map(({ text }) => text ?? '');
            expect(scroll).toEqual(
                expect.arrayContaining(["You have completed Eadgar's Ruse!", '11,000 Herblore XP', 'Trollheim Teleport']),
            );
            await walker.closeScreen();

            give(Item.goutweed, Item.goutweed);
            const held = walker.me.inventory.items.filter(Boolean).length;
            expect(heard(await walker.talk('Sanfew', ['I have some more goutweed for you.']))).toContain(
                'Here are some herbs in exchange.',
            );
            expect([walker.count(Item.goutweed), walker.me.inventory.items.filter(Boolean).length]).toEqual([0, held]);

            give('rs:logs');
            walker.me.skills.setLevel('hitpoints', 50);
            await toEadgar();
            await walker.talk('Eadgar', ['What do you have to offer?', "I'd like some mountain goat stew, please."]);
            await time.advance(4);
            expect(lines).toEqual(
                expect.arrayContaining([
                    'You get a bowl of mountain goat stew.',
                    'You eat the mountain goat stew.',
                    'It heals some health.',
                ]),
            );
            expect(hitpointsOf(walker.me)).toBeGreaterThanOrEqual(70);
        },
        PLAY,
    );
});
