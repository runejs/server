import { gameId } from '@engine/config/item-keys';
import type { Player as ServerPlayer } from '@engine/world/actor/player/player';
import type { PlayerChannel as Player } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

/**
 * The ship between Port Sarim and Musa Point, as 2004Scape has it. A player with 100 coins and a bottle of Karamja
 * rum pays Seaman Lorris 30 coins, sails to Karamja, crosses the gangplank ashore, has the rum confiscated by the
 * customs officer, pays the officer 30 coins, sails back, and crosses ashore and aboard again at Port Sarim. Another,
 * without Pirate's Treasure done, clicks Pay-fare both ways and gets the talk, and the search, instead: Pay-fare is the
 * quest's reward (without a word, and unsearched, once it is done).
 */
const COINS = 995;
const SHIP_JOURNEY = 299;
const FRIENDS = 8;
const IGNORE = 9;

/** Server ticks from paying to arriving: nine, as OSRS records it (cap1434). */
const VOYAGE_TICKS = 9;

/** Each line was shown, wrapped over the chatbox's lines or not. */
const expectSaid = (said: string[], lines: string[]): void => {
    const shown = said.join(' ');
    for (const line of lines) {
        expect(shown).toContain(line);
    }
};

const chatText = async (player: Player): Promise<string[]> => (await player.look(0)).chat.map(line => line.text);

/**
 * The crew the scene needs, where 2004Scape's maps put them: Seaman Lorris at Port Sarim, a customs officer at Musa
 * Point. The world's own come from the 2004Scape spawn import.
 */
const LORRIS = 377;
const CUSTOMS_OFFICER = 380;
const crew = async (scene: Scene): Promise<void> => {
    await scene.spawnNpc('rs:seaman_lorris', { x: 3028, y: 3221 });
    await scene.spawnNpc('rs:customs_officer', { x: 2955, y: 3146 });
};

/**
 * Talks to the nearest NPC with this id that the client draws on screen, and plays the conversation through with
 * these choices.
 */
const talkTo = async (player: Player, chat: Conversation, npcId: number, choices: string[], option = 'Talk-to'): Promise<string[]> => {
    const look = await player.look(10);
    const { x, y } = look.self.position;
    const npcs = look.entities
        .filter(entity => entity.type === 'npc' && entity.id === npcId)
        .sort((a, b) => Math.max(Math.abs(a.at.x - x), Math.abs(a.at.y - y)) - Math.max(Math.abs(b.at.x - x), Math.abs(b.at.y - y)));
    for (const npc of npcs) {
        try {
            await player.click(npc.ref, option);
        } catch (error) {
            if (String(error).includes('not on screen')) {
                continue;
            }
            throw error;
        }
        return chat.through(choices);
    }
    throw new Error(`no npc ${npcId} on screen`);
};

const crossPlank = async (player: Player, time: Lockstep, objectId: number): Promise<void> => {
    const plank = (await player.look(6)).entities.find(entity => entity.type === 'object' && entity.id === objectId);
    if (!plank) {
        throw new Error(`no gangplank ${objectId} in sight`);
    }
    await player.click(plank.ref, 'Cross');
    await time.advance(8);
};

describe('the Karamja ship', () => {
    let scene: Scene;
    let player: Player;
    let time: Lockstep;
    let me: ServerPlayer;
    let chat: Conversation;

    /** The server's messages to the player and its teleports of them, by tick. */
    const messages: { tick: number; text: string }[] = [];
    const moves: { tick: number; to: string }[] = [];

    const coins = (): number => me.inventory.amount(COINS);
    const at = (): string => `${me.position.x},${me.position.y},${me.position.level}`;

    /**
     * Follows a voyage paid with `paid`: what the player sees while at sea, and the ticks from the payment to their
     * arrival on the deck.
     */
    const voyage = async (paid: string, deck: string): Promise<{ ticks: number; sea: { screen: number | null; tabs: number[] } }> => {
        const shown = (await player.look(0)).interfaces;
        const sea = { screen: shown.screen, tabs: shown.tabs };
        for (let i = 0; i < 20 && at() !== deck; i++) {
            await time.advance(1);
        }
        // The last one: the fare's line is the same there and back
        const paidAt = messages.filter(message => message.text === paid).at(-1)!.tick;
        const arrivedAt = moves.find(move => move.to === deck && move.tick >= paidAt)!.tick;
        return { ticks: arrivedAt - paidAt, sea };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 31 });
        await crew(scene);
        scene.placePlayer({
            at: { x: 3029, y: 3219 },
            inventory: [
                { itemId: COINS, amount: 100 },
                { itemId: gameId('rs:karamjan_rum'), amount: 1 },
            ],
        });
        ({ player, time } = await scene.begin());
        me = scene.world.findPlayer(scene.username)!;
        const sendMessage = me.sendMessage.bind(me) as (...args: unknown[]) => Promise<boolean>;
        me.sendMessage = ((...args: unknown[]) => {
            messages.push({ tick: time.tick, text: String(args[0]) });
            return sendMessage(...args);
        }) as ServerPlayer['sendMessage'];
        const teleport = me.teleport.bind(me);
        me.teleport = (...args: Parameters<ServerPlayer['teleport']>) => {
            const [to] = args;
            moves.push({ tick: time.tick, to: `${to.x},${to.y},${to.level}` });
            return teleport(...args);
        };
        chat = new Conversation(player, time);
        await time.advance(2);
    }, 120_000);

    afterAll(async () => {
        await scene.destroy();
    });

    let out: { ticks: number; sea: { screen: number | null; tabs: number[] } };

    it("pays Seaman Lorris 30 coins and sails to Karamja's deck, the ship journey shown and the tabs put away", async () => {
        const said = await talkTo(player, chat, LORRIS, ['Yes please.']);
        expectSaid(said, ['Do you want to go on a trip to Karamja?', 'The trip will cost you 30 coins.', 'Yes please.']);
        expect(coins()).toBe(70);
        out = await voyage('You pay 30 coins and board the ship.', '2956,3143,1');
        expect(at()).toBe('2956,3143,1');
        expect(out.sea.screen).toBe(SHIP_JOURNEY);
        expect(out.sea.tabs.filter((tab, index) => tab !== -1 && index !== FRIENDS && index !== IGNORE)).toEqual([]);
        expect(await chatText(player)).toContain('You pay 30 coins and board the ship.');
    }, 120_000);

    it('is at sea for nine ticks, as recorded', () => {
        expect(out.ticks).toBe(VOYAGE_TICKS);
    });

    it('arrives to "The ship arrives at Karamja.", the tabs back', async () => {
        await chat.until('The ship arrives at Karamja.');
        const shown = (await player.look(0)).interfaces;
        expect(shown.screen).toBeNull();
        expect(shown.tabs.filter(tab => tab !== -1).length).toBeGreaterThan(2);
        await chat.click('Click here to continue');
    }, 60_000);

    it('crosses the gangplank ashore at Musa Point, walking onto the plank and put on the quay a tick later', async () => {
        const before = moves.length;
        await crossPlank(player, time, 2082);
        expect(at()).toBe('2956,3146,0');
        // The step onto the plank is a walk, as recorded (cap1434 t2556): one teleport, the quay's
        expect(moves.slice(before).map(move => move.to)).toEqual(['2956,3146,0']);
    }, 60_000);

    it('has the rum confiscated by the customs officer, and does not sail', async () => {
        const said = await talkTo(player, chat, CUSTOMS_OFFICER, ['Can I journey on this ship?', 'Search away, I have nothing to hide.']);
        expectSaid(said, ['Aha, trying to smuggle rum are we?', "Umm... it's for personal use?"]);
        expect(me.inventory.has(gameId('rs:karamjan_rum'))).toBe(false);
        expect(await chatText(player)).toEqual(
            expect.arrayContaining([
                'The customs officer confiscates your rum.',
                'You will need to find some way to smuggle it off the island...',
            ]),
        );
        expect(coins()).toBe(70);
        expect(at()).toBe('2956,3146,0');
    }, 120_000);

    it('pays the customs officer 30 coins, searched with nothing to hide, and sails to Port Sarim', async () => {
        const said = await talkTo(player, chat, CUSTOMS_OFFICER, [
            'Can I journey on this ship?',
            'Why?',
            'Search away, I have nothing to hide.',
            'Ok.',
        ]);
        expectSaid(said, ['You need to be searched before you can board.']);
        expect(coins()).toBe(40);
        const back = await voyage('You pay 30 coins and board the ship.', '3032,3217,1');
        expect(at()).toBe('3032,3217,1');
        expect(back.ticks).toBe(VOYAGE_TICKS);
        // One line for the officer's fare (Lost City's $sail_msg, the wiki), not the sailors' two
        const lines = await chatText(player);
        expect(lines).toContain('You pay 30 coins and board the ship.');
        expect(lines).not.toContain('You pay 30 coins...');
        await chat.until('The ship arrives at Port Sarim.');
        await chat.click('Click here to continue');
    }, 120_000);

    it('crosses ashore at Port Sarim, and aboard again without sailing', async () => {
        await crossPlank(player, time, 2084);
        expect(at()).toBe('3029,3217,0');
        await crossPlank(player, time, 2083);
        expect(at()).toBe('3032,3217,1');
        expect(await chatText(player)).toEqual(
            expect.arrayContaining(['You board the ship.', 'You must speak to one of the sailors before it will set sail.']),
        );
    }, 60_000);
});

describe('the Karamja ship, short of the fare', () => {
    let scene: Scene;

    afterAll(async () => {
        await scene.destroy();
    });

    it('turns down a player with fewer than 30 coins, who stays ashore', async () => {
        scene = await Scene.create({ seed: 32 });
        await crew(scene);
        scene.placePlayer({ at: { x: 3029, y: 3219 }, inventory: [{ itemId: COINS, amount: 29 }] });
        const { player, time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        await time.advance(2);
        const said = await talkTo(player, new Conversation(player, time), LORRIS, ['Yes please.']);
        expect(said.join(' ')).toContain("Oh dear, I don't seem to have enough money.");
        await time.advance(10);
        expect(me.inventory.amount(COINS)).toBe(29);
        expect(me.position.level).toBe(0);
    }, 180_000);
});

describe("the Karamja ship's Pay-fare, before Pirate's Treasure is done", () => {
    let scene: Scene;

    afterAll(async () => {
        await scene.destroy();
    });

    it('is refused, and Seaman Lorris names his price at once; the customs officer searches and confiscates the rum', async () => {
        scene = await Scene.create({ seed: 33 });
        await crew(scene);
        scene.placePlayer({
            at: { x: 3029, y: 3219 },
            inventory: [
                { itemId: COINS, amount: 60 },
                { itemId: gameId('rs:karamjan_rum'), amount: 1 },
            ],
        });
        const { player, time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        const chat = new Conversation(player, time);
        const at = (): string => `${me.position.x},${me.position.y},${me.position.level}`;
        await time.advance(2);
        const told = jest.spyOn(me, 'sendMessage');
        const refusals = () => told.mock.calls.filter(([line]) => String(line).startsWith('You may only use the Pay-fare option')).length;

        const out = await talkTo(player, chat, LORRIS, ['Yes please.'], 'Pay-fare');
        expectSaid(out, ['The trip to Karamja will cost you 30 coins.']);
        expect(out.join(' ')).not.toContain('Do you want to go on a trip');
        expect(refusals()).toBe(1);
        for (let i = 0; i < 20 && at() !== '2956,3143,1'; i++) {
            await time.advance(1);
        }
        await chat.until('The ship arrives at Karamja.');
        await chat.click('Click here to continue');
        expect(me.inventory.amount(COINS)).toBe(30);

        await crossPlank(player, time, 2082);
        const searched = await talkTo(
            player,
            chat,
            CUSTOMS_OFFICER,
            ['Can I journey on this ship?', 'Search away, I have nothing to hide.'],
            'Pay-fare',
        );
        expectSaid(searched, ['Aha, trying to smuggle rum are we?']);
        expect(refusals()).toBe(2);
        expect(me.inventory.has(gameId('rs:karamjan_rum'))).toBe(false);
        expect(me.inventory.amount(COINS)).toBe(30);
        expect(at()).toBe('2956,3146,0');
    }, 240_000);
});

describe("Brimhaven's customs officers", () => {
    let scene: Scene;

    afterAll(async () => {
        await scene.destroy();
    });

    it('search the player and sail them to Ardougne, where they walk ashore', async () => {
        scene = await Scene.create({ seed: 34 });
        await scene.spawnNpc('rs:customs_officer', { x: 2772, y: 3227 });
        // Captain Barnaby as he stands on the map: an NPC without a name that takes his form
        await scene.spawnNpc('rs:unnamed_381', { x: 2679, y: 3275 });
        // On the pier, beside the officer (the pier is one tile wide, fenced either side)
        scene.placePlayer({ at: { x: 2772, y: 3229 }, inventory: [{ itemId: COINS, amount: 30 }] });
        const { player, time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        const chat = new Conversation(player, time);
        await time.advance(2);
        await talkTo(player, chat, CUSTOMS_OFFICER, ['Can I journey on this ship?', 'Search away, I have nothing to hide.', 'Ok.']);
        for (let tick = 0; tick < 14 && me.position.level !== 1; tick++) {
            await time.advance(1);
        }
        expect([me.position.x, me.position.y, me.position.level]).toEqual([2683, 3268, 1]);
        await chat.until('The ship arrives at Ardougne.');
        await time.advance(1);
        await chat.click('Click here to continue');
        // Ashore by the Ardougne ship's plank (brimhavenshipplank_off, at 2683,3269)
        await crossPlank(player, time, 2086);
        expect(me.position.level).toBe(0);

        // And back again, with Captain Barnaby
        me.giveItem({ itemId: COINS, amount: 30 });
        const barnaby = (await player.look(12)).entities.find(entity => entity.name === 'Captain Barnaby')!;
        const said = await talkTo(player, chat, barnaby.id!, ['Yes please.']);
        expectSaid(said, ['Do you want to go on a trip to Brimhaven?', 'The trip will cost you 30 coins.']);
        for (let tick = 0; tick < 14 && me.position.x === 2683; tick++) {
            await time.advance(1);
        }
        for (let tick = 0; tick < 14 && me.position.level !== 1; tick++) {
            await time.advance(1);
        }
        expect([me.position.x, me.position.y, me.position.level]).toEqual([2775, 3234, 1]);
        expect(me.inventory.amount(COINS)).toBe(0);
        await chat.until('The ship arrives at Brimhaven.');
        await time.advance(1);
        await chat.click('Click here to continue');
        await crossPlank(player, time, 2088);
        expect(me.position.level).toBe(0);
    }, 240_000);
});
