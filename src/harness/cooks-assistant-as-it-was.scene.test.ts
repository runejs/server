import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { Scene } from './scene';
import { type Heard, listen } from './util/listen';
import { Walker } from './util/walker/walker';

/**
 * Cook's Assistant as three films of 2007 show it between its beginning and its end, all of it on foot: doMzNSoNalU (29 January), 3rCFcqSzc_s
 * (9 April) and Z02cqg2L0nM (29 July), with tip.it's walkthrough of 19 March 2006 and the RuneScape wiki of 9 November 2006 for the places.
 */
describe("Cook's Assistant, as it was", () => {
    const QUEST = 'rs:cooks_assistant';
    const NOTHING_BROUGHT = [
        'Cook How are you getting on with finding the ingredients?',
        "Harness I haven't got any of them yet, I'm still looking.",
        "Cook Please get the ingredients quickly. I'm running out of time! The Duke will throw me into the streets!",
        'You still need to get: A bucket of milk. A pot of flour. An egg.',
        "I'll get right on it. | Can you remind me how to find these things again?",
    ];
    /** Falador's yard of chickens, south of the town. */
    const SOUTH_OF_FALADOR = new Position(3016, 3293, 0);
    const PORT_SARIMS_FOOD_SHOP = new Position(3014, 3206, 0);

    let scene: Scene;
    let walker: Walker;
    let heard: Heard[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 41, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        // Somebody new, with the price of a pot and a bucket, and something to cook
        scene.placePlayer({
            at: { x: 3222, y: 3222 },
            inventory: [
                { itemId: gameId('rs:coins'), amount: 40 },
                { itemId: gameId('rs:raw_shrimp'), amount: 1 },
            ],
            settings: { runEnabled: true },
        });
        const { player, time } = await scene.begin();
        heard = listen(time);
        walker = new Walker(scene, player, time);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is asked for a cake in words that are not those it is then said in, and what is wrong', async () => {
        await walker.go(3209, 3214, 1);
        const said = await walker.talk('Cook', [
            "You don't look very happy.",
            "What's wrong?",
            "I'm always happy to help a cook in distress.",
            'Actually, I know where to find this stuff.',
        ]);
        expect(said.slice(0, 2)).toEqual([
            'Cook What am I to do?',
            "What's wrong? | Can you make me a cake? | You don't look very happy. | Nice hat!",
        ]);
        expect(said).toContain(
            "Cook Oh dear, oh dear, oh dear, I'm in a terrible terrible mess! It's the Duke's birthday today, and I should be making him a lovely big birthday cake.",
        );
        const [asked, answered] = [
            "I'm always happy to help a cook in distress. | I can't right now, Maybe later.",
            "Harness Yes, I'll help you.",
        ];
        expect(said.slice(said.indexOf(asked)).slice(0, 2)).toEqual([asked, answered]);
        expect(said).toContain(
            'Where do I find some flour? | How about milk? | And eggs? Where are they found? | Actually, I know where to find this stuff.',
        );
        expect(walker.me.getQuest(QUEST).progress).toBe(50);
    }, 180_000);

    it('hears what is still to get, coming back with nothing', async () => {
        expect(await walker.talk('Cook', ["I'll get right on it."])).toEqual([...NOTHING_BROUGHT, "Harness I'll get right on it."]);
    }, 120_000);

    it("may not cook on the Cook's range yet", async () => {
        const said = await walker.useOn('rs:raw_shrimp', /range/i, 'object');
        expect(said).toHaveLength(1);
        expect(said[0]).toMatch(/^Cook Hey! Who said you could use that\?$/);
        expect(walker.count('rs:raw_shrimp')).toBe(1);
    }, 120_000);

    it('gets pot and bucket at the general store, and another bucket and the eggs among the chickens', async () => {
        await walker.go(3212, 3246, 1);
        await walker.buy(/^Shop/, 'rs:pot');
        await walker.buy(/^Shop/, 'rs:bucket');
        await walker.go(3228, 3297, 1);
        await walker.take('rs:bucket');
        expect(walker.count('rs:bucket')).toBe(2);
        await walker.take('rs:egg');
        await walker.take('rs:egg');
        // Both are gone, and they come again
        await walker.take('rs:egg');
        expect(walker.count('rs:egg')).toBe(3);
    }, 240_000);

    it('milks a dairy cow, and has grain ground at the mill', async () => {
        await walker.go(3254, 3273, 1);
        await walker.use('Dairy Cow', 'Milk');
        expect(walker.chat).toContain('You milk the cow.');
        await walker.go(3161, 3299, 1);
        await walker.use('Wheat', 'Pick');
        await walker.go(3165, 3307);
        await walker.climb('Climb-up', { x: 3164, y: 3307 });
        await walker.climb('Climb-up', { x: 3164, y: 3307 });
        await walker.useOn('rs:grain', 'Hopper', 'object');
        heard.splice(0);
        await walker.use('Hopper controls', 'Operate');
        // The lever, the millstones and the lever again in one moment: lBk4UFWyPFU (25 February 2013), 2:52.96
        const mill = heard.splice(0).filter(({ id }) => id === 2400 || id === 2579);
        expect(mill.map(({ id }) => id)).toEqual([2400, 2579, 2400]);
        expect(new Set(mill.map(({ tick }) => tick)).size).toBe(1);
        await walker.climb('Climb-down', { x: 3164, y: 3307 });
        await walker.climb('Climb-down', { x: 3164, y: 3307 });
        await walker.use(/flour bin/i, 'Empty');
        const told = [
            'You pick some grain.',
            'You put the grain in the hopper.',
            'You operate the hopper. The grain slides down the chute.',
            'You fill a pot with the last of the flour in the bin.',
        ];
        expect(walker.chat.filter(line => told.includes(line))).toEqual(told);
        expect(walker.count('rs:pot_of_flour')).toBe(1);
    }, 300_000);

    it('gives one thing after the other, and has saved the Cook', async () => {
        await walker.go(3209, 3214, 1);
        const points = walker.me.getQuestPoints();
        const learnt = walker.me.skills.cooking.exp;
        expect(await walker.talk('Cook')).toEqual([
            'Cook How are you getting on with finding the ingredients?',
            "Harness Here's a bucket of milk.",
            "Harness Here's a pot of flour.",
            "Harness Here's a fresh egg.",
            "Cook You've brought me everything I need! I am saved! Thank you!",
            "Harness So do I get to go to the Duke's Party?",
            "Cook I'm afraid not, only the big cheeses get to dine with the Duke.",
            "Harness Well, maybe one day I'll be important enough to sit on the Duke's table.",
            "Cook Maybe, but I won't be holding my breath.",
        ]);
        expect(await walker.screen()).toEqual(expect.arrayContaining(["You have completed the Cook's Assistant Quest!", '300 Cooking XP']));
        expect([walker.me.getQuestPoints() - points, walker.me.skills.cooking.exp - learnt]).toEqual([1, 300]);
    }, 240_000);

    it("cooks on the Cook's range from then on", async () => {
        await walker.closeScreen();
        await walker.outcome();
        await walker.useOn('rs:raw_shrimp', /range/i, 'object', { quiet: 6 });
        expect(walker.count('rs:raw_shrimp')).toBe(0);
    }, 120_000);

    it('finds eggs south of Falador too, and flour in the food shop of Port Sarim', async () => {
        walker.me.teleport(SOUTH_OF_FALADOR);
        await walker.step(3);
        const eggs = walker.count('rs:egg');
        await walker.take('rs:egg');
        expect(walker.count('rs:egg')).toBe(eggs + 1);
        walker.me.teleport(PORT_SARIMS_FOOD_SHOP);
        await walker.step(3);
        await walker.buy('Wydin', 'rs:pot_of_flour');
        expect(walker.count('rs:pot_of_flour')).toBe(1);
    }, 240_000);
});
