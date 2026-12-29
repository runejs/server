import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { meetsHim } from '@plugins/npcs/draynor/wise-old-man/acquaintance';
import { type Favour, type Receiver, favourOf } from '@plugins/npcs/draynor/wise-old-man/favours';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { type Hands, handsOf } from './util/hands';

/**
 * The Wise Old Man of Draynor Village, as plans/server/review/place-wise-old-man.md has him: met, asked, shown things, and done favours for, down to the thing under his bed; and
 * what comes of somebody who comes back without the thing, loses it, or has no room.
 */
describe('the Wise Old Man', () => {
    const HIM = 'Wise Old Man';
    const BESIDE_HIM = { x: 3089, y: 3254 };
    const UPSTAIRS = { x: 3089, y: 3253, level: 1 };
    /** On the grass before his house. */
    const OUTSIDE = { x: 3083, y: 3247 };
    const SCROLL = 220;
    const DEATH = 2169;
    const STIRS = 2168;
    const JOB = 'What did you ask me to do?';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let i: Hands;
    let bed: Npc;

    const goes = async ({ x, y, level = 0 }: { x: number; y: number; level?: number }): Promise<void> => {
        i.self().teleport(new Position(x, y, level));
        await time.advance(3);
    };
    const asked = (favour: Favour): void => {
        i.self().savedMetadata.wiseOldMansFavour = favour;
    };
    const gives = (key: string, amount = 1): void => {
        for (let nth = 0; nth < amount; nth++) {
            i.self().giveItem(gameId(key));
        }
    };
    const held = (key: string): number => i.self().inventory.amount(gameId(key));
    const experience = (): number => i.self().skills.values.reduce((sum, { exp }) => sum + exp, 0);
    const worth = (): string => JSON.stringify([experience(), i.self().inventory.items.filter(Boolean)]);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 606 });
        scene.placePlayer({ at: BESIDE_HIM, skills: { attack: 60, strength: 60, hitpoints: 60, prayer: 20 } });
        await scene.spawnNpc('rs:unnamed_3820', { x: 3088, y: 3255 });
        await scene.spawnNpc('rs:abbot_langley', { x: 3090, y: 3249 });
        bed = await scene.world.spawnNpc('rs:bed', new Position(3087, 3254, 1), 'SOUTH');
        ({ player, time } = await scene.begin());
        i = handsOf(scene, player, time);
        await time.advance(2);
    }, 180_000);

    beforeEach(async () => {
        i.self().interfaceState.closeAllSlots();
        i.self().inventory.clear();
        delete i.self().savedMetadata.wiseOldMansFavour;
        await goes(BESIDE_HIM);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('is short with a stranger who shows him things, and then lets himself be met', async () => {
        gives('rs:bucket');
        await i.useOn('rs:bucket', HIM);
        expect(await i.hearOut()).toContain('You could at least say hello before waving your items in my face.');
        const said = await i.talkTo(HIM, [
            "I'd just like to ask you something.",
            'Something to do with you...',
            'Thanks, maybe some other time.',
        ]);
        expect(said).toContain("Less of the 'old' man, if you please!");
        expect(said).toContain("It's a pity about that vampire that keeps attacking the village.");
        expect(said).toContain("I'm an old man! I walk with a stick! How could I possibly have done that?");
        expect(said).toContain('As you wish. Farewell,');
        expect(await i.talkTo(HIM, ["I've got something I'd like you to look at."])).not.toContain("So you're a wise old man, huh?");
    }, 240_000);

    it('tells one thing after another, for as long as he is asked', async () => {
        const said = await i.talkTo(HIM, [
            "I'd just like to ask you something.",
            'Distant lands',
            'The Wilderness',
            'Yes please.',
            'Strange beasts',
            'Random events',
            'Thanks, maybe some other time.',
        ]);
        expect(said).toContain('adventurers such as yourself may attack each other');
        expect(said).toContain('Creatures such as the rock golem, river troll and tree spirit');
    }, 240_000);

    it('says what he thinks of a thing, and helps himself to five of the cheaper runes', async () => {
        i.self().giveItem({ itemId: gameId('rs:air_rune'), amount: 12 });
        await i.useOn('rs:air_rune', HIM);
        expect(await i.hearOut()).toContain("I'll take some of those off your hands for you.");
        expect(held('rs:air_rune')).toBe(7);
        i.self().giveItem({ itemId: gameId('rs:death_rune'), amount: 12 });
        await i.useOn('rs:death_rune', HIM);
        expect(await i.hearOut()).toContain("they're quite valuable.");
        expect(held('rs:death_rune')).toBe(12);
        gives('rs:bronze_sword');
        await i.useOn('rs:bronze_sword', HIM);
        expect(await i.hearOut()).toContain('I suppose you could use that in combat.');
        gives('rs:bucket');
        await i.useOn('rs:bucket', HIM);
        expect(await i.hearOut()).toContain('Please remember that I do not know about all items.');
    }, 240_000);

    it('thinks of a favour, and of the same one when he is asked again, after a logout too', async () => {
        await i.talkTo(HIM, ['Is there anything I can do for you?', "Right, I'll see you later."]);
        const first = JSON.stringify(favourOf(i.self()));
        expect(first).toBeDefined();
        await scene.relog(time);
        await time.advance(2);
        await i.talkTo(HIM, [JOB, "Right, I'll see you later."]);
        expect(JSON.stringify(favourOf(i.self()))).toBe(first);
    }, 240_000);

    it('takes what he asked for in two loads, no bank notes, and pays once', async () => {
        asked({ kind: 'thing', key: 'rs:bronze_bar', left: 5 });
        expect(await i.talkTo(HIM, [JOB, 'Where can I get that?'])).toContain('I need some bronze bars. Please bring me 5.');
        i.self().giveItem({ itemId: gameId('rs:bronze_bar:noted'), amount: 5 });
        expect(await i.talkTo(HIM)).toContain("Those are banknotes! I can't use those!");
        gives('rs:bronze_bar', 2);
        expect(await i.talkTo(HIM)).toContain("I'll come back when I've got the rest.");
        expect([held('rs:bronze_bar'), favourOf(i.self())]).toEqual([0, { kind: 'thing', key: 'rs:bronze_bar', left: 3 }]);
        i.self().inventory.clear();
        gives('rs:bronze_bar', 4);
        const before = worth();
        const said = await i.talkTo(HIM);
        expect(said).toContain("I've got all the stuff you asked me to fetch.");
        expect(said).toContain('Thank you, thank you!');
        expect([held('rs:bronze_bar'), favourOf(i.self())]).toEqual([1, undefined]);
        expect(worth()).not.toBe(before);
        expect(await i.talkTo(HIM, ["I've got something I'd like you to look at."])).not.toContain('Thank you, thank you!');
    }, 300_000);

    it('says once more what he asked for to who comes back without it, though it lies in heaps and has no bank note', async () => {
        asked({ kind: 'thing', key: 'rs:feather', left: 5 });
        i.self().inventory.clear();
        expect(await i.talkTo(HIM, [JOB, "Right, I'll see you later."])).toContain('Please bring me 5.');
    }, 240_000);

    it('takes nothing of one who has no room for the reward', async () => {
        asked({ kind: 'thing', key: 'rs:logs', left: 3 });
        gives('rs:logs', 28);
        expect(await i.talkTo(HIM)).toContain("I'd give you a reward, but you don't seem to have any space for it.");
        expect([held('rs:logs'), favourOf(i.self())]).toEqual([28, { kind: 'thing', key: 'rs:logs', left: 3 }]);
    }, 240_000);

    it('writes a letter, and another for one that is lost; it is read on the scroll, and the abbot pays for it', async () => {
        asked({ kind: 'letter', to: 'abbot' });
        const said = await i.talkTo(HIM, [JOB, 'Where do I need to go?']);
        expect(said).toContain("You seem to have mislaid my letter, so here's another copy.");
        expect(held('rs:old_man_s_message')).toBe(1);
        expect(await i.talkTo(HIM, [JOB, "Right, I'll see you later."])).not.toContain('mislaid');
        expect(held('rs:old_man_s_message')).toBe(1);
        await i.item('rs:old_man_s_message', 'Read');
        const { widgets, interfaces } = await player.interfaces();
        expect(interfaces.screen).toBe(SCROLL);
        expect((widgets.screen ?? []).map(({ text }) => text ?? '').join(' ')).toContain('To Langley, Abbot of the Monastery of Saradomin');
        i.self().interfaceState.closeAllSlots();
        await time.advance(1);
        await goes({ x: 3090, y: 3250 });
        const before = worth();
        expect(await i.talkTo('Abbot Langley')).toContain('Gosh, you are very kind to bring a message to my remote monastery!');
        expect([held('rs:old_man_s_message'), favourOf(i.self())]).toEqual([0, undefined]);
        expect(worth()).not.toBe(before);
    }, 300_000);

    it.each([
        ['aereck', 'rs:father_aereck', 'Father Aereck', 'Oh, did he?', []],
        ['lawrence', 'rs:father_lawrence', 'Father Lawrence', 'oh, msesesge for me.', []],
        ['priest', 'rs:high_priest', 'High Priest', 'May it be spiritually uplifting!', []],
        ['oracle', 'rs:oracle', 'Oracle', 'few do their own wisdom to me send!', []],
        [
            'reldo',
            'rs:reldo',
            'Reldo',
            'I am always delighted to hear from him.',
            ['The Wise Old Man of Draynor Village sent you this message.'],
        ],
        ['thurgo', 'rs:thurgo', 'Thurgo', "I wouldn't mind if he'd send me a pie instead!", []],
    ] as [Receiver, string, string, string, string[]][])(
        'has his letter to %s paid for, once, and no room for the pay wait',
        async (to, key, name, words, answers) => {
            await goes(OUTSIDE);
            const receiver = await scene.world.spawnNpc(key, new Position(OUTSIDE.x + 1, OUTSIDE.y, 0), 'WEST', 0, null, {
                respawn: false,
            });
            await time.advance(2);
            asked({ kind: 'letter', to });
            gives('rs:old_man_s_message');
            gives('rs:bucket', 27);
            expect(await i.talkTo(name, answers)).toMatch(/space for (it|your reward)\. Come back/);
            expect([held('rs:old_man_s_message'), favourOf(i.self())]).toEqual([1, { kind: 'letter', to }]);
            i.self().inventory.clear();
            gives('rs:old_man_s_message');
            const before = worth();
            expect(await i.talkTo(name, answers)).toContain(words);
            const isOfLawrence = (line: string): boolean =>
                line.includes("he doesn't look like he's going to be able to read the message!");
            expect(i.chat.some(isOfLawrence)).toBe(to === 'lawrence');
            i.chat.length = 0;
            expect([held('rs:old_man_s_message'), favourOf(i.self())]).toEqual([0, undefined]);
            expect(worth()).not.toBe(before);
            receiver.kill(false);
            await time.advance(2);
        },
        240_000,
    );

    it('has the letter of an errand that is over turn to ashes', async () => {
        gives('rs:old_man_s_message');
        await i.item('rs:old_man_s_message', 'Read');
        expect([held('rs:old_man_s_message'), held('rs:ashes')]).toEqual([0, 1]);
    }, 120_000);

    it('has a bed that anybody may kick, and a thing under it for one he has asked', async () => {
        await goes(UPSTAIRS);
        // It stirs by itself, at the latest in the 29th tick
        const { observations } = await time.advance(30);
        expect(observations.some(seen => JSON.stringify(seen).includes(String(STIRS)))).toBe(true);
        await i.starts('Bed', 'Kick');
        await time.advance(4);
        expect(bed.key).toBe('rs:bed');
        const jingles = jest.spyOn(i.self().music, 'jingle');
        asked({ kind: 'monster' });
        await i.starts('Bed', 'Kick');
        await time.advance(3);
        expect(bed.key).toBe('rs:thing_under_the_bed');
        expect(jingles.mock.calls.flat()).toEqual(['rs:thing_under_the_bed']);
        jingles.mockRestore();
        const falls: number[] = [];
        await i.starts('Thing under the bed', 'Attack');
        for (let tick = 0; tick < 150 && bed.exists; tick++) {
            const seenNow = (await time.advance(1)).observations;
            if (seenNow.some(seen => JSON.stringify(seen).includes(String(DEATH)))) {
                falls.push(tick);
            }
        }
        expect(falls.length).toBeGreaterThan(0);
        expect(bed.exists).toBe(false);
        expect(favourOf(i.self())).toEqual({ kind: 'monster', isBeaten: true });
        await time.advance(6);
        expect((await player.look(4)).entities.some(({ type, name }) => type === 'npc' && name === 'Bed')).toBe(true);
        await goes(BESIDE_HIM);
        const hitpoints = i.self().skills.hitpoints.exp;
        const said = await i.talkTo(HIM);
        expect(said).toContain('Now I shall be able to sleep in peace.');
        expect(said).toContain('The Wise Old Man waves his arms at you.');
        expect(i.self().skills.hitpoints.exp).toBeGreaterThan(hitpoints);
        expect(favourOf(i.self())).toBeUndefined();
    }, 300_000);

    it('names what is of no use any more in a bank, and takes nothing', async () => {
        meetsHim(i.self());
        i.self().bank.add({ itemId: gameId('rs:book_of_folklore'), amount: 1 });
        const answers = (place: string): string[] => [
            'Could you check my things for junk, please?',
            `Could you check my ${place} for junk, please?`,
        ];
        const said = await i.talkTo(HIM, answers('bank'));
        expect(said).toContain("I should warn you that I don't know about all items.");
        expect(said).toContain("That's my book! What's it doing in your bank?");
        expect(i.self().bank.amount(gameId('rs:book_of_folklore'))).toBe(1);
        expect(await i.talkTo(HIM, answers('inventory'))).toContain("There doesn't seem to be any junk in your inventory at all.");
    }, 240_000);
});
