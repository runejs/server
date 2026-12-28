import { soundId } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { Item, OFFERINGS, ORBS, QUEST_ID, Stage, hasOfferedAll, stageOf } from '@plugins/quests/underground-pass/stages';
import { WHISPERS } from '@plugins/quests/underground-pass/voices';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { questAt } from './util/quest-at';
import { SentToPlayer } from './util/sent';
import { told } from './util/told';
import { Walker } from './util/walker/walker';

/** Underground Pass from the bottom of the first well to the great doors, by clicks and on foot, their Agility and Thieving far above anybody's. */
describe('Underground Pass, the second cave', () => {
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
    const since = async (act: () => Promise<unknown>): Promise<string[]> => {
        const before = lines.length;
        await act();
        // Whatever Iban whispers meanwhile is by the dice
        return lines.slice(before).filter(line => !WHISPERS.includes(line));
    };
    const at = (x: number, y: number, quiet = 6): { near: { x: number; y: number }; quiet: number } => ({ near: { x, y }, quiet });
    const stands = (): [number, number, number] => [walker.at.x, walker.at.y, walker.at.level];
    /** One lock in two gives way, whoever tries it. */
    const picks = async (cage: number, where: ReturnType<typeof at>, isThrough: () => boolean): Promise<string[]> =>
        since(async () => {
            for (let tries = 0; tries < 40 && !isThrough(); tries++) {
                await walker.use(cage, 'Pick-lock', where);
            }
            expect(isThrough()).toBe(true);
        });

    beforeAll(async () => {
        scene = await Scene.create({ seed: 162, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({ at: { x: 2423, y: 9660 }, skills: { hitpoints: 99, defence: 99, attack: 99, strength: 99 } });
        const begun = await scene.begin();
        ({ time } = begun);
        walker = new Walker(scene, begun.player, time);
        questAt(walker.me, QUEST_ID, Stage.downWell, { grid: [1, 1, 1], burnt: [...ORBS] });
        lines = told(walker.me);
        for (const skill of ['agility', 'thieving', 'hitpoints'] as const) {
            walker.me.skills.setLevel(skill, 900);
        }
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'climbs the well up and comes down it again, and hears a slave',
        async () => {
            expect(await since(() => walker.use(3307, 'Climb', { quiet: 4 }))).toEqual([
                'You climb up in to the pipe...',
                '...and out of the well.',
            ]);
            expect(stands()).toEqual([2418, 9674, 0]);
            await walker.use(3264, 'Climb-down', { quiet: 6 });
            expect(stands()).toEqual([2423, 9660, 0]);
            await walker.go(2391, 9656, 2);
            const mad = await since(() => walker.talk('Slave'));
            expect(mad).toContain('The man seems to be in a weak state of mind.');
        },
        PLAY,
    );

    it(
        'picks the lock of a cage and digs out of the back of it, there and back',
        async () => {
            await walker.go(2393, 9656, 1);
            expect(await since(() => walker.use(3266, 'Search', at(2393, 9655)))).toEqual([
                'You search the bars...',
                '...The cage has been locked.',
            ]);
            const picked = await picks(3266, at(2393, 9655), () => walker.at.y < 9655);
            expect(picked.slice(-3)).toEqual(['You manage to pick the lock.', 'You walk through.', 'The cage slams shut behind you.']);
            give(Item.spade);
            const sent = new SentToPlayer(walker.me, scene.world);
            expect(await since(() => walker.useOn(Item.spade, 'Mud', 'object', { quiet: 5 }))).toEqual([
                'You dig into the pile of mud...',
                "...and find it's a filled in tunnel!",
                'You push your way through the tunnel.',
            ]);
            expect(sent.sounds.filter(({ id }) => id === soundId('rs:sound/digspade'))).toHaveLength(1);
            expect(stands()).toEqual([2392, 9646, 0]);
            await walker.use(3217, 'Enter', { quiet: 4 });
            expect(stands()).toEqual([2393, 9651, 0]);
            await walker.useOn(Item.spade, 'Mud', 'object', { quiet: 5 });
        },
        PLAY,
    );

    it(
        'edges along the ledge and back, and over five narrow bridges',
        async () => {
            await walker.go(2375, 9644);
            expect(await since(() => walker.use(3238, 'Cross', at(2374, 9644)))).toEqual([
                'You put your foot on the ledge and try to edge across...',
            ]);
            expect(stands()).toEqual([2374, 9638, 0]);
            await walker.use(3238, 'Cross', at(2374, 9639));
            expect(stands()).toEqual([2375, 9644, 0]);
            await walker.use(3238, 'Cross', at(2374, 9644));
            for (const [x, y] of [
                [2380, 9634],
                [2387, 9631],
                [2392, 9627],
                [2399, 9632],
                [2406, 9637],
            ]) {
                await walker.go(x - 1, y);
                expect(await since(() => walker.use(3276, 'Cross', at(x, y)))).toEqual([
                    'You start to cross the rock bridge...',
                    '...and make it.',
                ]);
                expect(stands()).toEqual([x + 1, y, 0]);
            }
        },
        PLAY,
    );

    it(
        'has a railing of the cage of a unicorn, and its horn once a boulder has been levered onto it',
        async () => {
            await walker.go(2419, 9605, 1);
            await walker.use(3237, 'Squeeze-through', { ...at(2417, 9605), quiet: 8 });
            expect(stands()).toEqual([2412, 9605, 0]);
            expect(await since(() => walker.use(3267, 'Search', at(2398, 9605)))).toContain('You find a loose railing lying on the floor.');
            await walker.go(2396, 9593, 2);
            expect(heard(await walker.useNpc('Boulder', 'Push'))).toContain("It's too heavy to move with just my hands.");
            const x = (): number => walker.at.x;
            const levered = await since(async () => {
                expect(heard(await walker.useOn(Item.railing, 'Boulder', 'npc', { quiet: 6 }))).toContain('I heard something breaking.');
            });
            expect(levered).toEqual([
                'You use the pole as leverage...',
                '...and tip the boulder onto its side...',
                '...It tumbles down the slope...',
            ]);
            expect([stage(), x() < 2380]).toEqual([Stage.killedUnicorn, true]);
            expect(heard(await walker.use(3308, 'Search'))).toContain('All that remains is a damaged horn.');
            expect(walker.count(Item.horn)).toBe(1);
            expect(await since(() => walker.use(3308, 'Search'))).toContain('Nothing remains.');
            // Out by the pipe and in again, into the cave where it lies dead
            await walker.go(2387, 9605, 1);
            await walker.use(3237, 'Squeeze-through', { ...at(2388, 9605), quiet: 8 });
            expect(stands()).toEqual([2419, 9605, 0]);
            await walker.use(3237, 'Squeeze-through', { ...at(2417, 9605), quiet: 8 });
            expect(stands()).toEqual([2387, 9605, 0]);
            await walker.go(2376, 9610, 1);
            await walker.use('Tunnel', 'Pass-through', at(2376, 9611));
            expect(stands()).toEqual([2371, 9666, 0]);
        },
        PLAY,
    );

    it(
        'is fed by the paladins, kills them for their badges, and has the great doors open for it',
        async () => {
            for (const [x, y] of [[2406, 9719]]) {
                give(Item.plank);
                await walker.go(x - 1, y);
                await walker.useOn(Item.plank, 'Flat rock', 'object', at(x, y));
                expect(walker.at.x).toBe(x + 1);
            }
            await put(2422, 9720);
            const fed = await since(async () => {
                expect(heard(await walker.talk('Sir Jerro'))).toContain("You've done well to get this far traveller");
            });
            expect([fed, walker.count('rs:bread')]).toEqual([['The Paladin gives you some food.'], 2]);
            expect(heard(await walker.talk('Sir Jerro'))).toContain('Iban must be restless.');
            expect(heard(await walker.talk('Sir Carl'))).toContain('Evil things are abroad');
            walker.me.inventory.clear();
            give(Item.horn, 'rs:rune_scimitar');
            await walker.item('rs:rune_scimitar', 'Wield');
            for (const [who, badge] of [
                ['Sir Jerro', OFFERINGS[1]],
                ['Sir Carl', OFFERINGS[2]],
                ['Sir Harry', OFFERINGS[3]],
            ]) {
                await walker.fight(who);
                await walker.take(badge);
            }
            await put(2375, 9720);
            expect(await since(() => walker.use('Door', 'Open', at(2368, 9719)))).toEqual(['The door is locked.']);
            expect(await since(() => walker.use(3305, 'Search'))).toContain('On the side you find an old inscription,');
            expect((await walker.screen()).join(' ')).toContain('Feed me three crests of the blessed');
            await walker.closeScreen();
            for (const [n, thing] of OFFERINGS.entries()) {
                const fedTo = await since(() => walker.useOn(thing, 'Well', 'object', { quiet: 5 }));
                expect(fedTo).toContain('You hear a howl in the distance.');
                expect(fedTo.includes('You hear a click from nearby...')).toBe(n === OFFERINGS.length - 1);
            }
            expect(hasOfferedAll(walker.me)).toBe(true);
            await walker.use('Door', 'Open', at(2368, 9719));
            expect([...stands(), stage()]).toEqual([2173, 4725, 1, Stage.inCavern]);
            await walker.use('Door', 'Open', at(2174, 4724));
            expect(stands()).toEqual([2370, 9719, 0]);
        },
        PLAY,
    );

    it(
        'may go round the bridges by the swamp, whose locks want fifty Thieving',
        async () => {
            await put(2378, 9619);
            walker.me.skills.setLevel('thieving', 49);
            expect(await since(() => walker.use(3268, 'Pick-lock', at(2380, 9619)))).toEqual([
                'You need a Thieving level of 50 to pick this lock.',
            ]);
            walker.me.skills.setLevel('thieving', 50);
            await picks(3268, at(2380, 9619), () => walker.at.x > 2380);
            expect(walker.at.x).toBe(2381);
        },
        PLAY,
    );
});
