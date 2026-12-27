import { gameId } from '@engine/config/item-keys';
import { SeededRandomSource } from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import { turnClock } from '@engine/world/actor/tick-queue';
import { Position } from '@engine/world/position';
import { catOf, kindOfNpc } from '@plugins/npcs/cats/kinds';
import { lifeOf } from '@plugins/npcs/cats/life';
import { followerOf } from '@plugins/npcs/followers/followers';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { dialogueLine, talkUntil } from './talk';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/**
 * A kitten out of the pack, in the client: followed about, stroked, fed, played with, set on a rat and grown up, against what is recorded of one
 * (OSRS 3213, 3216, 3219), the film of 3 December 2006 and Jagex's Pet Guide.
 */
describe('a kitten of one’s own', () => {
    const PLAY = 1_200_000;
    const KITTEN = 'rs:pet_kitten';
    const HOME = { x: 3222, y: 3218 };
    const Seq = { ROLLS_OVER: 318, POUNCES: 319 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];
    const cries: { tick: number; words: string }[] = [];
    const moves: { tick: number; id: number }[] = [];

    const heard = (line: string): number => ticksOf(journal, 'line', line).length;
    const cat = (): Npc => followerOf(walker.me)!;
    /** The tick as the journal counts it. */
    const now = (): number => walker.me.tickQueue.currentTick + (turnClock.inProgress ? 0 : 1);
    /** Writes down what the cat at heel says and does from now on. */
    const listens = (): void => {
        const npc = cat();
        cries.splice(0);
        moves.splice(0);
        const { say, playAnimation } = npc;
        npc.say = words => {
            cries.push({ tick: now(), words });
            say.call(npc, words);
        };
        npc.playAnimation = movement => {
            moves.push({ tick: now(), id: typeof movement === 'number' ? movement : (movement?.id ?? -1) });
            playAnimation.call(npc, movement);
        };
    };
    const interacts = (choice: string, ...more: string[]) => walker.useNpc('Kitten', 'Interact-with', { choices: [choice, ...more] });

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1555 });
        scene.placePlayer({
            at: HOME,
            inventory: [
                KITTEN,
                'rs:pet_kitten:1556',
                'rs:bucket_of_milk',
                'rs:raw_trout',
                'rs:ball_of_wool',
                'rs:wool',
                'rs:seasoned_sardine',
            ].map(gameId),
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is let out of the pack, one at a time, and follows',
        async () => {
            await walker.item(KITTEN, 'Drop');
            await time.advance(3);
            expect(kindOfNpc(cat().key)).toMatchObject({ age: 'kitten', item: KITTEN });
            expect(walker.count(KITTEN)).toBe(0);
            await walker.item('rs:pet_kitten:1556', 'Drop');
            await time.advance(2);
            expect([heard('You already have a follower.'), walker.count('rs:pet_kitten:1556')]).toEqual([1, 1]);
            await walker.go(HOME.x + 6, HOME.y);
            await time.advance(3);
            expect(cat().position.distanceBetween(walker.me.position)).toBeLessThan(3);
        },
        PLAY,
    );

    it(
        'is beside its player again after a teleport and on another floor, and never twice',
        async () => {
            for (const place of [new Position(3208, 3220, 2), new Position(3164, 3486, 0), new Position(HOME.x, HOME.y, 0)]) {
                walker.me.teleport(place);
                await time.advance(5);
                expect(cat().position.level).toBe(place.level);
                expect(cat().position.distanceBetween(walker.me.position)).toBeLessThan(3);
                const kittens = scene.world.findNearbyNpcs(walker.me.position, 31).filter(({ key }) => key === cat().key);
                expect(kittens).toHaveLength(1);
                // And stays there, while they stand: it does not go back for where they came from
                await time.advance(12);
                expect(cat().position.distanceBetween(walker.me.position)).toBeLessThan(3);
            }
        },
        PLAY,
    );

    it(
        'rolls over for a stroke, laps milk, takes any fish by its name and none that is spiced, and plays with wool',
        async () => {
            listens();
            journal.splice(0);
            await interacts('Stroke.');
            const [stroked] = ticksOf(journal, 'line', 'You softly stroke your cat.');
            expect(moves).toContainEqual({ tick: stroked, id: Seq.ROLLS_OVER });
            expect(cries).toContainEqual({ tick: stroked + 3, words: 'Purr...purr...' });
            expect(lifeOf(walker.me).lonely).toBe(28);

            lifeOf(walker.me).hunger = 9;
            await walker.useOn('rs:bucket_of_milk', 'Kitten', 'npc');
            expect([heard('The kitten laps up the milk.'), walker.count('rs:bucket'), lifeOf(walker.me).hunger]).toEqual([1, 1, 0]);
            lifeOf(walker.me).hunger = 9;
            await walker.useOn('rs:raw_trout', 'Kitten', 'npc');
            expect([heard('The kitten gobbles up the raw trout.'), lifeOf(walker.me).hunger]).toEqual([1, 0]);
            await walker.useOn('rs:seasoned_sardine', 'Kitten', 'npc');
            expect(walker.count('rs:seasoned_sardine')).toBe(1);

            await walker.useOn('rs:ball_of_wool', 'Kitten', 'npc');
            expect([walker.count('rs:ball_of_wool'), lifeOf(walker.me).lonely]).toEqual([1, 6]);
            await walker.useOn('rs:wool', 'Kitten', 'npc');
            expect(walker.count('rs:wool')).toBe(0);
        },
        PLAY,
    );

    it(
        'goes for a rat as recorded, and gets it or does not',
        async () => {
            journal.splice(0);
            await interacts('Chase-Vermin.');
            expect(heard("There aren't any vermin around.")).toBe(1);

            for (const isCaught of [false, true]) {
                const rat = await scene.world.spawnNpc('rs:rat', new Position(walker.at.x + 3, walker.at.y, 0), 'SOUTH', 0, null, {
                    respawn: false,
                });
                await time.advance(1);
                listens();
                journal.splice(0);
                const dice = jest.spyOn(SeededRandomSource.prototype, 'next').mockReturnValue(isCaught ? 0 : 0.95);
                await interacts('Chase-Vermin.');
                await time.advance(6);
                dice.mockRestore();
                const cried = cries.find(({ words }) => words === 'Meeeeeoooowww!')!.tick;
                expect(moves).toContainEqual({ tick: cried + 1, id: Seq.POUNCES });
                if (isCaught) {
                    expect(cries).toContainEqual({ tick: cried + 6, words: 'MeeeoooooW!' });
                    expect([rat.exists, lifeOf(walker.me).rats]).toEqual([false, 1]);
                } else {
                    expect(ticksOf(journal, 'line', 'The rat manages to get away!')).toEqual([cried + 3]);
                    expect(rat.exists).toBe(true);
                    rat.despawn();
                }
            }
        },
        PLAY,
    );

    it(
        'breaks a clockwork mouse, which is no rat',
        async () => {
            const mouse = await scene.world.spawnNpc('rs:toy_mouse', new Position(walker.at.x + 3, walker.at.y, 0), 'SOUTH', 0, null, {
                respawn: false,
            });
            await time.advance(1);
            listens();
            const before = lifeOf(walker.me).rats;
            const dice = jest.spyOn(SeededRandomSource.prototype, 'next').mockReturnValue(0);
            await interacts('Chase-Vermin.');
            await time.advance(6);
            dice.mockRestore();
            expect([mouse.exists, lifeOf(walker.me).rats]).toEqual([false, before]);
            expect(cries.map(({ words }) => words)).toContain('MeeeoooooW!');
        },
        PLAY,
    );

    it(
        'is there again after a logout, and is hungry, grows up and is taken up again',
        async () => {
            await scene.relog(time);
            await time.advance(4);
            expect(catOf(walker.me)).toMatchObject({ age: 'kitten' });
            listens();
            journal = keepJournal(walker.me);
            Object.assign(lifeOf(walker.me), { hunger: 15, lonely: 0, growth: 50 });
            const isCried = (): boolean => cries.some(({ words }) => words === 'Miaow!');
            for (let tick = 0; tick < 155 && !isCried(); tick++) {
                await time.advance(1);
            }
            expect(isCried()).toBe(true);
            const cried = cries.find(({ words }) => words === 'Miaow!')!.tick;
            await talkUntil(player, time, interfaces => dialogueLine(interfaces, "I think it's hungry!") !== undefined, [], 6);
            // Said two ticks after the cry (recorded)
            expect(ticksOf(journal, 'opens').at(-1)! - cried).toBe(2);
            await walker.outcome();

            Object.assign(lifeOf(walker.me), { hunger: 0, growth: 119 });
            await time.advance(155);
            expect(kindOfNpc(cat().key)).toMatchObject({ age: 'cat', item: 'rs:pet_cat' });
            await walker.outcome();
            journal.splice(0);
            await walker.useNpc('Cat', 'Pick-up');
            // One reaches down for it, and is heard in the same tick (OSRS 3219, t13085)
            expect(ticksOf(journal, 'sound', 2582)).toEqual(ticksOf(journal, 'gesture', 827));
            expect(ticksOf(journal, 'gesture', 827)).toHaveLength(1);
            expect([followerOf(walker.me), walker.count('rs:pet_cat')]).toEqual([undefined, 1]);
        },
        PLAY,
    );

    it(
        'is lonely, says so, and in the end goes without a word',
        async () => {
            walker.me.giveItem('rs:pet_kitten:1557');
            await walker.item('rs:pet_kitten:1557', 'Drop');
            await time.advance(3);
            listens();
            journal.splice(0);
            Object.assign(lifeOf(walker.me), { growth: 50, hunger: 0, lonely: 39 });
            await talkUntil(
                player,
                time,
                interfaces => dialogueLine(interfaces, 'I think it wants some attention.') !== undefined,
                [],
                170,
            );
            const { tick: cried } = cries.find(({ words }) => words === 'Purr...')!;
            // A tick later than of its hunger (OSRS 3219, t15728 to t15731)
            expect(ticksOf(journal, 'opens').at(-1)! - cried).toBe(3);
            await walker.outcome();

            cries.splice(0);
            Object.assign(lifeOf(walker.me), { hunger: 0, lonely: 49 });
            for (let tick = 0; tick < 200 && followerOf(walker.me); tick++) {
                await time.advance(1);
            }
            expect([heard('Your kitten got lonely and ran off.'), !!followerOf(walker.me), cries]).toEqual([1, false, []]);
        },
        PLAY,
    );

    it(
        'runs away for good when it is chased off, and when it is left hungry',
        async () => {
            await walker.item('rs:pet_kitten:1556', 'Drop');
            await time.advance(3);
            await interacts('Shoo-away.', "No I'm not.");
            expect([heard('You choose not to shoo away the cat.'), !!cat()]).toEqual([1, true]);
            // A kitten's life: the grown cat of before is in the pack, and nobody but a scene has both
            Object.assign(lifeOf(walker.me), { growth: 50, hunger: 19, lonely: 0 });
            // Its clock stands while a box is open
            for (let tick = 0; tick < 200 && followerOf(walker.me); tick++) {
                await time.advance(1);
            }
            expect([heard('Your kitten has run away to look for food.'), !!followerOf(walker.me)]).toEqual([1, false]);

            await walker.item('rs:pet_cat', 'Drop');
            await time.advance(3);
            const chased = cat();
            const index = chased.worldIndex;
            /** After each tick: whether the line has come, how far off it is, and whether it is gone. */
            const flees: { told: boolean; off: number; gone: boolean }[] = [];
            const { advance } = time;
            time.advance = async (...args) => {
                const seen = await advance.apply(time, args);
                const { x, y } = walker.me.position;
                const off = Math.max(Math.abs(chased.position.x - x), Math.abs(chased.position.y - y));
                // As the client has it: the server takes it away between two ticks, and tells of it in the later one
                const isSeen = (await player.look(15)).entities.some(({ ref }) => ref === `npc:${index}`);
                flees.push({ told: heard('The cat has run away.') > 0, off, gone: !isSeen });
                return seen;
            };
            await walker.useNpc('Cat', 'Interact-with', { choices: ['Shoo-away.', 'Yes I am.'], quiet: 6 });
            time.advance = advance;
            // It runs two steps from them and is gone four ticks after the line (OSRS 3219, t24008 to t24012)
            const told = flees.findIndex(each => each.told);
            expect(flees.findIndex(({ gone }) => gone) - told).toBe(4);
            expect(flees[told + 2].off).toBeGreaterThan(flees[told].off);
            // Heard with the line (OSRS 3219, t24008)
            expect(ticksOf(journal, 'sound', 339).at(-1)).toBe(ticksOf(journal, 'line', 'The cat has run away.')[0]);
            expect([heard('The cat has run away.'), !!followerOf(walker.me)]).toEqual([1, false]);
        },
        PLAY,
    );
});
