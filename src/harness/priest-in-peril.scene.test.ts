import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { type Thing, questOnFoot, sinceTheLastBlow } from './util/quest-on-foot';
import { type Transcript, transcript } from './util/transcript';
import { walkOnFoot } from './util/walk-on-foot';

/**
 * Priest in Peril played through the client, every leg of it walked: King Roald, the voices behind the temple's doors, the
 * guardian under the mausoleum, the king's fury, the temple and the real Drezel in his cell, the hooded monk's golden key, the
 * seven monuments, the iron key, the water from the well blessed and poured on the vampire's coffin, a relog, Drezel below and the
 * fifty essences in two loads, the scroll, his warning at the holy barrier, Morytania, and home again by the trapdoor and the gates.
 */
describe('Priest in Peril', () => {
    const QUEST = 'rs:priest_in_peril';
    const VARP = 302;
    const GUARDIAN = 1047;
    const GUARDIAN_FALLS = 20;
    const QUEST_REWARD_INTERFACE = 277;
    const MONUMENT_INTERFACE = 272;
    const PRAYER_XP = 1406;
    const VARROCK_SQUARE = { x: 3213, y: 3424 };
    /** From the square to the king, and from his palace over the fields to the temple. */
    const TO_THE_KING = [
        { x: 3212, y: 3443 },
        { x: 3212, y: 3463 },
        { x: 3222, y: 3473 },
    ];
    const TO_THE_TEMPLE = [
        { x: 3213, y: 3471 },
        { x: 3230, y: 3466 },
        { x: 3244, y: 3450 },
        { x: 3261, y: 3439 },
        { x: 3274, y: 3436 },
        { x: 3287, y: 3453 },
        { x: 3307, y: 3461 },
        { x: 3327, y: 3472 },
        { x: 3347, y: 3478 },
        { x: 3367, y: 3482 },
        { x: 3387, y: 3482 },
        { x: 3404, y: 3488 },
    ];
    const OUTSIDE_THE_TEMPLE = { x: 3407, y: 3488 };
    const TEMPLE_DOOR = { id: 3490, at: { x: 3408, y: 3488 } };
    const BY_THE_TRAPDOOR = { x: 3405, y: 3506 };
    const TRAPDOOR = { shut: 1568, open: 1570, at: { x: 3405, y: 3507 } };
    const LADDER_OUT = { id: 1755, at: { x: 3405, y: 9907 } };
    const STAIRS_UP = { id: 1738, at: { x: 3417, y: 3484 } };
    const STAIRS_DOWN = { id: 1740, at: { x: 3417, y: 3485 } };
    const LADDER_UP = { id: 1747, at: { x: 3410, y: 3485 } };
    const LADDER_DOWN = { id: 1746, at: { x: 3410, y: 3485 } };
    const CELL_DOOR = { id: 3463, at: { x: 3415, y: 3489 } };
    const COFFIN = { id: 3480, at: { x: 3413, y: 3486 } };
    const FIRST_GATE = { id: 3444, at: { x: 3405, y: 9895 } };
    const SECOND_GATE = { id: 3445, at: { x: 3431, y: 9897 } };
    const WELL = { id: 3485, at: { x: 3423, y: 9890 } };
    const BARRIER = { id: 3443, at: { x: 3440, y: 9886 } };
    const EASTERN_TRAPDOOR = { shut: 3432, open: 3433, at: { x: 3422, y: 3485 } };
    const SALVE_RAILING = { id: 9334, at: { x: 3424, y: 3476 } };
    const RUNE_SCIMITAR = 1333;
    const GOLDEN_KEY = 'rs:golden_key';
    const IRON_KEY = 'rs:iron_key';
    const MURKY_WATER = 'rs:bucket_of_water:2953';
    const BLESSED_WATER = 'rs:bucket_of_water:2954';
    const WOLFBANE = 'rs:wolfbane';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let read: Transcript;

    const {
        server,
        id,
        quest,
        stage,
        held,
        at,
        messages,
        until,
        hear,
        walk,
        find,
        use,
        useItemOn,
        useOnThing,
        npcSeen,
        clickNpc,
        said,
        talkTo,
        journal,
        screen,
        kill,
    } = questOnFoot(() => ({ scene, player, time, read }), { id: QUEST, name: 'Priest in Peril' });

    const throughTempleDoor = async (inwards: boolean) => {
        await use(TEMPLE_DOOR, 'Open');
        await until(() => (inwards ? server().position.x >= 3409 : server().position.x <= 3408));
        await time.advance(3);
    };
    const downTheTrapdoor = async () => {
        await walk(BY_THE_TRAPDOOR);
        if (await find({ id: TRAPDOOR.shut, at: TRAPDOOR.at })) {
            await use({ id: TRAPDOOR.shut, at: TRAPDOOR.at }, 'Open');
            await hear('The trapdoor opens...');
        }
        await use({ id: TRAPDOOR.open, at: TRAPDOOR.at }, 'Climb-down');
        await until(() => server().position.y > 9000);
        await time.advance(2);
    };
    const upTheLadder = async () => {
        await use(LADDER_OUT, 'Climb-up');
        await until(() => server().position.y < 9000);
        await time.advance(2);
    };
    const toTheCell = async () => {
        await walk({ x: 3416, y: 3486 });
        await use(STAIRS_UP, 'Climb-up');
        await until(() => server().position.level === 1);
        await time.advance(1);
        await walk({ x: 3411, y: 3486 });
        await use(LADDER_UP, 'Climb-up');
        await until(() => server().position.level === 2);
        await time.advance(1);
    };
    const downFromTheCell = async () => {
        await use(LADDER_DOWN, 'Climb-down');
        await until(() => server().position.level === 1);
        await time.advance(1);
        await walk({ x: 3416, y: 3487 });
        await use(STAIRS_DOWN, 'Climb-down');
        await until(() => server().position.level === 0);
        await time.advance(1);
        await walk({ x: 3410, y: 3488 });
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 157, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: { ...VARROCK_SQUARE, level: 0 },
            skills: { hitpoints: 99, defence: 99, attack: 90, strength: 90, agility: 99 },
            equipment: { main_hand: RUNE_SCIMITAR },
        });
        ({ player, time } = await scene.begin());
        read = transcript(time);
        await time.advance(2);
        server().settings.runEnabled = true;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is given by King Roald, who may be refused', async () => {
        expect(await journal()).toContain('I can start this quest by speaking to');
        await walk(...TO_THE_KING);
        expect(await talkTo('King Roald', ['No, that sounds boring.'])).toContain('Yes, I dare say it does.');
        expect(stage()).toBe(0);
        const asked = await talkTo('King Roald', ['Sure.']);
        expect(asked).toContain('Are you aware of the temple east of here? It stands on the river Salve');
        expect(asked).toContain('Many thanks adventurer!');
        expect(stage()).toBe(1);
        expect((await player.varp(VARP)).value).toBe(1);
        expect(await journal()).toContain('should head there and');
        expect(await talkTo('King Roald', ['Where am I supposed to go again?'])).toContain(
            'The temple where Drezel lives is but a short journey east from here.',
        );
    }, 300_000);

    it('leaves the guardian alone until the voices behind the locked doors want him dead', async () => {
        await walk(...TO_THE_TEMPLE);
        await walkOnFoot(player, time, OUTSIDE_THE_TEMPLE);
        await use(TEMPLE_DOOR, 'Open');
        await hear('This door is securely locked from inside.');
        await downTheTrapdoor();
        await clickNpc('Temple guardian', 'Attack');
        await hear('You have no reason to attack a helpless dog!');
        await walk({ x: 3405, y: 9896 });
        await use(FIRST_GATE, 'Open');
        await hear('This door is locked shut.');
        await walk({ x: 3405, y: 9906 });
        await upTheLadder();
        await walkOnFoot(player, time, OUTSIDE_THE_TEMPLE);

        await use(TEMPLE_DOOR, 'Knock-at');
        expect(await said(['The council sent me to check your pipes.'])).toContain(
            'They did? Ummm.... (Psst... Are there any pipes in here, you',
        );
        for (const story of ['Hi, I just moved in next door...', 'I hear this place is of historic interest.']) {
            await use(TEMPLE_DOOR, 'Knock-at');
            await said([story]);
            expect(stage()).toBe(1);
        }
        await use(TEMPLE_DOOR, 'Knock-at');
        const refused = await said(['Roald sent me to check on Drezel.', 'Nope.']);
        expect(refused).toContain("(Psst... Hey... Who's Roald? Who's Drezel?)");
        expect(refused).toContain('Dibzil.');
        expect(stage()).toBe(1);
        await use(TEMPLE_DOOR, 'Knock-at');
        expect(await said(['Roald sent me to check on Drezel.', 'Sure.'])).toContain('Okey-dokey, one dead dog coming up.');
        expect(stage()).toBe(2);
        await use(TEMPLE_DOOR, 'Knock-at');
        expect(await said()).toContain('What am I supposed to be doing again?');
        expect(await journal()).toContain('temple, and has asked me to');
    }, 600_000);

    it('has the player kill the dog, and the voices laugh', async () => {
        await downTheTrapdoor();
        const fight = await kill('Temple guardian', 'rs:temple_guardian');
        // Its fall, and the stage as it is gone: Nhgp_fe9Ld4 (9 March 2013), 3:30.3 to 3:32.1
        expect(
            sinceTheLastBlow(
                fight,
                GUARDIAN,
                each => each.type === 'npc.animation' && each.id === GUARDIAN && each.animation === GUARDIAN_FALLS,
                each => each.type === 'message.SetVarpValue' && each.index === VARP,
            ),
        ).toEqual([1, 3]);
        // The wolf's attack and hit, and its death: SkUOcFQUtMo (3 March 2013), 4:48.19 to 5:41.75
        const heard = fight
            .filter(({ type }) => type === 'message.PlaySound' || type === 'message.PlaySoundAtPosition')
            .map(({ soundId }) => Number(soundId));
        expect(heard).toEqual(expect.arrayContaining([909, 912, 911]));
        // Nothing is said of it
        const falls = fight.findIndex(each => each.type === 'npc.animation' && each.id === GUARDIAN && each.animation === GUARDIAN_FALLS);
        expect(messages(fight.slice(falls))).toEqual([]);
        expect(stage()).toBe(3);
        await walk({ x: 3405, y: 9906 });
        await upTheLadder();
        await walkOnFoot(player, time, OUTSIDE_THE_TEMPLE);
        await use(TEMPLE_DOOR, 'Open');
        await hear('This door is securely locked from inside.');
        await use(TEMPLE_DOOR, 'Knock-at');
        expect(await said()).toContain('Yeah, maybe you should go tell the King what a great job');
        expect(await journal()).toContain('and claim my');
    }, 600_000);

    it('has King Roald send the player back to the temple in a fury', async () => {
        await walk(...[...TO_THE_TEMPLE].reverse(), { x: 3222, y: 3473 });
        const furious = await talkTo('King Roald');
        expect(furious).toContain('YOU DID WHAT???');
        expect(furious).toContain('I will see you beheaded for high treason!');
        expect(stage()).toBe(4);
        expect(await talkTo('King Roald')).toContain('NO NEED TO SHOUT???');
        expect(await journal()).toContain('or the King will have me executed!');
        await walk(...TO_THE_TEMPLE);
        await walkOnFoot(player, time, OUTSIDE_THE_TEMPLE);
        await throughTempleDoor(true);
        // Out and in again: whoever is inside can always leave
        await throughTempleDoor(false);
        await throughTempleDoor(true);
    }, 600_000);

    it('finds the real Drezel in his cell at the top of the temple', async () => {
        await toTheCell();
        await walk({ x: 3414, y: 3489 });
        await use(CELL_DOOR, 'Open');
        await hear('The door is securely locked shut.');
        await use(CELL_DOOR, 'Talk-through');
        const briefly = await said(["You're right, we don't.", 'No.']);
        expect(briefly).toMatch(/the entire land is in grave peril![\s\S]*Will you aid me and all of Misthalin/);
        expect(briefly).toContain('Then leave me to my fate villain');
        expect(stage()).toBe(4);
        await use(CELL_DOOR, 'Talk-through');
        const tale = await said(['Tell me anyway.', 'Yes.']);
        expect(tale).toContain('those brave warriors in tombs of honour below this temple');
        expect(tale).toContain('it is little more than a wild animal');
        expect(stage()).toBe(5);
        await use(CELL_DOOR, 'Talk-through');
        expect(await said()).toContain('Okay, OKAY, I get the picture!');
        await use(COFFIN, 'Open');
        expect(await said()).toContain("It sounds like there's something alive inside it.");
        expect(await journal()).toContain('to his cell and free him!');
    }, 600_000);

    it('has the golden key of a hooded monk, which does not fit', async () => {
        await downFromTheCell();
        await kill('Monk of Zamorak', 'rs:monk_of_zamorak:1046');
        const lies = (await player.look(12)).groundItems.find(item => item.id === id(GOLDEN_KEY));
        expect(lies).toBeDefined();
        await clickInView(player, time, lies!.ref, 'Take');
        await until(() => held(GOLDEN_KEY) === 1);
        await toTheCell();
        await walk({ x: 3414, y: 3489 });
        await useOnThing(GOLDEN_KEY, CELL_DOOR);
        await hear('The key is a similar size to the lock, but does not fit.');
        await use(CELL_DOOR, 'Talk-through');
        expect(await said()).toContain('I have this key I took from one of those Zamorakian monks!');
    }, 600_000);

    it('swaps it for the iron key at the one monument of seven that has it', async () => {
        await downFromTheCell();
        await throughTempleDoor(false);
        await downTheTrapdoor();
        await clickNpc('Temple guardian', 'Attack').then(
            () => hear("I'd better not make the King mad at me again!"),
            // He is a minute coming back
            () => undefined,
        );
        await walk({ x: 3405, y: 9896 });
        await useOnThing(GOLDEN_KEY, FIRST_GATE);
        await hear('Nothing interesting happens.');
        await use(FIRST_GATE, 'Open');
        await until(() => server().position.y <= 9894);
        await walk({ x: 3404, y: 9889 }, { x: 3409, y: 9883 }, { x: 3419, y: 9887 });

        const verses = new Map<string, Thing>();
        for (const monument of [
            { id: 3493, at: { x: 3416, y: 9890 } },
            { id: 3499, at: { x: 3418, y: 9894 } },
            { id: 3494, at: { x: 3423, y: 9895 } },
            { id: 3497, at: { x: 3427, y: 9894 } },
            { id: 3495, at: { x: 3428, y: 9890 } },
            { id: 3498, at: { x: 3427, y: 9885 } },
            { id: 3496, at: { x: 3423, y: 9884 } },
        ]) {
            await use(monument, 'Study');
            let shown = await screen();
            for (let tick = 0; tick < 30 && shown.id !== MONUMENT_INTERFACE; tick++) {
                await time.advance(1);
                shown = await screen();
            }
            expect(shown.id).toBe(MONUMENT_INTERFACE);
            verses.set(shown.text.join(' '), monument);
            server().interfaceState.closeAllSlots();
            await time.advance(1);
        }
        expect(verses.size).toBe(7);
        const [, keys] = [...verses].find(([verse]) => verse.includes('key that unlocks'))!;
        // The hit itself: a point of the player's own healing may come in the same moment
        const hits = jest.spyOn(server().updateFlags, 'addDamage');
        await use(keys, 'Take-from');
        const warned = await hear('A holy power prevents you stealing from the monument!');
        expect(warned.at(-2)).toMatch(/^You try and take the .+ from the monument\.\.\.$/);
        await time.advance(2);
        expect(hits.mock.calls.map(([damage]) => damage)).toEqual([2]);
        hits.mockRestore();
        await useOnThing(GOLDEN_KEY, keys);
        await hear('You swap the Golden key for the Iron key.');
        expect([held(GOLDEN_KEY), held(IRON_KEY)]).toEqual([0, 1]);
        await use(SECOND_GATE, 'Open');
        await hear('This door is locked shut.');
    }, 900_000);

    it('fills a bucket at the polluted well', async () => {
        await use(WELL, 'Search');
        expect(await said()).toContain('filthy polluted water of the River Salve');
        server().giveItem('rs:bucket');
        await time.advance(1);
        await useOnThing('rs:bucket', WELL);
        await hear('You fill the bucket from the well.');
        expect(held(MURKY_WATER)).toBe(1);
        // Back out by the gate, from its far side
        await walk({ x: 3419, y: 9887 }, { x: 3409, y: 9883 }, { x: 3404, y: 9889 });
        await walkOnFoot(player, time, { x: 3405, y: 9894 });
        await use(FIRST_GATE, 'Open');
        await until(() => server().position.y >= 9895);
        await walk({ x: 3405, y: 9906 });
        await upTheLadder();
        await walkOnFoot(player, time, OUTSIDE_THE_TEMPLE);
        await throughTempleDoor(true);
    }, 600_000);

    it('frees Drezel, who blesses the water that keeps the vampire in its coffin', async () => {
        await toTheCell();
        await useOnThing(MURKY_WATER, COFFIN);
        expect(await said()).toContain("I think I'd better check with the priest first.");
        await walk({ x: 3414, y: 3489 });
        await use(CELL_DOOR, 'Talk-through');
        expect(await said()).toContain('Almost certainly adventurer, but not from inside here. You must first open my cell door!');
        expect([held(MURKY_WATER), held(IRON_KEY)]).toEqual([1, 1]);
        const putThere = jest.spyOn(server(), 'jumpTo');
        await useOnThing(IRON_KEY, CELL_DOOR);
        await hear('You unlock the cell door.');
        expect(await said()).toContain('Oh! Thank you! You have found the key!');
        await until(() => server().position.x >= 3416);
        // They walk in, though his box was answered between two ticks
        expect(putThere).not.toHaveBeenCalled();
        putThere.mockRestore();
        expect([stage(), held(IRON_KEY)]).toEqual([6, 0]);
        await time.advance(3);
        expect(await talkTo('Drezel')).toContain('Yes, good thinking adventurer! Give it to me, I will bless it!');
        expect([held(MURKY_WATER), held(BLESSED_WATER)]).toEqual([0, 1]);
        expect(await talkTo('Drezel')).toContain('Use it on his coffin, quickly!');
        expect(await journal()).toContain('but I still have to do something about that');
        await use(CELL_DOOR, 'Open');
        await until(() => server().position.x <= 3415);
        await time.advance(3);
        await useOnThing(BLESSED_WATER, COFFIN);
        await hear('You pour the blessed water over the coffin...');
        expect([stage(), held(BLESSED_WATER), held('rs:bucket')]).toEqual([7, 0, 1]);
        await use(COFFIN, 'Open');
        expect(await said()).toContain('The vampire should be dealt with.');
        await use(CELL_DOOR, 'Open');
        await until(() => server().position.x >= 3416);
        await time.advance(3);
        expect(await talkTo('Drezel')).toContain('I am free at last!');
        expect(stage()).toBe(8);
        expect(await talkTo('Drezel')).toContain('I will meet you downstairs by the monuments.');
    }, 600_000);

    it('keeps all of it over a relog', async () => {
        await scene.relog(time);
        await time.advance(2);
        server().settings.runEnabled = true;
        expect(stage()).toBe(8);
        expect((await player.varp(VARP)).value).toBe(8);
        expect(await journal()).toContain('I should head downstairs to the');
    }, 240_000);

    it('has Drezel below ask for fifty essences, and hold his barrier', async () => {
        await use(CELL_DOOR, 'Open');
        await until(() => server().position.x <= 3415);
        await time.advance(3);
        await downFromTheCell();
        await throughTempleDoor(false);
        await downTheTrapdoor();
        await walk({ x: 3405, y: 9896 });
        await use(FIRST_GATE, 'Open');
        await until(() => server().position.y <= 9894);
        await walk({ x: 3404, y: 9889 }, { x: 3409, y: 9883 }, { x: 3419, y: 9887 }, { x: 3426, y: 9896 });
        await use({ id: 3494, at: { x: 3423, y: 9895 } }, 'Take-from');
        await hear('It would be wrong to dishonour this monument.');
        await use(SECOND_GATE, 'Open');
        await until(() => server().position.x >= 3432);
        await walk({ x: 3438, y: 9893 });
        const bad = await talkTo('Drezel');
        expect(bad).toContain('they would be able to breach this defence very quickly indeed.');
        expect(bad).toContain('Kind of like a filter?');
        expect(stage()).toBe(10);
        await use(BARRIER, 'Pass-through');
        expect(await said()).toContain('No, you cannot! It is taking all of my willpower to hold that barrier in place.');
        expect(at()[1]).toBeGreaterThan(9000);
    }, 600_000);

    it('takes the essences in two loads, pure ones too, and not the notes for them', async () => {
        server().giveItem({ itemId: id('rs:rune_essence:noted'), amount: 50 });
        await time.advance(1);
        expect(await talkTo('Drezel')).toContain('How is that supposed to help me?');
        server().inventory.clear();
        for (let each = 0; each < 20; each++) {
            server().giveItem(each % 2 ? 'rs:rune_essence' : 'rs:pure_essence');
        }
        await time.advance(1);
        await clickNpc('Drezel', 'Talk-to');
        expect(await said()).toContain('I brought you some Rune Essence.');
        expect([stage(), server().inventory.items.filter(Boolean).length]).toEqual([30, 0]);
        expect(await talkTo('Drezel')).toContain('I need 30 more');
        expect(await journal()).toContain('fifty rune essences');
        for (let each = 0; each < 27; each++) {
            server().giveItem('rs:rune_essence');
        }
        await time.advance(1);
        await useItemOn('rs:rune_essence', 'Drezel', () => npcSeen('Drezel'));
        await hear('You give the priest your blank runes.');
        expect(stage()).toBe(57);
        const prayer = server().skills.prayer.exp;
        for (let each = 0; each < 5; each++) {
            server().giveItem('rs:rune_essence');
        }
        await time.advance(1);
        const thanks = await talkTo('Drezel');
        expect(thanks).toContain('Excellent! That should do it!');
        await until(() => quest().complete);
        await time.advance(3);
        const scroll = await screen();
        expect(scroll.id).toBe(QUEST_REWARD_INTERFACE);
        expect(scroll.text).toEqual(
            expect.arrayContaining([
                'You have completed the Priest In Peril Quest!',
                '1 Quest Point',
                '1406 Prayer XP',
                'Wolfbane dagger',
                'Route to Canifis',
            ]),
        );
        expect(server().skills.prayer.exp - prayer).toBe(PRAYER_XP);
        expect([held(WOLFBANE), held('rs:rune_essence')]).toEqual([1, 2]);
        expect(await journal()).toContain('QUEST COMPLETE!');
    }, 600_000);

    it('has Drezel warn of Morytania before he lets anybody through', async () => {
        await use(BARRIER, 'Pass-through');
        expect(await said()).toContain('speak to me first, as I have advice for you before you pass through.');
        expect(at()[1]).toBeGreaterThan(9000);
        expect(await talkTo('Drezel')).toContain('Okay, I will keep it equipped whenever I fight werewolves.');
        server().inventory.clear();
        await time.advance(1);
        expect(await talkTo('Drezel')).toContain("I've lost my wolfbane dagger.");
        expect(held(WOLFBANE)).toBe(1);
        expect(await talkTo('Drezel')).toContain('Is it as evil as I have heard?');
        await use(BARRIER, 'Pass-through');
        await hear('You pass through the holy barrier.');
        await time.advance(1);
        expect(at()).toEqual([3423, 3485, 0]);
    }, 600_000);

    it('comes home by the trapdoor and the gates, and goes out again', async () => {
        await walk({ x: 3429, y: 3484 });
        await walk({ x: 3423, y: 3485 });
        await use({ id: EASTERN_TRAPDOOR.shut, at: EASTERN_TRAPDOOR.at }, 'Open');
        await hear('The trapdoor opens...');
        await use({ id: EASTERN_TRAPDOOR.open, at: EASTERN_TRAPDOOR.at }, 'Climb-down');
        await until(() => server().position.y > 9000);
        expect(at()).toEqual([3440, 9887, 0]);
        await time.advance(2);
        await walk({ x: 3433, y: 9897 });
        await use(SECOND_GATE, 'Open');
        await until(() => server().position.x <= 3431);
        await time.advance(3);
        await walk({ x: 3426, y: 9896 }, { x: 3419, y: 9887 }, { x: 3409, y: 9883 }, { x: 3404, y: 9889 });
        await use(FIRST_GATE, 'Open');
        await until(() => server().position.y >= 9895);
        await walk({ x: 3405, y: 9906 });
        await upTheLadder();
        expect(at()[1]).toBeLessThan(3600);
    }, 600_000);

    it('opens the shortcut over the Salve too, which asks for the quest', async () => {
        await walk({ x: 3404, y: 3488 }, { x: 3405, y: 3478 }, { x: 3422, y: 3475 });
        // As one who has not done it, for the refusal, and again on the way out
        const undone = (is: boolean) => Object.assign(quest(), { complete: !is, progress: is ? 57 : 'complete' });
        undone(true);
        await use(SALVE_RAILING, 'Squeeze-through');
        await hear('You need to have completed Priest in Peril in order to do this.');
        undone(false);
        await use(SALVE_RAILING, 'Squeeze-through');
        await until(() => server().position.x >= 3424);
        // And out again, which asks for nothing
        undone(true);
        await time.advance(3);
        await use(SALVE_RAILING, 'Squeeze-through');
        await until(() => server().position.x < 3424);
        undone(false);
        expect(await screen()).toMatchObject({ id: null });
    }, 300_000);

    it('has said every line the films show, word for word', () => {
        // research/QUESTS-SHOULD-BE-SO.md, 23, by its rows: _YOX1OcqCvI (18 April 2007) and Nhgp_fe9Ld4 (9 March 2013)
        expect(
            read.lacks([
                // 2 to 5
                'Greetings, your majesty.',
                'Well hello there. What do you want?',
                'I am looking for a quest!',
                "A quest you say? Hmm, what an odd request to make of the king. It's funny you should mention it though, as there is something you can do for me.",
                'Are you aware of the temple east of here? It stands on the river Salve and guards the entrance to the lands of Morytania?',
                "No, I don't think I know it...",
                'Be a sport and go make sure that nothing untoward has happened to the silly old codger for me, would you?',
                "Sure. I don't have anything better to do right now.",
                'Many thanks adventurer! I would have sent one of my squires but they wanted payment for it!',
                // 7, 9 and 10
                'You knock at the door...You hear a voice from inside. Who are you and what do you want?',
                'Ummmm.....',
                'Roald sent me to check on Drezel.',
                'Hi, I just moved in next door...',
                'I hear this place is of historic interest.',
                'The council sent me to check your pipes.',
                "Well, as I say, the King sent me to make sure everything's okay with you.",
                "I'm not sure. Ask you what help you need I suppose.",
                "Sure. I'm a helpful person!",
                "HAHAHAHA! Really? Thanks buddy! You see that mausoleum out there? There's a horrible big dog underneath it that I'd like you to kill for me! It's been really bugging me! Barking all the time and stuff! Please kill it for me buddy!",
                'Okey-dokey, one dead dog coming up.',
                // 11
                'You climb down through the trapdoor...',
                // 15 to 17
                'You hear a voice from inside.You again? What do you want now?',
                'I killed that dog for you.',
                "HAHAHAHAHA! Really? Hey, that's great! Yeah thanks a lot buddy!",
                "What's so funny?",
                "HAHAHAHA nothing buddy! We're just so grateful to you! HAHAHA Yeah, maybe you should go tell the King what a great job you did buddy! HAHAHA",
                'You have news of Drezel for me?',
                'Yeah, I spoke to the guys at the temple and they said they were being bothered by that dog in the crypt, so I went and killed it for them. No problem.',
                'Are you mentally deficient??? That guard dog was protecting the route to Morytania! Without it we could be in severe peril of attack!',
                'Did I make a mistake?',
                'YES YOU DID!!!!! You need to get there right now and find out what is happening! Before it is too late for us all!',
                'B-but Drezel TOLD me to...!',
                'No, you absolute cretin! Obviously some fiend has done something to Drezel and tricked your feeble intellect into helping them kill that guard dog!',
                'You get back there and do whatever is necessary to safeguard my kingdom from attack, or I will see you beheaded for high treason!',
                'Y-yes your Highness.',
                // 20 to 23
                'Oh! You do not appear to be one of those Zamorakians who imprisoned me here! Who are you and why are you here?',
                `My name's ${server().displayName}. King Roald sent me to find out what was going on at the temple. I take it you are Drezel?`,
                "Tell me anyway. I'd like to know the full facts before acting any further.",
                'Yes, of course. Any threat to Misthalin must be neutralised immediately. So what can I do to help?',
                "Okay, well first thing's first; let's get you out of here.",
                "It sounds like there's something alive inside it. I don't think it would be a very good idea to open it...",
                // 25
                'How goes it adventurer? Any luck in finding the key to the cell or a way of stopping the vampire yet?',
                'Excellent work adventurer! Quickly, try it on the door, and see if it will free me!',
                // 34 to 38
                "The key fitted the lock! You're free to leave now!",
                'Well excellent work adventurer! Unfortunately, as you know, I cannot risk waking that vampire in the coffin.',
                'I have some water from the Salve. It seems to have been desecrated though. Do you think you could bless it for me?',
                'The priest blesses the water for you.',
                'I have some blessed water from the Salve in this bucket. Do you think it would help against that vampire?',
                'I poured the blessed water over the vampires coffin. I think that should trap him in there long enough for you to escape.',
                'Excellent work adventurer! I am free at last! Let me ensure that evil vampire is trapped for good. I will meet you down by the monument.',
                'Look for me down there, I need to assess what damage has been done to our holy barrier by those evil Zamorakians!',
                // 39 to 43 and 46
                `Ah, ${server().displayName}. I see you finally made it down here. Things are worse than I feared.`,
                "Why, what's happened?",
                'if the things I hear are true around fifty should be sufficient for the task.',
                'Quickly, give it to me!',
                'How many more essences do I need to bring you?',
                'I brought you some more essences.',
                'Quickly, give them to me!',
                'Excellent! That should do it! I will bless these stones and place them within the well, and Misthalin should be protected once more!',
                'Please take this dagger; it has been handed down within my family for generations',
                'Congratulations! Quest complete!',
            ]),
        ).toEqual([]);
    });
});
