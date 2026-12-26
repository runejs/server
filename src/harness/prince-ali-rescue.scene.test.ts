import { findItem, findNpc } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal, talkThrough } from './talk';
import type { Lockstep } from './time';
import { type Heard, listen } from './util/listen';

/**
 * Prince Ali Rescue played through the client: Hassan and Osman in Al Kharid, Ned's wig and rope, Aggie's yellow dye
 * and skin paste, the wig dyed blonde, the key's print taken from Lady Keli in soft clay and made into a key by Osman,
 * Leela handing it over and approving the kit, a relog, Joe drunk on three beers, Keli tied up, the jail door unlocked,
 * the prince escaping in disguise, Keli calling her guards, Hassan's 700 coins, and the toll gate free afterwards.
 */
describe('Prince Ali Rescue', () => {
    const SEED = 107;
    const QUEST = 'rs:prince_ali_rescue';
    const INVENTORY_TAB = 3;
    const BY_HASSAN = { x: 3300, y: 3165, level: 0 };
    const BY_OSMAN = { x: 3287, y: 3178, level: 0 };
    const BY_NED = { x: 3099, y: 3257, level: 0 };
    const BY_AGGIE = { x: 3087, y: 3260, level: 0 };
    const BY_LEELA = { x: 3112, y: 3262, level: 0 };
    const BY_KELI = { x: 3125, y: 3245, level: 0 };
    /** Thessalia's shop, on Varrock's west side. */
    const BY_THESSALIA = { x: 3205, y: 3416, level: 0 };
    const OUTSIDE_THE_CELL = { x: 3123, y: 3244, level: 0 };
    const DOOR_AT = { x: 3123, y: 3243 };
    const BY_THE_TOLL_GATE = { x: 3266, y: 3227, level: 0 };
    const STARTING_COINS = 100;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let heard: Heard[];

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const npcId = (key: string) => findNpc(key)!.gameId;
    const quest = () => server().getQuest(QUEST);
    const stage = () => quest().progress;
    const held = (key: string) => server().inventory.amount(id(key));
    const give = (key: string, amount = 1) => {
        for (let each = 0; each < amount; each++) {
            server().giveItem(key);
        }
    };
    const messages = (observations: Observation[]): string[] =>
        observations
            .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
            .map(observation => String(observation.message));
    const messagesOver = async (ticks: number): Promise<string[]> => {
        const said: string[] = [];
        for (let tick = 0; tick < ticks; tick++) {
            said.push(...messages((await time.advance(1)).observations));
        }
        return said;
    };
    const goTo = async (at: { x: number; y: number; level: number }) => {
        server().teleport(new Position(at.x, at.y, at.level));
        await time.advance(3);
    };
    const at = () => `${server().position.x},${server().position.y}`;
    /** An NPC in view and in the mouse's reach: they wander, so the player waits for one to come into it. */
    const npcInReach = async (name: string, option: string) => {
        for (let tries = 0; ; tries++) {
            const npc = (await player.look(10)).entities.find(seen => seen.type === 'npc' && seen.name === name);
            const menu = npc ? await player.menuFor(npc.ref).catch(() => null) : null;
            const row = menu?.menu.find(each => each.option.startsWith(option));
            if (npc && row) {
                return { npc, row };
            }
            if (tries === 20) {
                throw new Error(`${name} never came within the player's reach for ${option}.`);
            }
            // In view but off the screen's edge, or behind something: the camera swings round, as a player turns it
            if (npc && !menu) {
                await player.camera('left', 20);
            }
            await time.advance(2);
        }
    };
    const talkTo = async (name: string, choices: string[] = []): Promise<string> => {
        const { npc } = await npcInReach(name, 'Talk-to');
        await player.click(npc.ref, 'Talk-to');
        const said = await talkThrough(player, time, choices, 300);
        await time.advance(1);
        return said;
    };
    /** Selects an inventory item's Use, as a player does, for the next click to use it on something. */
    const use = async (key: string) => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${server().inventory.findIndex(id(key))}`, 'Use');
        await time.advance(1);
    };
    const useOnItem = async (key: string, onKey: string): Promise<string[]> => {
        await use(key);
        const target = `item:${server().inventory.findIndex(id(onKey))}`;
        const row = (await player.menuFor(target)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(target, row.option);
        return messagesOver(3);
    };
    const useOnNpc = async (key: string, name: string): Promise<string> => {
        // In view and clickable first, then the item picked: anything else the client does in between drops the pick
        await npcInReach(name, 'Talk-to');
        await use(key);
        const { npc, row } = await npcInReach(name, 'Use');
        await player.click(npc.ref, row.option);
        const said = await talkThrough(player, time, [], 60);
        await time.advance(1);
        return said;
    };
    const prisonDoor = async () => {
        const door = (await player.look(6)).entities.find(
            seen => seen.type === 'object' && seen.name === 'Prison Door' && seen.at.x === DOOR_AT.x && seen.at.y === DOOR_AT.y,
        );
        if (!door) {
            throw new Error('No prison door in view.');
        }
        return door;
    };
    const journal = async (): Promise<{ text: string; clipped: string[] }> => {
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        const read = await readJournal(player, time, 'Prince Ali Rescue');
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        return read;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: BY_HASSAN,
            // Keli's jail guards hunt anyone near; this player shrugs them off and does not stop to fight back
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 },
            settings: { autoRetaliateEnabled: false },
            inventory: [{ itemId: id('rs:coins'), amount: STARTING_COINS }],
        });
        ({ player, time } = await scene.begin());
        heard = listen(time);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('starts with Hassan, who sends the player to Osman', async () => {
        const said = await talkTo('Hassan', ['Can I help you? You must need some help here in the desert.']);
        expect(said).toContain('Greetings I am Hassan, Chancellor to the Emir of Al- Kharid.');
        expect(said).toContain('If you are interested, see the spymaster, Osman.');
        expect(stage()).toBe(10);
        expect(await talkTo('Hassan')).toContain('Have you found the spymaster, Osman, yet?');
    }, 180_000);

    it('hears both of Osman’s things and sets off', async () => {
        await goTo(BY_OSMAN);
        const said = await talkTo('Osman', [
            'What is the first thing I must do?',
            'What is the second thing you need?',
            'Okay, I better go find some things.',
        ]);
        expect(said).toContain('Our prince is captive by the Lady Keli.');
        expect(said).toContain('Get a skirt like hers. Same colour, same style.');
        expect(said).toContain('Bring the imprint to me, with a bar of bronze.');
        expect(said).toContain("Don't forget to find Leela. It can't be done without her help.");
        expect(stage()).toBe(20);
    }, 180_000);

    it('has Ned make a wig of 3 balls of wool and a rope of 4', async () => {
        await goTo(BY_NED);
        give('rs:ball_of_wool', 7);
        await time.advance(1);
        let said = await talkTo('Ned', [
            'Ned, could you make other things from wool?',
            'How about some sort of wig?',
            'I have that now. Please, make me a wig.',
        ]);
        expect(said).toContain('Give me 3 balls of wool and I might be able to do it.');
        expect(said).toContain('Ned gives you a pretty good wig.');
        expect([held('rs:wig:2421'), held('rs:ball_of_wool')]).toEqual([1, 4]);
        said = await talkTo('Ned', ['Yes, I would like some rope.', 'I have some balls of wool. Could you make me some rope?']);
        expect(said).toContain('You hand over 4 balls of wool.');
        expect([held('rs:rope'), held('rs:ball_of_wool')]).toEqual([1, 0]);
    }, 180_000);

    it('has Aggie make yellow dye, dyes the wig blonde, and has her mix the skin paste', async () => {
        await goTo(BY_AGGIE);
        give('rs:onion', 2);
        await time.advance(1);
        let said = await talkTo('Aggie', [
            'Can you make dyes for me please?',
            'What do you need to make yellow dye?',
            'Okay, make me some yellow dye please.',
        ]);
        // An item box's wrapped lines arrive out of order (talkThrough), so its opening words only; the dye held proves it
        expect(said).toContain('Aggie produces a yellow bottle and hands it to');
        expect(held('rs:yellow_dye')).toBe(1);
        expect(await useOnItem('rs:yellow_dye', 'rs:wig:2421')).toContain('You dye the wig blonde.');
        expect([held('rs:wig'), held('rs:wig:2421'), held('rs:yellow_dye')]).toEqual([1, 0, 0]);

        said = await talkTo('Aggie', ['Could you think of a way to make skin paste?']);
        expect(said).toContain('Bring me those four items and I will make you some.');
        for (const key of ['rs:ashes', 'rs:pot_of_flour', 'rs:redberries', 'rs:bucket_of_water']) {
            give(key);
        }
        await time.advance(1);
        const packs = new Set<string>();
        const watch = scene.world.tickComplete.subscribe(() =>
            packs.add([held('rs:bucket_of_water'), held('rs:pot_of_flour'), held('rs:paste')].join(' ')),
        );
        said = await talkTo('Aggie', ['Could you think of a way to make skin paste?', 'Yes please. Mix me some skin paste.']);
        watch.unsubscribe();
        // The water first, the rest as she hands over the paste: gfWdQJH2Pmc (15 January 2008), 6:00 to 6:06
        expect([...packs]).toEqual(['1 1 0', '0 1 0', '0 0 1']);
        expect(said).toContain('Tourniquet, Fenderbaum, Tottenham, Marshmallow, MarbleArch.');
        expect(said).toContain('That will make you look good at the Varrock dances.');
        expect([held('rs:paste'), held('rs:ashes'), held('rs:bucket_of_water'), held('rs:bucket')]).toEqual([1, 0, 0, 0]);
    }, 240_000);

    it('takes a print of Keli’s key in soft clay', async () => {
        await goTo(BY_KELI);
        give('rs:soft_clay');
        await time.advance(1);
        const said = await talkTo('Lady Keli', [
            'Heard of you? You are famous in RuneScape!',
            'What is your latest plan then?',
            'Can you be sure they will not try to get him out?',
            'Could I see the key please?',
            'Could I touch the key for a moment please?',
        ]);
        expect(said).toContain('Ah, I see. You must have been very skillful.');
        expect(said).toContain('Keli shows you a small key on a strong looking chain.');
        expect(said).toContain('As you touch the key, you take an imprint of it.');
        expect([held('rs:key_print'), held('rs:soft_clay')]).toEqual([1, 0]);
    }, 180_000);

    it('has Osman make the key from the print and a bronze bar', async () => {
        await goTo(BY_OSMAN);
        give('rs:bronze_bar');
        await time.advance(1);
        const said = await talkTo('Osman', ['Thank you. I will try to find the other items.']);
        expect(said).toContain('Well done; we can make the key now.');
        expect(said).toContain('Osman takes the key imprint and the bronze bar.');
        expect([held('rs:key_print'), held('rs:bronze_bar')]).toEqual([0, 0]);
        expect(quest().metadata.keyStatus).toBe(1);
        expect((await journal()).text).toContain('I have duplicated a key, I need to get it from Leela');
    }, 180_000);

    it("has Thessalia's clothes shop in Varrock, where the pink skirt is sold", async () => {
        await goTo(BY_THESSALIA);
        const { npc } = await npcInReach('Thessalia', 'Trade');
        await player.click(npc.ref, 'Trade');
        // She may stroll off as she is clicked: the player goes after her
        for (let tick = 0; tick < 25 && !(await player.look(0)).interfaces.screen; tick++) {
            await time.advance(1);
        }
        const shop = ((await player.interfaces()).widgets.screen ?? [])
            .filter(widget => widget.visible && widget.text)
            .map(widget => widget.text);
        expect(shop).toContain('Thessalia Fine Clothes.');
        server().interfaceState.closeAllSlots();
        await time.advance(1);
    }, 120_000);

    it('has Leela hand over the key and approve the escape kit', async () => {
        // Bought from Thessalia's stock as a player would; given here to keep the coins out of the count
        give('rs:pink_skirt');
        await goTo(BY_LEELA);
        const said = await talkTo('Leela');
        expect(said).toContain("Leela gives you a copy of the key to the prince's door.");
        expect(said).toContain('Good, you have all the basic equipment. Next to deal with the guard on the door.');
        expect(held('rs:bronze_key')).toBe(1);
        expect(quest().metadata.keyStatus).toBe(2);
        expect(stage()).toBe(30);
    }, 180_000);

    it('keeps the stage and the key over a relog, with the 2009 journal for it', async () => {
        await scene.relog(time);
        await time.advance(2);
        expect(stage()).toBe(30);
        expect(quest().metadata.keyStatus).toBe(2);
        const read = await journal();
        expect(read.text).toContain('Do something to prevent Joe the Guard seeing the escape.');
        expect(read.clipped).toEqual([]);
    }, 120_000);

    it('gets Joe drunk on three beers', async () => {
        await goTo(BY_KELI);
        give('rs:beer', 3);
        await time.advance(1);
        const said = await talkTo('Joe', ['I have some beer here, fancy one?']);
        expect(said).toContain('You hand a beer to the guard, he drinks it in seconds.');
        expect(said).toContain('You hand two more beers to the guard.');
        expect(said).toContain('The guard is drunk, and no longer a problem.');
        expect([held('rs:beer'), stage()]).toEqual([0, 40]);
    }, 180_000);

    it('hears from Leela that it is time to tie Keli up', async () => {
        await goTo(BY_LEELA);
        const said = await talkTo('Leela');
        expect(said).toContain("You're back. How are things going with that guard?");
        expect(said).toContain('Go in and use some rope to tie Keli up.');
        expect(stage()).toBe(40);
    }, 120_000);

    it('will not unlock the door under Keli’s nose, and ties her up', async () => {
        await goTo(OUTSIDE_THE_CELL);
        await player.click((await prisonDoor()).ref, 'Open');
        expect(await messagesOver(4)).toContain('The door is locked.');
        await use('rs:bronze_key');
        const door = await prisonDoor();
        const row = (await player.menuFor(door.ref)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(door.ref, row.option);
        expect(await messagesOver(4)).toContain("You'd better get rid of Lady Keli before trying to go through there.");

        // Into her room: she wanders, and from the cell's doorway a wall can stand between the player and her
        await goTo(BY_KELI);
        const said = await useOnNpc('rs:rope', 'Lady Keli');
        expect(said).toContain('You overpower Keli, tie her up, and put her in a cupboard.');
        expect([held('rs:rope'), stage()]).toEqual([0, 50]);
        expect(scene.world.npcList.some(npc => npc?.key === 'rs:lady_keli')).toBe(false);
    }, 180_000);

    it('unlocks the door with the key and frees the prince in his disguise', async () => {
        await goTo(OUTSIDE_THE_CELL);
        await use('rs:bronze_key');
        const door = await prisonDoor();
        const row = (await player.menuFor(door.ref)).menu.find(each => each.option.startsWith('Use'))!;
        heard.splice(0);
        await player.click(door.ref, row.option);
        expect(await messagesOver(4)).toContain('You unlock the door.');
        expect(at()).toBe(`${DOOR_AT.x},${DOOR_AT.y}`);
        // iron_door_open: UHv5WzFKTsg (16 March 2013) 11:26.1, and out again at 11:55.0
        expect(heard.map(({ id }) => id)).toContain(71);

        const said = await talkTo('Prince Ali');
        expect(said).toContain('Prince, I come to rescue you.');
        expect(said).toContain('You hand the disguise and the key to the prince.');
        expect(said).toContain('Thank you my friend, I must leave you now.');
        expect(said).toContain('The prince has escaped, well done!');
        expect(stage()).toBe(100);
        for (const key of ['rs:bronze_key', 'rs:wig', 'rs:pink_skirt', 'rs:paste']) {
            expect([key, held(key)]).toEqual([key, 0]);
        }
        expect(scene.world.npcList.some(npc => npc?.id === npcId('rs:prince_ali') || npc?.id === npcId('rs:prince_ali:921'))).toBe(false);
    }, 180_000);

    it('lets the player out of the cell, and Keli, back, calls her guards on them', async () => {
        heard.splice(0);
        const outside = `${OUTSIDE_THE_CELL.x},${OUTSIDE_THE_CELL.y}`;
        await player.click((await prisonDoor()).ref, 'Open');
        // From where the prince stood, which is his to choose: a few steps to the door, and two ticks held on its tile
        for (let tick = 0; tick < 10 && at() !== outside; tick++) {
            await time.advance(1);
        }
        expect(at()).toBe(outside);
        expect(heard.map(({ id }) => id)).toContain(71);

        for (let tick = 0; tick < 120 && !scene.world.npcList.some(npc => npc?.key === 'rs:lady_keli'); tick++) {
            await time.advance(1);
        }
        await scene.world.spawnNpc('rs:jail_guard:917', new Position(3124, 3246, 0), 'SOUTH', 0, null, { respawn: false });
        const { npc } = await npcInReach('Lady Keli', 'Talk-to');
        await player.click(npc.ref, 'Talk-to');
        let shouts: string[] = [];
        for (let tick = 0; tick < 20 && shouts.length === 0; tick++) {
            shouts = (await time.advance(1)).observations
                .filter(observation => observation.type === 'npc.chat')
                .map(observation => String((observation as { text?: unknown }).text));
        }
        // In one tick: AYgahiNzRkw (18 February 2007) 4:36.0 and 4:39.2
        expect(shouts).toEqual(expect.arrayContaining(['You tricked me, and tied me up, Guards kill this stranger!!', "Yes M'lady"]));
    }, 240_000);

    it('takes the 700 coins from Hassan and completes the quest', async () => {
        await goTo(BY_HASSAN);
        const coins = held('rs:coins');
        const said = await talkTo('Hassan');
        expect(said).toContain('I am authorised to pay you 700 coins.');
        expect((await player.look(0)).chat.map(line => line.text)).toContain('The chancellor pays you 700 coins.');
        expect(quest()).toMatchObject({ progress: 'complete', complete: true });
        expect(held('rs:coins') - coins).toBe(700);
        expect(server().getQuestPoints()).toBe(3);
        const read = await journal();
        expect(read.text).toContain('Hassan the chancellor rewarded me for all of my help.');
        expect(read.text).toContain('QUEST COMPLETE!');
        expect(await talkTo('Hassan')).toContain('You are a friend of the town of Al-Kharid.');
    }, 180_000);

    it('passes the toll gate for free, a friend of Al-Kharid', async () => {
        await goTo(BY_THE_TOLL_GATE);
        const coins = held('rs:coins');
        // A guard on the Lumbridge side of the gate
        const guard = (await player.look(6)).entities.find(
            seen => seen.type === 'npc' && seen.name === 'Border Guard' && seen.at.x < 3268,
        )!;
        await player.click(guard.ref, 'Talk-to');
        const said = await talkThrough(player, time, [], 60);
        expect(said).toContain('You may pass for free, you are a friend of Al-Kharid.');
        for (let tick = 0; tick < 12 && server().position.x < 3268; tick++) {
            await time.advance(1);
        }
        expect(server().position.x).toBe(3268);
        expect(held('rs:coins')).toBe(coins);
    }, 180_000);
});
