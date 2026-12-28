import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { Item, Stage, isDone, notesOf, stageOf } from '@plugins/quests/plague-city/stages';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { told } from './util/told';
import { Walker } from './util/walker/walker';

/**
 * Plague City from Edmond's garden to his thanks in the sewer, by clicks and on foot; from one land to another the player is taken by hand.
 * The page: plans/server/review/quest-plague-city-and-biohazard.md.
 */
describe('Plague City', () => {
    const PLAY = 900_000;
    let scene: Scene;
    let time: Lockstep;
    let walker: Walker;
    let lines: string[];

    const put = async (x: number, y: number, level = 0): Promise<void> => {
        walker.me.interfaceState.closeAllSlots();
        walker.me.teleport(new Position(x, y, level));
        await time.advance(3);
    };
    const give = (...keys: string[]): void => keys.forEach(key => walker.me.giveItem({ itemId: gameId(key), amount: 1 }));
    const heard = (boxes: string[]): string => boxes.join(' / ');
    const stage = (): number => stageOf(walker.me);
    const wears = async (key: string): Promise<void> => {
        await walker.item(key, 'Wear');
        await time.advance(2);
        expect(walker.me.isItemEquipped(key)).toBe(true);
    };
    const GARDEN = [2567, 3334] as const;
    const SQUARE = { x: 2529, y: 3304 };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 165, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({ at: { x: GARDEN[0], y: GARDEN[1] }, skills: { hitpoints: 99, defence: 99, cooking: 10 } });
        const begun = await scene.begin();
        ({ time } = begun);
        walker = new Walker(scene, begun.player, time);
        lines = told(walker.me);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'hears of Elena from Edmond, brings his wife the berries, and has a mask of her',
        async () => {
            const asked = heard(
                await walker.talk('Edmond', ["What's happened to her?", 'Tell me more about the plague.', 'Can I help find her?']),
            );
            expect(asked).toContain("I've got to find my daughter.");
            expect(asked).toContain('there is a back way in.');
            expect(stage()).toBe(Stage.started);
            expect(heard(await walker.talk('Edmond'))).toContain('Have you got the dwellberries yet?');

            await walker.go(2574, 3333, 1);
            expect(heard(await walker.talk('Alrena'))).toContain('I need some dwellberries to finish it.');
            await walker.take(Item.picture);
            give(Item.dwellberries);
            const made = heard(await walker.talk('Alrena'));
            expect(made).toContain('Alrena crushes the berries into a smooth paste.');
            expect(made).toContain('There we go, all done.');
            expect([stage(), walker.count(Item.dwellberries), walker.count(Item.mask)]).toEqual([Stage.hasMask, 0, 1]);

            await walker.use('Cupboard', 'Open');
            await walker.use('Cupboard', 'Search');
            expect(lines).toContain('You search the cupboard but you find nothing.');
            await walker.use('Cupboard', 'Close');
        },
        PLAY,
    );

    it(
        'softens the soil with four buckets, digs through it, and Edmond stands below and no more above',
        async () => {
            give(...Array<string>(4).fill('rs:bucket_of_water'), Item.spade);
            await walker.go(...GARDEN, 1);
            expect(heard(await walker.useOn('rs:bucket_of_water', 'Mud patch', 'object'))).toContain('You see no reason to do that');
            expect(heard(await walker.talk('Edmond'))).toContain('Beneath us are the Ardougne sewers');
            expect(heard(await walker.talk('Alrena'))).toContain("I'll hide it in the cupboard when it's ready.");
            await walker.go(...GARDEN, 1);
            expect(heard(await walker.useOn('rs:bucket_of_water', 'Mud patch', 'object'))).toContain('softens slightly');
            expect(heard(await walker.talk('Alrena'))).toContain('I just need to soften the soil a little more');
            await walker.go(...GARDEN, 1);
            for (const softer of ['softens slightly', 'softens slightly', 'now soft enough to dig into']) {
                expect(heard(await walker.useOn('rs:bucket_of_water', 'Mud patch', 'object'))).toContain(softer);
            }
            expect([stage(), walker.count('rs:bucket')]).toEqual([Stage.soilIsSoft, 4]);
            expect(heard(await walker.talk('Edmond'))).toContain('it should be soft enough to dig through now.');

            const down = heard(await walker.useOn(Item.spade, 'Mud patch', 'object'));
            expect(down).toContain('Suddenly it crumbles away!');
            expect(down).toContain('Edmond follows you down the hole.');
            expect(down).toContain('look for a man called Jethick');
            expect(stage()).toBe(Stage.dugThrough);
            expect(walker.at.y).toBeGreaterThan(9000);
            expect(await walker.seen('Edmond', 'npc')).toBeDefined();

            await walker.use('Mud pile', 'Climb');
            expect(walker.at.y).toBeLessThan(3400);
            expect(await walker.seen('Edmond', 'npc')).toBeUndefined();
            await walker.use('Dug hole', 'Climb-down');
            expect(walker.at.y).toBeGreaterThan(9000);
        },
        PLAY,
    );

    it(
        'cannot move the grill alone, ties a rope to it, and pulls it off with Edmond',
        async () => {
            await walker.go(2514, 9741, 1);
            expect(heard(await walker.use('Pipe', 'Climb-up'))).toContain('There is a grill blocking your way.');
            expect(heard(await walker.use('Grill', 'Open'))).toContain('The grill is too secure.');
            await walker.go(2517, 9753, 2);
            expect(heard(await walker.talk('Edmond'))).toContain('If you get some rope you could tie to the grill');
            give(Item.rope);
            await walker.go(2514, 9741, 1);
            expect(heard(await walker.useOn(Item.rope, 'Grill', 'object'))).toContain(
                "You tie the end of the rope to the sewer pipe's grill.",
            );
            expect([stage(), walker.count(Item.rope)]).toEqual([Stage.tiedRope, 0]);
            expect(await walker.seen('Rope', 'object')).toBeDefined();

            await walker.go(2517, 9753, 2);
            // Edmond strolls: where the player has gone up to him is where the pull takes them from
            let takenFrom = walker.at;
            const watching = scene.world.tickComplete.subscribe(() => {
                if (stage() === Stage.tiedRope && walker.me.instance === scene.world.globalInstance) {
                    const { x, y, level } = walker.me.position;
                    takenFrom = { x, y, level };
                }
            });
            const pulled = heard(await walker.talk('Edmond', [], 'Talk-to', 6));
            watching.unsubscribe();
            expect(pulled).toContain("Alright, let's get to it...");
            expect(pulled).toContain('look for my old friend, Jethick.');
            expect(stage()).toBe(Stage.openedPipe);
            expect(walker.at).toEqual(takenFrom);
            await walker.go(2514, 9741, 1);
            expect(await walker.seen('Grill', 'object')).toBeUndefined();
            expect(await walker.seen('Rope', 'object')).toBeUndefined();
        },
        PLAY,
    );

    it(
        'goes up the pipe with the mask on, and brings the Rehnisons their book, by the picture shown to Jethick',
        async () => {
            expect(heard(await walker.use('Pipe', 'Climb-up'))).toContain("I can't let you enter the city without your gasmask on.");
            await wears(Item.mask);
            await walker.use('Pipe', 'Climb-up');
            expect(walker.at).toMatchObject(SQUARE);

            await walker.go(2540, 3303, 3);
            const jethick = heard(
                await walker.talk('Jethick', ["Hi, I'm looking for a woman from East Ardougne.", "Yes, I'll return it for you."]),
            );
            expect(jethick).toContain('You show Jethick the picture.');
            expect([stage(), walker.count(Item.book)]).toEqual([Stage.showedPicture, 1]);

            await put(2531, 3326);
            const ted = heard(await walker.use('Door', 'Open', { near: { x: 2531, y: 3328 } }));
            expect(ted).toContain("Why didn't you say, come in then.");
            expect(ted).toContain('You hand the book to Ted as you enter.');
            expect([stage(), walker.count(Item.book)]).toEqual([Stage.returnedBook, 0]);
            expect(walker.at.y).toBeGreaterThanOrEqual(3329);
            expect(heard(await walker.talk('Martha Rehnison'))).toContain('Milli is upstairs if you wish to speak to her.');
            await walker.use('Stairs', 'Walk-up');
            expect(walker.at.level).toBe(1);
            expect(heard(await walker.talk('Milli Rehnison'))).toContain('It was the boarded up building with no windows');
            expect(stage()).toBe(Stage.spokeToMilli);
            await walker.use('Stairs', 'Walk-down');
            expect(heard(await walker.talk('Ted Rehnison'))).toContain('I wish you luck, she did a lot for us.');
        },
        PLAY,
    );

    it(
        'is turned away at the black cross, by the head mourner and at first by Bravek, whom a cure makes kinder',
        async () => {
            await put(2533, 3275);
            const cross = heard(
                await walker.use('Door', 'Open', {
                    near: { x: 2533, y: 3272 },
                    choices: ['But I think a kidnap victim is in here.', 'I want to check anyway.'],
                }),
            );
            expect(cross).toContain('You notice a black cross on the door.');
            expect(cross).toContain("I wouldn't get your hopes up though.");
            expect(stage()).toBe(Stage.wasTurnedAway);
            await walker.go(2542, 3286, 3);
            expect(
                heard(await walker.talk('Head mourner', ['I need clearance to enter a plague house.', "There's a kidnap victim inside!"])),
            ).toContain('no point in trying to save them.');

            await put(2528, 3315);
            const before = lines.length;
            expect(heard(await walker.use('Door', 'Open', { near: { x: 2530, y: 3314 } }))).toContain("Go away, I'm busy!");
            expect(lines.slice(before)).toContain("The door won't open");
            expect(walker.at.x).toBeLessThan(2530);
            const clerk = heard(await walker.talk('Clerk', ['I need permission to enter a plague house.', 'This is urgent though!']));
            expect(clerk).toContain('If they keep it short.');
            expect(stage()).toBe(Stage.spokeToClerk);
            await walker.use('Door', 'Open', { near: { x: 2530, y: 3314 } });
            expect(walker.at.x).toBeGreaterThanOrEqual(2530);
            const note = heard(await walker.talk('Bravek', ['This is really important though!', "Do you know what's in the cure?"]));
            expect(note).toContain('Bravek hands you a tatty piece of paper.');
            expect([stage(), walker.count(Item.note)]).toEqual([Stage.hasNote, 1]);
            await walker.item(Item.note, 'Read');
            await time.advance(2);
            expect(heard(await walker.screen())).toContain('Got a bncket of nnilk');
            await walker.closeScreen();

            give('rs:chocolate_dust', 'rs:bucket_of_milk', 'rs:snape_grass');
            await walker.combine('rs:chocolate_dust', 'rs:bucket_of_milk');
            await walker.combine('rs:snape_grass', 'rs:chocolatey_milk');
            expect(walker.count(Item.cure)).toBe(1);
            const cured = heard(await walker.talk('Bravek', ["They won't listen to me!"]));
            expect(cured).toContain('Bravek gulps down the foul-looking liquid.');
            expect(cured).toContain('Bravek hands you a warrant.');
            expect([stage(), walker.count(Item.cure), walker.count(Item.warrant)]).toEqual([Stage.curedBravek, 0, 1]);
            await walker.use('Door', 'Open', { near: { x: 2530, y: 3314 } });
            expect(walker.at.x).toBeLessThan(2530);
        },
        PLAY,
    );

    it(
        'slips in with the warrant, finds the key, and lets Elena out',
        async () => {
            await put(2533, 3275);
            const shown = heard(await walker.use('Door', 'Open', { near: { x: 2533, y: 3272 } }));
            expect(shown).toContain('This is highly irregular. Please wait...');
            expect(shown).toContain("You wait until the mourner's back is turned and sneak into the building.");
            expect(walker.at.y).toBeLessThanOrEqual(3271);

            const down = { near: { x: 2536, y: 3268 } };
            await walker.use(2522, 'Walk-down', down);
            expect(walker.at.y).toBeGreaterThan(9000);
            const called = heard(
                await walker.use('Door', 'Open', { near: { x: 2539, y: 9672 }, choices: ['Have you caught the plague?'] }),
            );
            expect(called).toContain('Hey get me out of here please!');
            await walker.use(2523, 'Walk-up');
            await walker.use('Barrel', 'Search', { near: { x: 2534, y: 3268 } });
            expect(walker.count(Item.key)).toBe(1);
            await walker.use('Barrel', 'Search', { near: { x: 2534, y: 3268 } });
            expect(lines).toContain('The barrel is empty.');
            await walker.use(2522, 'Walk-down', down);
            expect(heard(await walker.use('Door', 'Open', { near: { x: 2539, y: 9672 } }))).toContain('You unlock the door.');
            expect(walker.at.x).toBeGreaterThanOrEqual(2540);
            expect(heard(await walker.talk('Elena'))).toContain("I'll make sure he adequately rewards you.");
            expect(stage()).toBe(Stage.freedElena);
            await time.advance(2);
            expect(await walker.seen('Elena', 'npc')).toBeUndefined();
        },
        PLAY,
    );

    it(
        'is thanked by Edmond in the sewer, and learns the Ardougne Teleport of his scroll',
        async () => {
            await put(2530, 3305);
            await walker.use('Manhole', 'Open').catch(() => []);
            await walker.use('Manhole', 'Climb-down');
            expect(walker.at.y).toBeGreaterThan(9000);
            const mined = walker.me.skills.get('mining').exp;
            await walker.go(2517, 9753, 2);
            expect(heard(await walker.talk('Edmond'))).toContain('Here take this magic scroll');
            expect(isDone(walker.me)).toBe(true);
            expect(walker.me.skills.get('mining').exp - mined).toBe(2425);
            expect(heard(await walker.screen())).toContain('Ardougne teleport spell');
            await walker.closeScreen();
            expect([Item.picture, Item.key, Item.warrant, Item.note, Item.scroll].map(item => walker.count(item))).toEqual([0, 0, 0, 0, 1]);

            // He is still down there with them, and up again once they have gone
            expect(await walker.seen('Edmond', 'npc')).toBeDefined();
            await walker.use('Mud pile', 'Climb');
            await time.advance(2);
            expect(await walker.seen('Edmond', 'npc')).toBeDefined();
            await walker.item(Item.scroll, 'Read');
            expect(heard(await walker.outcome())).toContain('You can now cast the Ardougne Teleport spell');
            expect([walker.count(Item.scroll), notesOf(walker.me).readScroll]).toEqual([0, true]);
            expect(heard(await walker.talk('Edmond'))).toContain('No problem.');
        },
        PLAY,
    );
});
