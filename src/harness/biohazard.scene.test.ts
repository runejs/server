import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { hitpointsOf } from '@plugins/combat/core/combat-state';
import { Item, Stage, isDone, stageOf } from '@plugins/quests/biohazard/stages';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { placeBystander } from './util/bystander';
import { questAt } from './util/quest-at';
import { told } from './util/told';
import { Walker } from './util/walker/walker';

/**
 * Biohazard from Elena's distillator to the king's brother, by clicks and on foot; from one town to another the player is taken by hand.
 * The page: plans/server/review/quest-plague-city-and-biohazard.md.
 */
describe('Biohazard', () => {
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
    const since = async (act: () => Promise<unknown>): Promise<string[]> => {
        const before = lines.length;
        await act();
        return lines.slice(before);
    };
    const ELENAS = [2592, 3341] as const;
    const FRONT_DOOR = { near: { x: 2551, y: 3320 } };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 68, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({ at: { x: ELENAS[0], y: ELENAS[1] }, skills: { hitpoints: 99, defence: 99, strength: 99, attack: 99 } });
        const begun = await scene.begin();
        ({ time } = begun);
        walker = new Walker(scene, begun.player, time);
        questAt(walker.me, 'rs:plague_city', 'complete', { readScroll: true });
        lines = told(walker.me);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is asked by Elena at home, and sent by Jerico to Omart, who cannot risk it',
        async () => {
            await walker.use('Door', 'Open', { near: { x: 2592, y: 3339 } });
            expect(walker.at.y).toBeLessThanOrEqual(3338);
            expect(heard(await walker.talk('Elena', ["I'll try to retrieve it for you."]))).toContain(
                'they discovered the tunnel and filled it in.',
            );
            expect(stage()).toBe(Stage.started);
            expect(heard(await walker.talk('Elena'))).toContain('Speak to Jerico, he will help you to cross the wall.');

            // The tunnel is gone, for this player alone
            await put(2567, 3334);
            expect(await walker.seen('Dug hole', 'object')).toBeUndefined();
            give('rs:spade');
            expect(heard(await walker.useOn('rs:spade', 'Mud patch', 'object'))).toContain("The ground's been filled in and packed hard.");

            await put(2613, 3324);
            await walker.use('Cupboard', 'Open');
            expect(heard(await walker.use('Cupboard', 'Search'))).toContain('I guess pigeons really love this stuff.');
            expect(walker.count(Item.feed)).toBe(0);
            expect(heard(await walker.talk('Jerico'))).toContain('Omart is waiting for you at the south end of the wall.');
            expect(stage()).toBe(Stage.knowsOfOmart);
            await put(2560, 3266);
            expect(heard(await walker.talk('Omart'))).toContain('So first we need to distract the guards in the tower.');
        },
        PLAY,
    );

    it(
        'throws feed on the watchtower, lets the pigeons go, and climbs over the wall',
        async () => {
            await put(2613, 3324);
            expect(heard(await walker.talk('Jerico', ['Maybe I could use your messenger pigeons to distract them?']))).toContain(
                'The pigeons are around the back of my house',
            );
            await walker.use('Cupboard', 'Open').catch(() => []);
            expect(heard(await walker.use('Cupboard', 'Search'))).toContain('Now what could I do with that?');
            expect(walker.count(Item.feed)).toBe(1);
            await put(2619, 3324);
            await walker.take(Item.pigeons);
            expect(await since(() => walker.item(Item.pigeons, 'Open').then(() => time.advance(2)))).toEqual([
                'You open the cage',
                "The pigeons don't want to leave",
            ]);

            await put(2562, 3300);
            const FENCE = { near: { x: 2562, y: 3301 } };
            expect(heard(await walker.use('Watchtower', 'Investigate', FENCE))).toContain("This tower's here for your protection.");
            expect(await since(() => walker.useOn(Item.feed, 'Watchtower', 'object', FENCE))).toEqual([
                'You throw a hand full of seeds onto the watch tower',
                'The mourners do not seem to notice',
            ]);
            expect(stage()).toBe(Stage.threwFeed);
            const seen: string[] = [];
            const farOff = new Position(2574, 3300, 0);
            const { leave } = await placeBystander(scene.world, 'birdwatcher', farOff, packet => void seen.push(packet));
            const flown = await since(async () => {
                await walker.item(Item.pigeons, 'Open');
                await time.advance(8);
            });
            expect(flown).toEqual(['The pigeons fly towards the watch tower', 'The mourners frantically try to scare them away']);
            // Twelve tiles off, and well in their view
            expect(seen.filter(packet => packet === 'sendProjectile')).toHaveLength(3);
            leave();
            expect([stage(), walker.count(Item.pigeons), walker.count(Item.emptyCage)]).toEqual([Stage.freedPigeons, 0, 1]);

            await put(2560, 3266);
            const over = await since(async () => {
                expect(heard(await walker.talk('Omart', ['Ok, lets do it.'], 'Talk-to', 7))).toContain('Kilron!');
            });
            expect(over).toEqual([
                'Omart calls to his associate.',
                'He throws one end of the rope ladder over the wall.',
                'You climb up the rope ladder...',
                'and drop down on the other side.',
            ]);
            expect(walker.at).toMatchObject({ x: 2556, y: 3267 });
            expect(stage()).toBe(Stage.overTheWall);
        },
        PLAY,
    );

    it(
        "spoils the mourners' stew, and is let in to them as a doctor",
        async () => {
            await put(2551, 3318);
            expect(heard(await walker.use('Door', 'Open', FRONT_DOOR))).toContain('You can hear the mourners eating...');
            await put(2536, 3332);
            await walker.take(Item.apple);
            await walker.go(2541, 3331, 0);
            await walker.use('Fence', 'Squeeze-through', { near: { x: 2541, y: 3331 } });
            expect(walker.at.x).toBe(2542);
            const spoilt = await since(() => walker.useOn(Item.apple, 'Cauldron', 'object', { near: { x: 2543, y: 3332 } }));
            expect(spoilt).toEqual([
                'You place the rotten apple in the pot...',
                'and it quickly dissolves into the stew.',
                "That wasn't very nice.",
            ]);
            expect(stage()).toBe(Stage.spoiltStew);

            await put(2551, 3318);
            expect(heard(await walker.use('Door', 'Open', FRONT_DOOR))).toContain("we're waiting for a doctor.");
            await put(2517, 3274);
            expect(heard(await walker.talk('Nurse Sarah'))).toContain('a group of mourners have become ill');
            await walker.use(2062, 'Open');
            expect(await since(() => walker.use(2063, 'Search'))).toEqual(['You search the cupboard...', "and find a doctors' gown."]);
            await wears(Item.gown);
            await put(2551, 3318);
            expect(heard(await walker.use('Door', 'Open', FRONT_DOOR))).toContain('In you go doc.');
            expect(walker.at.y).toBeGreaterThanOrEqual(3321);
        },
        PLAY,
    );

    it(
        'fights the one upstairs for his key, and finds the distillator',
        async () => {
            await walker.go(2543, 3326, 1);
            expect(await since(() => walker.use(8783, 'Open'))).toEqual(['The trapdoor is bolted on the other side.']);
            await walker.climb('Climb-up', { x: 2542, y: 3324 });
            expect(walker.at.level).toBe(1);
            await walker.use(2034, 'Open');
            expect(walker.at.x).toBeGreaterThanOrEqual(2547);
            expect(await since(() => walker.use(2058, 'Open', { quiet: 6 }))).toEqual(['The gate is locked.', 'You need a key.']);
            walker.me.skills.setLevel('hitpoints', 500);
            expect(heard(await walker.talk('Mourner', ["There's nothing I can do, it's fatal."], 'Talk-to', 0))).toContain(
                "I've never even had a girlfriend.",
            );
            // He comes at them by himself
            for (let n = 0; hitpointsOf(walker.me) === 500 && n < 60 && !walker.count(Item.key); n++) {
                await time.advance(1);
            }
            for (let n = 0; !walker.count(Item.key) && n < 100; n++) {
                await time.advance(1);
            }
            expect(lines.slice(-2)).toEqual(['You search the mourner...', 'and find a key.']);
            await time.advance(3);
            expect(await since(() => walker.useOn(Item.key, 2058, 'object', { quiet: 6 }))).toEqual(['The key fits the gate.']);
            expect(walker.at.x).toBeGreaterThanOrEqual(2552);
            expect(await since(() => walker.use(2064, 'Search', { quiet: 6 }))).toEqual([
                'You search the crate...',
                "and find Elena's distillator.",
            ]);
            expect([stage(), walker.count(Item.distillator)]).toEqual([Stage.hasDistillator, 1]);
            expect(await since(() => walker.use(2064, 'Search', { quiet: 6 }))).toEqual(['You search the crate...', "It's empty."]);
        },
        PLAY,
    );

    it(
        'goes back over the ladder, and has three vials and a sample of Elena',
        async () => {
            await put(2555, 3266);
            await walker.talk('Kilron', ['Yes I do.'], 'Talk-to', 7);
            expect(walker.at).toMatchObject({ x: 2559, y: 3267 });
            await put(2592, 3336);
            const tested = heard(await walker.talk('Elena', [], 'Talk-to', 5));
            expect(tested).toContain("You're not kidding, I can smell it from here!");
            expect(tested).toContain("Just don't get into any fights");
            expect(stage()).toBe(Stage.gaveDistillator);
            expect([Item.ethenea, Item.honey, Item.broline, Item.sample, Item.distillator].map(item => walker.count(item))).toEqual([
                1, 1, 1, 1, 0,
            ]);
            await put(2560, 3266);
            expect(heard(await walker.talk('Omart'))).toContain("I'm afraid it's too risky to use the ladder again");
        },
        PLAY,
    );

    it(
        'loses the sample to the chemist by a loose word, has another of Elena, and gives each errand boy his vial',
        async () => {
            await put(2934, 3211);
            const loose = heard(
                await walker.talk('Chemist', ["It's ok, I'm Elena's friend.", 'I need some more touch paper for this plague sample.']),
            );
            expect(loose).toContain('A plague sample should be confined to a lab!');
            expect(walker.count(Item.sample)).toBe(0);
            expect(heard(await walker.talk('Chemist'))).toContain("we're just closing now.");
            await put(2592, 3336);
            await walker.talk('Elena', ["I'm afraid I've lost some of the stuff that you gave me..."]);
            expect([Item.ethenea, Item.honey, Item.broline, Item.sample].map(item => walker.count(item))).toEqual([1, 1, 1, 1]);
            await put(2934, 3211);
            const kept = heard(
                await walker.talk('Chemist', ["It's ok, I'm Elena's friend.", 'I just need some touch paper for a guy called Guidor.']),
            );
            expect(kept).toContain("One's a painter, one's a gambler, and one's a drunk.");
            expect([stage(), walker.count(Item.paper)]).toEqual([Stage.hasTouchPaper, 1]);

            await put(2928, 3220);
            // The wrong one first, to see it gone
            expect(heard(await walker.talk('Hops', ['You give him the vial of ethenea...']))).toContain(
                "I'm a regular at the Dancing Donkey Inn",
            );
            expect(heard(await walker.talk('Hops'))).toContain("I'll meet you at the Dancing Donkey Inn.");
            expect(heard(await walker.talk('Chancy', ['You give him the vial of ethenea...']))).toContain(
                "You can't give him what you don't have.",
            );
            expect(heard(await walker.talk('Chancy', ['You give him the vial of liquid honey...']))).toContain('Be lucky!');
            expect([Item.ethenea, Item.honey, Item.broline].map(item => walker.count(item))).toEqual([0, 0, 1]);
        },
        PLAY,
    );

    it(
        "is searched at Varrock's gate, and has back of the errand boys what they had no use for",
        async () => {
            await put(3261, 3405);
            const searched = await since(async () => {
                expect(heard(await walker.use('Gate', 'Open', { near: { x: 3264, y: 3405 }, quiet: 6 }))).toContain('You may now pass.');
            });
            expect(searched).toEqual(['The guard searches you.', 'He takes the vial of sulphuric broline from you.']);
            expect(walker.at.x).toBeGreaterThanOrEqual(3264);
            expect([walker.count(Item.sample), walker.count(Item.paper)]).toEqual([1, 1]);

            await put(3270, 3390);
            expect(heard(await walker.talk('Hops'))).toContain("But I'd be lying.");
            expect(await since(() => walker.talk('Hops').catch(() => []))).toContain("He isn't in a fit state to talk.");
            await walker.talk('Chancy', [], 'Talk-to', 5);
            expect(walker.count(Item.honey)).toBe(1);

            // The other two by the right hands
            questAt(walker.me, 'rs:biohazard', Stage.hasTouchPaper);
            give(Item.ethenea, Item.broline);
            await put(2928, 3220);
            await walker.talk('Hops', ['You give him the vial of sulphuric broline...']);
            await walker.talk('Da Vinci', ['You give him the vial of ethenea...']);
            await put(3270, 3390);
            expect(heard(await walker.talk('Hops', [], 'Talk-to', 5))).toContain("Here's your vial anyway.");
            expect(heard(await walker.talk('Da Vinci'))).toContain("it's always sunny in RuneScape.");
            expect([Item.ethenea, Item.honey, Item.broline].map(item => walker.count(item))).toEqual([1, 1, 1]);
        },
        PLAY,
    );

    it(
        'comes to Guidor as a priest, and hears that there is no plague',
        async () => {
            const BEDROOM = { near: { x: 3282, y: 3382 } };
            await put(3281, 3382);
            expect(heard(await walker.talk("Guidor's wife"))).toContain('If only I could get him to see a priest!');
            expect(heard(await walker.use('Door', 'Open', BEDROOM))).toContain('A priest? Hmmm...');
            give(Item.priestTop, Item.priestSkirt);
            await wears(Item.priestTop);
            await walker.use('Door', 'Open', BEDROOM);
            expect(walker.at.x).toBeLessThanOrEqual(3282);
            await wears(Item.priestSkirt);
            expect(heard(await walker.talk("Guidor's wife"))).toContain('Perhaps you could read him his final rites?');
            await walker.use('Door', 'Open', BEDROOM);
            expect(walker.at.x).toBeGreaterThanOrEqual(3283);
            const truth = heard(
                await walker.talk('Guidor', [
                    "I've come to ask your assistance in stopping a plague.",
                    "I've been sent by your old pupil Elena.",
                    "That's why Elena wanted you to do it.",
                ]),
            );
            expect(truth).toContain('There is no Plague!');
            expect(stage()).toBe(Stage.knowsTheTruth);
            expect([Item.ethenea, Item.honey, Item.broline, Item.sample, Item.paper].map(item => walker.count(item))).toEqual([
                0, 0, 0, 0, 0,
            ]);
            await walker.use('Door', 'Open', BEDROOM);
            expect(walker.at.x).toBeLessThanOrEqual(3282);
        },
        PLAY,
    );

    it(
        'tells Elena, and hears the king out; then the great doors and his camp are open',
        async () => {
            await put(2592, 3336);
            expect(heard(await walker.talk('Elena'))).toContain('You need to see the King of East Ardougne!');
            await put(2577, 3293, 1);
            expect(heard(await walker.talk('King Lathas', ["Well I've wasted enough of my time here."]))).toContain(
                'No time is ever wasted',
            );
            expect(isDone(walker.me)).toBe(false);
            const stolen = walker.me.skills.get('thieving').exp;
            expect(heard(await walker.talk('King Lathas', ["I don't understand..."]))).toContain('He was my brother.');
            expect(isDone(walker.me)).toBe(true);
            expect(walker.me.skills.get('thieving').exp - stolen).toBe(1250);
            expect(heard(await walker.screen())).toContain('1250 Thieving XP');
            await walker.closeScreen();

            await put(2560, 3300);
            await walker.use(8739, 'Open');
            expect(walker.at.x).toBe(2556);
            await walker.use(8738, 'Open');
            expect(walker.at.x).toBe(2559);
            await put(2517, 3354);
            await walker.use(2039, 'Open');
            expect(walker.at.y).toBeGreaterThanOrEqual(3357);
        },
        PLAY,
    );
});
