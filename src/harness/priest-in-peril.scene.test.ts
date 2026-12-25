import { findItem } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal, talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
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
    const INVENTORY_TAB = 3;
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
    type Thing = { id: number; at: { x: number; y: number } };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const quest = () => server().getQuest(QUEST);
    const stage = () => quest().progress;
    const held = (key: string) => server().inventory.amount(id(key));
    const at = () => [server().position.x, server().position.y, server().position.level];
    const messages = (observations: Observation[]): string[] =>
        observations
            .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
            .map(observation => String(observation.message));
    /** The messages of the ticks until this comes true. */
    const until = async (come: () => boolean, ticks = 30): Promise<string[]> => {
        const said: string[] = [];
        for (let tick = 0; tick < ticks && !come(); tick++) {
            said.push(...messages((await time.advance(1)).observations));
        }
        expect({ come: come(), at: at(), said }).toEqual({ come: true, at: at(), said });
        return said;
    };
    /** The messages up to this one, which has to come. */
    const hear = async (line: string, ticks = 30): Promise<string[]> => {
        const said: string[] = [];
        for (let tick = 0; tick < ticks && !said.includes(line); tick++) {
            said.push(...messages((await time.advance(1)).observations));
        }
        expect(said).toContain(line);
        return said;
    };
    const walk = async (...landmarks: { x: number; y: number }[]) => {
        for (const landmark of landmarks) {
            await walkOnFoot(player, time, landmark, 1);
        }
    };
    const find = async ({ id: number, at: tile }: Thing) =>
        (await player.look(14)).entities.find(
            seen => seen.type === 'object' && seen.id === number && seen.at.x === tile.x && seen.at.y === tile.y,
        );
    const use = async (thing: Thing, option: string) => {
        const found = await find(thing);
        if (!found) {
            throw new Error(`No ${thing.id} at ${thing.at.x},${thing.at.y} is seen from ${at()}.`);
        }
        await clickInView(player, time, found.ref, option);
    };
    /** Uses an item on an object or an NPC, as a player does: Use on the item, then the Use row of the other. */
    const useItemOn = async (key: string, name: string, find: () => Promise<{ ref: string } | undefined>) => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        for (let tries = 0; tries < 24; tries++) {
            await player.click(`item:${server().inventory.findIndex(id(key))}`, 'Use');
            await time.advance(1);
            const target = await find();
            const menu = target ? await player.menuFor(target.ref).catch(() => null) : null;
            const row = menu?.menu.find(each => each.option.startsWith('Use'));
            if (target && row) {
                await player.click(target.ref, row.option);
                return;
            }
            await player.camera('left', 20);
            await time.advance(2);
        }
        throw new Error(`${key} is never offered for ${name}.`);
    };
    const useOnThing = (key: string, thing: Thing) => useItemOn(key, `${thing.id}`, () => find(thing));
    const npcSeen = async (name: string) => (await player.look(12)).entities.find(seen => seen.type === 'npc' && seen.name === name);
    const clickNpc = async (name: string, option: string, key?: string) => {
        for (let tries = 0; tries < 24; tries++) {
            const npc = (await player.look(12)).entities.find(
                seen =>
                    seen.type === 'npc' &&
                    seen.name === name &&
                    (!key || scene.world.npcList.some(each => each?.worldIndex === seen.index && each.key === key)),
            );
            const menu = npc ? await player.menuFor(npc.ref).catch(() => null) : null;
            if (npc && menu?.menu.some(row => row.option.startsWith(option))) {
                await player.click(npc.ref, option);
                return;
            }
            if (npc && !menu) {
                await player.camera('left', 20);
            }
            await time.advance(2);
        }
        throw new Error(`${name} never came within the player's reach for ${option}, seen from ${at()}.`);
    };
    const said = (choices: string[] = []) => talkThrough(player, time, choices, 400);
    const talkTo = async (name: string, choices: string[] = []) => {
        await clickNpc(name, 'Talk-to');
        return said(choices);
    };
    const journal = async (): Promise<string> => {
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        const read = await readJournal(player, time, 'Priest in Peril');
        expect(read.clipped).toEqual([]);
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        return read.text;
    };
    const screen = async () => {
        const { interfaces, widgets } = await player.interfaces();
        const text = (widgets.screen ?? []).filter(widget => widget.visible && widget.text).map(widget => widget.text!);
        return { id: interfaces.screen, text };
    };
    /** Fights the nearest one of these on the player's floor until it is dead, clicking again now and then as a player does. */
    const kill = async (name: string, key: string) => {
        const { x, y, level } = server().position;
        const away = (npc: Npc) => Math.max(Math.abs(npc.position.x - x), Math.abs(npc.position.y - y));
        const [prey] = scene.world.npcList
            .filter(npc => npc?.key === key && npc.exists && npc.position.level === level)
            .sort((one, other) => away(one) - away(other));
        for (let tick = 0; tick < 400 && prey.exists; tick++) {
            if (tick % 20 === 0) {
                await clickNpc(name, 'Attack', key).catch(() => undefined);
            }
            await time.advance(1);
        }
        expect(prey.exists).toBe(false);
        await time.advance(1);
    };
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
        expect(await talkTo('King Roald')).toContain('The temple east of here where Drezel lives.');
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
        await kill('Temple guardian', 'rs:temple_guardian');
        expect(stage()).toBe(3);
        await walk({ x: 3405, y: 9906 });
        await upTheLadder();
        await walkOnFoot(player, time, OUTSIDE_THE_TEMPLE);
        await use(TEMPLE_DOOR, 'Knock-at');
        expect(await said()).toContain('what a great job you did buddy! HAHAHA');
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
        const briefly = await said(["You're right, we don't."]);
        expect(briefly).toContain('the entire land is in grave peril!');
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
        await hear('A holy power prevents you stealing from the monument!');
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
});
