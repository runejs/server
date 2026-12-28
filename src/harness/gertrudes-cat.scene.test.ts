import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { kindOfNpc } from '@plugins/npcs/cats/kinds';
import { lifeOf } from '@plugins/npcs/cats/life';
import { followerOf } from '@plugins/npcs/followers/followers';
import { CRATES, FLUFFS } from '@plugins/quests/gertrudes-cat/fluffs';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/**
 * Gertrude's Cat by clicks, in the world with everybody in it and on foot within each place: Gertrude, her boys, Fluffs, the crates, and what comes
 * of it, a cat sold in West Ardougne. What must be so: plans/server/review/gertrudes-cat-should-be-so.md.
 */
describe("Gertrude's Cat", () => {
    const PLAY = 1_200_000;
    const VARP = 180;
    const Place = {
        gertrude: { x: 3151, y: 3413, level: 0 },
        square: { x: 3219, y: 3432, level: 0 },
        fence: { x: 3308, y: 3491, level: 0 },
        westArdougne: { x: 2476, y: 3306, level: 0 },
    } as const;
    const KITTEN = 'rs:fluffs_kitten';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];
    /** Each mew of a crate, as it is said and as it is heard. */
    const mews: { tick: number; tile: string }[] = [];
    const heardAt: typeof mews = [];
    /** Whom to watch, where they are to run to, and how far from it they were first and at their nearest. */
    const watched = new Map<string, { to: { x: number; y: number }; first?: number; nearest: number }>();
    const follows = (npc: string, to: { x: number; y: number }) => watched.set(npc, { to, nearest: Number.POSITIVE_INFINITY });
    /** How many tiles nearer they have come. */
    const nearer = (npc: string): number => {
        const { first = 0, nearest } = watched.get(npc)!;
        return first - nearest;
    };

    const heard = (line: string): number => ticksOf(journal, 'line', line).length;
    const stage = async () => (await player.varp(VARP)).value;
    const goesTo = async (place: keyof typeof Place) => {
        const { x, y, level } = Place[place];
        walker.me.teleport(new Position(x, y, level));
        await walker.step(4);
    };
    const said = async (lines: Promise<string[]>): Promise<string> => (await lines).join(' ');
    /** Seven ticks from the reaching hand to the box: a hiss, a scratch, and time to think. */
    const reachesForFluffs = () => walker.useNpc("Gertrude's cat", 'Pick-up', { quiet: 10 });
    const crate = () => CRATES[walker.me.getQuest('rs:gertrudes_cat').metadata.crate as number];
    /** How many steps it is on foot from where the player stands to beside that crate. */
    const stepsBack = (crateX: number, crateY: number): number => {
        const { position, pathfinding } = walker.me;
        const way = pathfinding.search(16).to((x, y) => Math.max(Math.abs(x - crateX), Math.abs(y - crateY)) <= 1);
        let from: { x: number; y: number } = position;
        return (way ?? [{ x: Number.POSITIVE_INFINITY, y: 0 }]).reduce((sum, to) => {
            const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
            from = to;
            return sum + steps;
        }, 0);
    };
    const searches = async () => {
        const [x, y] = crate();
        return said(walker.useNpc('Crate', 'Search', { near: { x, y }, quiet: 12 }));
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 180, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: Place.gertrude,
            skills: { hitpoints: 40 },
            inventory: ['rs:bucket_of_milk', 'rs:raw_sardine', 'rs:doogle_leaves', 'rs:raw_trout'].map(gameId),
            settings: { runEnabled: true, autoRetaliateEnabled: false },
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
        const { world } = scene;
        const { advance } = time;
        time.advance = async (...args) => {
            const seen = await advance.apply(time, args);
            for (const [key, watch] of watched) {
                const npc = world.findNpcsByKey(key).find(each => each.exists);
                if (npc) {
                    const off = Math.max(Math.abs(npc.position.x - watch.to.x), Math.abs(npc.position.y - watch.to.y));
                    watch.first ??= off;
                    watch.nearest = Math.min(watch.nearest, off);
                }
            }
            return seen;
        };
        const { playLocationSound } = world;
        world.playLocationSound = (position, instanceId, sound, ...rest) => {
            if (sound === 'rs:sound/kittens_mew') {
                heardAt.push({ tick: world.currentTick, tile: `${position.x},${position.y}` });
            }
            playLocationSound.call(world, position, instanceId, sound, ...rest);
        };
        for (const crate of world.findNpcsByKey('rs:crate')) {
            const { say } = crate;
            crate.say = words => {
                mews.push({ tick: world.currentTick, tile: `${crate.position.x},${crate.position.y}` });
                say.call(crate, words);
            };
        }
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'begins with Gertrude, and has the boys wait for a hundred coins',
        async () => {
            const asked = await said(walker.talk('Gertrude', ["What's in it for me?", 'Well, I suppose I could.']));
            expect(asked).toContain("I'm too poor to pay you anything.");
            expect(asked).toContain("They'll be out in the market place.");
            expect(await stage()).toBe(1);

            await goesTo('square');
            const poor = await said(walker.talk('Shilop', ['What will make you tell me?', "Okay then, I'll pay."]));
            expect(poor).toContain("But I'll have to get some money first.");
            expect(await stage()).toBe(1);
            walker.me.giveItem({ itemId: gameId('rs:coins'), amount: 250 });
            const paid = await said(walker.talk('Wilough', ['What will make you tell me?', "Okay then, I'll pay."]));
            expect(paid).toContain('You give the lad 100 coins.');
            expect(paid).toContain('Just beyond the Jolly Boar Inn.');
            expect([await stage(), walker.me.inventory.amount('rs:coins')]).toEqual([2, 150]);
        },
        PLAY,
    );

    it(
        'has Fluffs scratch, and want milk, and then only a sardine with doogle leaves',
        async () => {
            await goesTo('fence');
            await walker.use('Broken fence', 'Climb-over', { near: { x: 3305, y: 3493 } });
            await walker.climb('Climb-up', { x: 3310, y: 3509 });
            expect(walker.at.level).toBe(1);
            const hitpoints = walker.me.skills.hitpoints.level;
            expect(await said(reachesForFluffs())).toContain('Maybe the cat is thirsty?');
            expect(walker.me.skills.hitpoints.level).toBe(hitpoints - 3);
            await walker.useOn('rs:raw_trout', "Gertrude's cat", 'npc');
            await walker.useOn('rs:bucket_of_milk', "Gertrude's cat", 'npc');
            expect([await stage(), walker.count('rs:bucket')]).toEqual([3, 1]);
            expect(await said(reachesForFluffs())).toContain('Maybe the cat is hungry?');

            expect(await said(walker.combine('rs:doogle_leaves', 'rs:raw_sardine'))).toContain(
                'You rub the doogle leaves over the sardine.',
            );
            await walker.useOn('rs:seasoned_sardine', "Gertrude's cat", 'npc');
            expect([await stage(), walker.count('rs:seasoned_sardine')]).toEqual([4, 0]);
            const afraid = await said(reachesForFluffs());
            expect(afraid).toContain('The cat seems afraid to leave.');
            expect(afraid).toContain('In the distance you can hear kittens mewing...');
        },
        PLAY,
    );

    it(
        'has her kitten in one of six crates, which runs back there when it is put down',
        async () => {
            await walker.climb('Climb-down', { x: 3310, y: 3509 });
            const crates = scene.world.findNpcsByKey('rs:crate').map(({ position: { x, y } }) => [x, y]);
            expect(crates).toHaveLength(6);
            expect(new Set(crates.map(String))).toEqual(new Set(CRATES.map(String)));

            expect(await searches()).toContain('You find a kitten!');
            expect(walker.count(KITTEN)).toBe(1);
            // Some tiles off, to see it run
            const [crateX, crateY] = crate();
            for (const [dx, dy] of [
                [4, 0],
                [-4, 0],
                [0, 4],
                [0, -4],
                [3, 3],
                [-3, -3],
                [3, -3],
                [-3, 3],
            ]) {
                if (walker.me.pathfinding.search(12).to((x, y) => x === crateX + dx && y === crateY + dy)) {
                    await walker.go(crateX + dx, crateY + dy);
                    // Not from round a corner: it is gone after five ticks, and its first steps would bring it no nearer
                    if (stepsBack(crateX, crateY) <= 4) {
                        break;
                    }
                }
            }
            expect(stepsBack(crateX, crateY)).toBeLessThanOrEqual(4);
            follows('rs:kitten', { x: crateX, y: crateY });
            await walker.item(KITTEN, 'Drop');
            expect(await said(walker.outcome([], 14))).toContain('The kitten has run off!');
            expect([heard('You place the kitten on the floor.'), walker.count(KITTEN)]).toEqual([1, 0]);
            expect(nearer('rs:kitten')).toBeGreaterThanOrEqual(2);
            expect(await searches()).toContain('You find a kitten!');
        },
        PLAY,
    );

    it(
        'sends the two of them home, once and for this player',
        async () => {
            await walker.climb('Climb-up', { x: 3310, y: 3509 });
            const ladder = { x: 3310, y: 3509 };
            // From where she lives, four tiles off: she strolls about, up to the ladder too
            scene.world.findNpcsByKey(FLUFFS)[0].teleport(new Position(3306, 3512, 1));
            follows('rs:kitten', ladder);
            follows(FLUFFS, ladder);
            expect(await said(walker.useOn(KITTEN, "Gertrude's cat", 'npc', { quiet: 18 }))).toContain(
                'Fluffs has run off home with her offspring.',
            );
            expect([await stage(), walker.count(KITTEN)]).toEqual([5, 0]);
            // Both have run for the ladder before they are gone, but for one who stood beside it already
            const runners = ['rs:kitten', FLUFFS].map(npc => ({ npc, first: watched.get(npc)!.first, nearer: nearer(npc) }));
            expect(runners.filter(({ first, nearer: tiles }) => tiles < 1 && first !== 1)).toEqual([]);
            expect(runners.some(({ nearer: tiles }) => tiles >= 1)).toBe(true);
            expect(scene.world.findNearbyNpcs(walker.me.position, 21).filter(({ key }) => key === 'rs:kitten')).toEqual([]);
        },
        PLAY,
    );

    it(
        'ends with a kitten at heel, some food and the scroll',
        async () => {
            await goesTo('gertrude');
            const thanked = await said(walker.talk('Gertrude'));
            expect(thanked).toContain('Gertrude gives you a hug.');
            await walker.step(18);
            expect(heard('... and some food!')).toBe(1);
            expect([await stage(), walker.count('rs:chocolate_cake:0'), walker.count('rs:stew')]).toEqual([6, 1, 1]);
            expect(await walker.screen()).toContain('A bowl of stew.');
            await walker.closeScreen();
            expect(kindOfNpc(followerOf(walker.me)?.key)?.age).toBe('kitten');
            expect(await said(walker.talk('Gertrude'))).toContain('Same old, running after Shilop most of the time.');
        },
        PLAY,
    );

    it(
        'pays a hundred death runes in West Ardougne for the kitten, once it is a cat',
        async () => {
            lifeOf(walker.me).growth = 119;
            lifeOf(walker.me).hunger = 0;
            // Its clock stands while a box is open
            for (let tick = 0; tick < 200 && kindOfNpc(followerOf(walker.me)?.key)?.age === 'kitten'; tick++) {
                await time.advance(1);
            }
            await walker.outcome();
            await walker.useNpc('Cat', 'Pick-up');
            await goesTo('westArdougne');
            const { item } = kindOfNpc('rs:cat')!;
            const cat = ['rs:pet_cat', ...[1562, 1563, 1564, 1565, 1566].map(id => `rs:pet_cat:${id}`)].find(key => walker.count(key))!;
            expect([cat, item]).toEqual([expect.stringMatching(/^rs:pet_cat/), 'rs:pet_cat']);
            const deal = await said(walker.talk('Civilian', ['I have a cat that I could sell.', "Ok then, you've got a deal."]));
            expect(deal).toContain("Hand over the cat and I'll give you the runes.");
            const runes = walker.me.inventory.amount('rs:death_rune');
            await walker.useOn(cat, 'Civilian', 'npc');
            expect([walker.count(cat), walker.me.inventory.amount('rs:death_rune')]).toEqual([0, runes + 100]);

            await goesTo('gertrude');
            const more = await said(walker.talk('Gertrude', ['Yes please.']));
            expect(more).toContain('They are 100 coins each, do you want one?');
            await walker.step(4);
            expect([walker.me.inventory.amount('rs:coins'), !!followerOf(walker.me)]).toEqual([50, true]);
        },
        PLAY,
    );

    it('has each of the six crates mew by itself, seen and heard, once every 25 to 49 ticks', async () => {
        await time.advance(100);
        expect(heardAt).toEqual(mews);
        for (const [x, y] of CRATES) {
            const ticks = mews.filter(({ tile }) => tile === `${x},${y}`).map(({ tick }) => tick);
            expect(ticks.length).toBeGreaterThan(1);
            const gaps = ticks.slice(1).map((tick, nth) => tick - ticks[nth]);
            expect(gaps.filter(gap => gap < 25 || gap > 49)).toEqual([]);
        }
    }, 120_000);
});
