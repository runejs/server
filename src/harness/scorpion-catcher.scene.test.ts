import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/**
 * Scorpion Catcher by clicks, on foot within each place: Thormac's tower, a seer's mirror, the old wall under Taverley, Peksa, the Barbarian
 * Outpost and the Monastery, and a staff made better afterwards. What must be so is plans/server/review/scorpion-catcher-should-be-so.md, made
 * from the sources before the quest was built.
 */
describe('Scorpion Catcher', () => {
    const VARP = 76;
    const PLAY = 1_200_000;
    const SCROLL = 277;
    const STAFF_WINDOW = 332;
    const MUD = 103;
    const CAGE = {
        empty: 'rs:scorpion_cage',
        first: 'rs:scorpion_cage:457',
        two: 'rs:scorpion_cage:458',
        full: 'rs:scorpion_cage:463',
    } as const;
    /** Where each part of the way begins; from there on it is walked. */
    const Place = {
        tower: { x: 2703, y: 3398, level: 0 },
        towerTop: { x: 2701, y: 3405, level: 3 },
        seers: { x: 2710, y: 3478, level: 0 },
        underTaverley: { x: 2874, y: 9811, level: 0 },
        barbarians: { x: 3080, y: 3426, level: 0 },
        outpost: { x: 2542, y: 3569, level: 0 },
        monastery: { x: 3052, y: 3486, level: 0 },
    } as const;
    const WALL = { x: 2875, y: 9799 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];

    const stage = async () => (await player.varp(VARP)).value;
    const whole = () => walker.me.skills.setHitpoints(99);
    const goesTo = async (place: keyof typeof Place) => {
        const { x, y, level } = Place[place];
        walker.me.teleport(new Position(x, y, level));
        await walker.step(4);
    };
    const heard = (line: string): number => ticksOf(journal, 'line', line).length;
    const catches = async (cage: string, next: string) => {
        journal.splice(0);
        await walker.useOn(cage, 'Kharid Scorpion', 'npc');
        expect(heard('You catch a scorpion!')).toBe(1);
        expect([walker.count(cage), walker.count(next)]).toEqual([0, 1]);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 76, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: Place.tower,
            skills: { attack: 60, strength: 60, defence: 60, hitpoints: 99, prayer: 31 },
            quests: { 'rs:alfred_grimhands_barcrawl': 'complete' },
            settings: { runEnabled: true, autoRetaliateEnabled: false },
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
        // Taverley's spiders are not what is tried here
        scene.world.tickComplete.subscribe(whole);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'begins at the top of the tower, with a cage given in the middle of the talk',
        async () => {
            await walker.climb('Climb-up', { x: 2701, y: 3408 });
            await walker.climb('Climb-up', { x: 2704, y: 3403 });
            await walker.climb('Climb-up', { x: 2699, y: 3405 });
            journal.splice(0);
            // He goes on five ticks after the cage, before the talk is taken for over
            const said = await walker.talk('Thormac', [
                'What do you need assistance with?',
                'So how would I go about catching them then?',
                "What's in it for me?",
                'Ok, I will do it then.',
            ]);
            expect(said.join(' ')).toContain('Ok, I will do it then.');
            expect(heard('Thormac gives you a cage.')).toBe(1);
            expect([await stage(), walker.count(CAGE.empty)]).toEqual([1, 1]);
        },
        PLAY,
    );

    it(
        'has the wall under Taverley a wall, until a seer has looked into his mirror',
        async () => {
            await goesTo('underTaverley');
            journal.splice(0);
            await walker.use('Old wall', 'Search', { near: WALL });
            expect(heard('Looks like a wall...')).toBe(1);

            await goesTo('seers');
            journal.splice(0);
            const said = [
                ...(await walker.talk('Seer', ['Your friend Thormac sent me to speak to you.'])),
                ...(await walker.outcome([], 14)),
            ];
            expect(said.join(' ')).toContain("I'll try and get you some information on the others.");
            const [produces] = ticksOf(journal, 'line', 'The seer produces a small mirror');
            expect(ticksOf(journal, 'line', 'The seer ')).toEqual([produces, produces + 4, produces + 8]);
            expect(await stage()).toBe(2);
        },
        PLAY,
    );

    it(
        'has the first behind it, who stings the bare hand',
        async () => {
            await goesTo('underTaverley');
            journal.splice(0);
            await walker.use('Old wall', 'Search', { near: WALL });
            expect(heard("You've found a secret door")).toBe(1);
            // On the room's side of it: the wall is the south of its tile
            expect([walker.at.x, walker.at.y]).toEqual([WALL.x, WALL.y - 1]);
            await walker.useNpc('Kharid Scorpion', 'Pick-up');
            expect(heard('The scorpion stings you!')).toBe(1);
            expect(ticksOf(journal, 'hurt', 3)).toHaveLength(1);
            await catches(CAGE.empty, CAGE.first);
            await walker.use('Old wall', 'Search', { near: WALL });
            expect([walker.at.x, walker.at.y]).toEqual([WALL.x, WALL.y]);
        },
        PLAY,
    );

    it(
        'has the seer tell of the other two, and Peksa of his brother',
        async () => {
            await goesTo('seers');
            expect((await walker.talk('Seer')).join(' ')).toContain('some sort of brown clothing lying on a table.');
            expect(await stage()).toBe(3);
            await goesTo('barbarians');
            const said = await walker.talk('Peksa', ["I've heard you have a small scorpion in your possession."]);
            expect(said.join(' ')).toContain('Well, actually I hid it in his bed so it would nip him.');
        },
        PLAY,
    );

    it(
        'has the second in the Barbarian Outpost, and the third upstairs in the Monastery',
        async () => {
            await goesTo('outpost');
            // Into the hut he runs about in
            await walker.go(2552, 3569, 0);
            await catches(CAGE.first, CAGE.two);

            await goesTo('monastery');
            await walker.talk('Abbot Langley', ['How do I get further into the monastery?', 'Well can I join your order?']);
            await walker.climb('Climb-up', { x: 3057, y: 3483 });
            // Through the door of the room he is in, to a tile clear of the benches
            await walker.go(3058, 3487, 0);
            await catches(CAGE.two, CAGE.full);
        },
        PLAY,
    );

    it(
        'ends with all three home: the scroll, 6625 of Strength and a point',
        async () => {
            const { strength } = walker.me.skills;
            const [before, points] = [strength.exp, walker.me.getQuestPoints()];
            await goesTo('towerTop');
            journal.splice(0);
            const said = await walker.talk('Thormac');
            expect(said.join(' ')).toContain('Aha, my little scorpions home at last!');
            expect([await stage(), walker.count(CAGE.full)]).toEqual([6, 0]);
            expect([strength.exp - before, walker.me.getQuestPoints() - points]).toEqual([6625, 1]);
            expect(ticksOf(journal, 'opens', SCROLL)).toHaveLength(1);
            await walker.closeScreen();
            // And the levels of Strength it brought
            await walker.outcome([], 3);
        },
        PLAY,
    );

    it(
        'has him enchant a staff, mud too, for 40,000 coins',
        async () => {
            const asks = async () => {
                await walker.talk('Thormac', ["You said you'd enchant my battlestaff for me."]);
                await walker.window();
            };
            await asks();
            journal.splice(0);
            await walker.press(STAFF_WINDOW, MUD);
            expect(heard("You don't have a Mud Battlestaff.")).toBe(1);
            await walker.closeScreen();

            walker.me.giveItem('rs:mud_battlestaff');
            walker.me.giveItem({ itemId: gameId('rs:coins'), amount: 40_001 });
            await asks();
            await walker.press(STAFF_WINDOW, MUD);
            expect(heard('Thormac enchants your Mud Battlestaff.')).toBe(1);
            expect(['rs:mud_battlestaff', 'rs:mystic_mud_staff', 'rs:coins'].map(key => walker.count(key))).toEqual([0, 1, 1]);
        },
        PLAY,
    );
});
