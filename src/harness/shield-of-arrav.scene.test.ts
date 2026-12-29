import { findItem } from '@engine/config/config-handler';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel, WidgetView } from './player';
import { Scene } from './scene';
import { readJournal, talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { walkOnFoot } from './util/walk-on-foot';

/**
 * Shield of Arrav played through two clients, as the quest means it: the first player takes the Phoenix Gang's route
 * (Reldo, the book from the palace bookcase, Baraek's 20 coins, Straven at the hideout door, Jonny the Beard killed
 * for his report, a relog, the weapon-store key, the hideout's chest), the second the Black Arm Gang's (the tramp,
 * Katrine, the key traded over to steal two crossbows past the Weaponsmaster, Katrine's door and cupboard). The
 * halves change hands by trade, the Curator writes two certificates, one is traded back, and each player claims 600
 * coins from King Roald, who completes the quest for both.
 */
describe('Shield of Arrav', () => {
    const SEED = 113;
    const QUEST = 'rs:shield_of_arrav';
    const QUEST_NAME = 'Shield of Arrav';
    const INVENTORY_TAB = 3;
    const QUEST_TAB = 2;
    /** The quest's line in the quest tab (widget 274, line 39). */
    const QUEST_LINE = (274 << 16) | 39;
    // The cache's red, and the engine's yellow and green as they survive the packet's 16-bit colour
    const RED = 'f00000';
    const YELLOW = 'f8f800';
    const GREEN = '08f800';

    const BY_RELDO = { x: 3210, y: 3493, level: 0 };
    const BOOKCASE = 'object:2402@3212,3493';
    const BY_BARAEK = { x: 3218, y: 3433, level: 0 };
    /** Outside the Phoenix Gang's door underground, beside Straven. */
    const BY_STRAVEN = { x: 3247, y: 9780, level: 0 };
    const HIDEOUT_DOOR = 'object:2397@3247,9779';
    const OPEN_DOOR = 1532;
    /** The gangs' doors: XUJMpARk6BI (26 February 2013) 6:35.2, 13:19.6, 14:43.7, and OSRS recording 1710. */
    const NICEDOOR_OPEN = 81;
    const HIDEOUT_LADDER_UP = 'object:2405@3244,9783';
    const HIDEOUT_LADDER_DOWN = 'object:1754@3244,3383';
    const HIDEOUT_LADDER_TOP = { x: 3243, y: 3383 };
    const BY_CHEST = { x: 3235, y: 9762, level: 0 };
    const BY_JONNY = { x: 3224, y: 3396, level: 0 };
    const BY_TRAMP = { x: 3209, y: 3390, level: 0 };
    const BY_KATRINE = { x: 3185, y: 3386, level: 0 };
    const BLACK_ARM_DOOR = 'object:2399@3185,3388';
    const BLACK_ARM_STAIRS = 'object:1722@3188,3389';
    const BLACK_ARM_STAIRS_DOWN = 'object:1723@3188,3390';
    /** West of the cupboard, the side its doors open to (the cache's approach sides, turned with it). */
    const BY_CUPBOARD = { x: 3188, y: 3386, level: 1 };
    const CUPBOARD = { x: 3189, y: 3385 };
    const OUTSIDE_WEAPON_STORE = { x: 3251, y: 3386, level: 0 };
    const WEAPON_STORE_DOOR = 'object:2398@3251,3385';
    const WEAPON_STORE_LADDER = 'object:1747@3252,3384';
    /** Where 2004scape's map lays the two crossbows, upstairs in the store. */
    const CROSSBOWS_AT = [
        { x: 3243, y: 3383, level: 1 },
        { x: 3245, y: 3385, level: 1 },
    ];
    const BY_CURATOR = { x: 3255, y: 3443, level: 0 };
    const BY_KING = { x: 3222, y: 3474, level: 0 };
    /** The trade screens (as player-trade.scene.test.ts finds them). */
    const OFFER_SCREEN = 335;
    const CONFIRM_SCREEN = 334;
    const SIDE_PANEL = 336 << 16;
    const OFFER_ACCEPT = `widget:${(OFFER_SCREEN << 16) | 96}`;
    const CONFIRM_ACCEPT = `widget:${(CONFIRM_SCREEN << 16) | 101}`;
    const BOOK_INTERFACE = 26;
    const NEXT_PAGE = `widget:${(BOOK_INTERFACE << 16) | 66}`;

    let scene: Scene;
    let time: Lockstep;
    let first: Hand;
    let second: Hand;

    const id = (key: string) => findItem(key)!.gameId;
    /** The chatbox messages a client was sent. */
    const messages = (observations: Observation[]): string[] =>
        observations
            .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
            .map(observation => String(observation.message));

    /** One player's hands on their client, and their server-side self to check. */
    interface Hand {
        channel: PlayerChannel;
        server: () => Player;
        stage: () => number | 'complete';
        held: (key: string) => number;
        goTo: (at: { x: number; y: number; level: number }) => Promise<void>;
        talkTo: (name: string, choices?: string[]) => Promise<string>;
        use: (key: string) => Promise<void>;
        useOn: (key: string, ref: string) => Promise<string[]>;
        clickAndHear: (ref: string, option: string, choices?: string[]) => Promise<string>;
        clickAndSee: (ref: string, option: string, ticks?: number) => Promise<string[]>;
        /** The sounds of the last clickAndSee. */
        sounds: number[];
        journal: () => Promise<{ text: string; clipped: string[] }>;
        questLineColour: () => Promise<string | undefined>;
    }

    /** `client` is the client's place in the scene: 0 for the first player, 1 for the second. */
    const hand = (client: number, channel: () => PlayerChannel, username: () => string): Hand => {
        const server = () => scene.world.findPlayer(username())!;
        const npcInReach = async (name: string, option: string) => {
            for (let tries = 0; ; tries++) {
                const npc = (await channel().look(10)).entities.find(seen => seen.type === 'npc' && seen.name === name);
                const menu = npc
                    ? await channel()
                          .menuFor(npc.ref)
                          .catch(() => null)
                    : null;
                const row = menu?.menu.find(each => each.option.startsWith(option));
                if (npc && row) {
                    return { npc, row };
                }
                if (tries === 20) {
                    throw new Error(`${name} never came within ${username()}'s reach for ${option}.`);
                }
                // In view but off the screen's edge, or behind something: the camera swings round, as a player turns it
                if (npc && !menu) {
                    await channel().camera('left', 20);
                }
                await time.advance(2);
            }
        };
        /** Swings the camera round, as a player turns it, until the object's option is under the cursor: scenery in front may hide it. */
        const objectInReach = async (ref: string, option: string) => {
            for (let tries = 0; tries < 8; tries++) {
                const menu = await channel()
                    .menuFor(ref)
                    .catch(() => null);
                if (menu?.menu.some(row => row.option === option)) {
                    return;
                }
                await channel().camera('left', 45);
                await time.advance(1);
            }
        };
        /** Clicks, then plays through the conversation that follows. */
        const clickAndHear = async (ref: string, option: string, choices: string[] = []) => {
            await objectInReach(ref, option);
            await channel().click(ref, option);
            const said = await talkThrough(channel(), time, choices, 300);
            await time.advance(1);
            return said;
        };
        /** Clicks, and gathers the chatbox's messages over the ticks that follow. */
        const sounds: number[] = [];
        const clickAndSee = async (ref: string, option: string, ticks = 6) => {
            sounds.length = 0;
            await objectInReach(ref, option);
            await channel().click(ref, option);
            const said: string[] = [];
            for (let tick = 0; tick < ticks; tick++) {
                const seen = (await time.advanceAll(1))[client];
                said.push(...messages(seen));
                sounds.push(...seen.filter(o => o.type === 'message.PlaySound').map(o => Number(o.soundId)));
            }
            return said;
        };
        const use = async (key: string) => {
            await channel().openTab(INVENTORY_TAB);
            await time.advance(1);
            await channel().click(`item:${server().inventory.findIndex(id(key))}`, 'Use');
            await time.advance(1);
        };
        return {
            channel: channel(),
            server,
            stage: () => {
                const quest = server().getQuest(QUEST);
                return quest.complete ? 'complete' : quest.progress;
            },
            held: (key: string) => server().inventory.amount(id(key)),
            goTo: async at => {
                server().teleport(new Position(at.x, at.y, at.level));
                await time.advance(3);
            },
            talkTo: async (name, choices = []) => {
                const { npc } = await npcInReach(name, 'Talk-to');
                await channel().click(npc.ref, 'Talk-to');
                const said = await talkThrough(channel(), time, choices, 300);
                await time.advance(1);
                return said;
            },
            use,
            useOn: async (key, ref) => {
                await use(key);
                const row = (await channel().menuFor(ref)).menu.find(each => each.option.startsWith('Use'))!;
                return clickAndSee(ref, row.option);
            },
            clickAndHear,
            clickAndSee,
            sounds,
            journal: async () => {
                server().interfaceState.closeAllSlots();
                await time.advance(1);
                const read = await readJournal(channel(), time, QUEST_NAME);
                server().interfaceState.closeAllSlots();
                await time.advance(1);
                return read;
            },
            questLineColour: async () => {
                await channel().openTab(QUEST_TAB);
                await time.advance(2);
                const widgets = Object.values((await channel().interfaces()).widgets).flat();
                return widgets.find(widget => widget?.id === QUEST_LINE)?.color;
            },
        };
    };

    // The trade, as player-trade.scene.test.ts makes one: asked by one player, accepted from the other's chatbox
    const CLICK_TICKS = 3;
    const widgetById = async (channel: PlayerChannel, widgetId: number): Promise<WidgetView> => {
        const found = Object.values((await channel.interfaces()).widgets)
            .flat()
            .find(widget => widget?.id === widgetId);
        if (!found) {
            throw new Error(`Widget ${widgetId >> 16}:${widgetId & 0xffff} is not open`);
        }
        return found;
    };
    const offerSlot = async (channel: PlayerChannel, slot: number) => {
        const panel = await widgetById(channel, SIDE_PANEL);
        const x = panel.x + (slot % 4) * 42 + 16;
        const y = panel.y + Math.floor(slot / 4) * 36 + 16;
        const { menu } = await channel.menuAt(x, y);
        if (!menu[0]?.option.startsWith('Offer')) {
            throw new Error(`A click on slot ${slot} would do ${JSON.stringify(menu[0])}, not offer it`);
        }
        await channel.press(x, y);
        await time.advance(CLICK_TICKS);
    };
    const acceptFromChat = async (channel: PlayerChannel) => {
        for (let y = 330; y < 480; y += 6) {
            const { menu } = await channel.menuAt(100, y);
            if (menu[0]?.option === 'Accept trade') {
                await channel.press(100, y);
                await time.advance(CLICK_TICKS);
                return;
            }
        }
        throw new Error('No trade request in the chatbox');
    };
    /** `from` gives `to` the items, one of each slot found, by the trade screens. */
    const trade = async (from: Hand, to: Hand, keys: string[]) => {
        await to.goTo({ x: from.server().position.x + 1, y: from.server().position.y, level: from.server().position.level });
        const other = (await from.channel.look(3)).entities.find(
            entity => entity.type === 'player' && entity.name?.toLowerCase() === to.server().username.toLowerCase(),
        );
        await from.channel.click(other!.ref, 'Trade with');
        await time.advance(CLICK_TICKS);
        await acceptFromChat(to.channel);
        for (const key of keys) {
            // The offer's slot is the item's place in the inventory, which the offer screen's panel mirrors
            await offerSlot(from.channel, from.server().inventory.findIndex(id(key)));
        }
        await from.channel.click(OFFER_ACCEPT);
        await time.advance(CLICK_TICKS);
        await to.channel.click(OFFER_ACCEPT);
        await time.advance(CLICK_TICKS);
        await from.channel.click(CONFIRM_ACCEPT);
        await time.advance(CLICK_TICKS);
        await to.channel.click(CONFIRM_ACCEPT);
        await time.advance(CLICK_TICKS);
    };

    /** Attacks an NPC until it dies, and waits out its death. */
    const kill = async (who: Hand, name: string, key: string) => {
        const npc = (await who.channel.look(10)).entities.find(seen => seen.type === 'npc' && seen.name === name)!;
        // He walks about the store, and off the screen's edge
        await clickInView(who.channel, time, npc.ref, 'Attack');
        for (
            let tick = 0;
            tick < 120 &&
            scene.world.npcList.some(
                each =>
                    each?.key === key &&
                    each.exists &&
                    each.position.level === who.server().position.level &&
                    Math.abs(each.position.x - who.server().position.x) < 12,
            );
            tick++
        ) {
            await time.advance(1);
        }
        await time.advance(4);
    };
    /** An item on the ground in the mouse's reach, the camera swung round until one is. */
    const groundItemInReach = async (who: Hand, itemKey: string): Promise<string> => {
        for (let tries = 0; tries < 12; tries++) {
            for (const item of (await who.channel.look(10)).groundItems.filter(each => each.id === id(itemKey))) {
                const menu = await who.channel.menuFor(item.ref).catch(() => null);
                if (menu?.menu.some(row => row.option.startsWith('Take'))) {
                    return item.ref;
                }
            }
            await who.channel.camera('left', 20);
            await time.advance(1);
        }
        throw new Error(`No ${itemKey} on the ground within ${who.server().username}'s reach.`);
    };
    const take = async (who: Hand, itemKey: string) => {
        await who.channel.click(await groundItemInReach(who, itemKey), 'Take');
        await time.advance(6);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED, leaveOutNpcSpawns: [] });
        const strong = { attack: 99, strength: 99, defence: 99, hitpoints: 99 };
        scene.placePlayer({ at: BY_RELDO, skills: strong, inventory: [{ itemId: id('rs:coins'), amount: 100 }] });
        scene.placeSecondPlayer({ at: BY_TRAMP, skills: strong, inventory: [{ itemId: id('rs:coins'), amount: 10 }] });
        const begun = await scene.begin();
        time = begun.time;
        first = hand(
            0,
            () => begun.player,
            () => scene.username,
        );
        second = hand(
            1,
            () => begun.second!,
            () => scene.secondUsername,
        );
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('starts red in the quest tab, and Reldo points the first player to the book', async () => {
        expect(await first.questLineColour()).toBe(RED);
        const said = await first.talkTo('Reldo', ["I'm in search of a quest."]);
        expect(said).toContain('Hello stranger.');
        expect(said).toContain("If you look in a book called 'The Shield of Arrav', you'll find a quest in there.");
        expect(first.stage()).toBe(1);
        expect(await first.questLineColour()).toBe(YELLOW);
        expect((await first.journal()).text).toContain('says there is a');
    }, 180_000);

    it('takes the book from the palace bookcase and reads it', async () => {
        const said = await first.clickAndHear(BOOKCASE, 'Check');
        expect(said).toContain("Aha! 'The Shield of Arrav'! Exactly what I was looking for.");
        expect(said).toContain('You take the book from the bookcase.');
        expect(first.held('rs:book')).toBe(1);

        await first.channel.openTab(INVENTORY_TAB);
        await time.advance(1);
        await first.channel.click(`item:${first.server().inventory.findIndex(id('rs:book'))}`, 'Read');
        await time.advance(2);
        const pages = async () =>
            ((await first.channel.interfaces()).widgets.screen ?? [])
                .filter(widget => widget.visible && widget.text)
                .map(widget => widget.text)
                .join(' ');
        expect((await first.channel.look(0)).interfaces.screen).toBe(BOOK_INTERFACE);
        // The first page runs over both of the interface's; the forward arrow turns to the other two
        expect(await pages()).toContain('by A. R. Wright');
        expect(await pages()).toContain('it was the prize piece in the royal museum of Varrock.');
        await first.channel.click(NEXT_PAGE);
        await time.advance(2);
        expect(await pages()).toContain('Phoenix Gang broke into the museum');
        expect(await pages()).toContain('The reward for the return of the shield still stands.');
        expect(first.stage()).toBe(2);
        first.server().interfaceState.closeAllSlots();
        await time.advance(1);
    }, 180_000);

    it('has Reldo send the player to Baraek, who takes 20 coins to name the hideout', async () => {
        let said = await first.talkTo('Reldo');
        expect(said).toContain("Ok. I've read the book. Do you know where I can find the Phoenix Gang?");
        expect(said).toContain('Baraek, the fur trader in the market place.');
        expect(first.stage()).toBe(3);

        await first.goTo(BY_BARAEK);
        said = await first.talkTo('Baraek', ['Can you tell me where I can find the Phoenix Gang?', 'Okay. Have 20 gold coins.']);
        expect(said).toContain("Sh sh sh, not so loud! You don't want to get me in trouble!");
        expect(said).toContain("They're operating there under the name of the VTAM Corporation.");
        expect([first.stage(), first.held('rs:coins')]).toEqual([4, 80]);
    }, 180_000);

    it('has Baraek look a fur over before he bids, and buy them one a tick', async () => {
        const server = first.server();
        [0, 1, 2].forEach(() => server.giveItem('rs:bear_fur'));
        expect(await first.talkTo('Baraek', ['Would you like to buy my fur?'])).toContain('You hand Baraek your fur to look at.');
        const bids = await talkThrough(first.channel, time, ['OK, here you go.'], 60);
        expect(bids).toContain("It's not in the best condition. I guess I could give you 12 coins for each one.");
        const counts: number[] = [];
        for (let tick = 0; tick < 8 && first.held('rs:bear_fur') > 0; tick++) {
            await time.advance(1);
            counts.push(first.held('rs:bear_fur'));
        }
        expect(await talkThrough(first.channel, time, [], 20)).toContain('Thanks!');
        expect(counts.every((left, at) => at === 0 || counts[at - 1] - left <= 1)).toBe(true);
        expect([first.held('rs:bear_fur'), first.held('rs:coins')]).toEqual([0, 80 + 3 * 12]);
        server.inventory.remove(server.inventory.findIndex(id('rs:coins')));
        server.giveItem({ itemId: id('rs:coins'), amount: 80 });
    }, 120_000);

    it('meets Straven at the locked door, who wants Jonny the Beard dead', async () => {
        await first.goTo(BY_STRAVEN);
        // Straven strolls about, and stops only who comes to it with him a tile away: otherwise it is a locked door, to be tried again
        const LOCKED = 'The door is securely locked.';
        for (let tries = 0; tries < 20 && (await first.clickAndSee(HIDEOUT_DOOR, 'Open', 2)).includes(LOCKED); tries++) {
            await time.advance(3);
        }
        const said = await talkThrough(first.channel, time, ['I know who you are!', "I'd like to offer you my services."], 300);
        expect(said).toContain('Only authorised personnel of the VTAM Corporation are allowed beyond this point.');
        expect(said).toContain('The name of the contact is Jonny the Beard.');
        expect(first.stage()).toBe(8);
        expect(first.server().position.y).toBe(BY_STRAVEN.y);
        // Up its ladder into the alley, not past Straven
        await first.clickAndSee(HIDEOUT_LADDER_UP, 'Climb-up', 8);
        expect(first.server().position).toMatchObject(HIDEOUT_LADDER_TOP);
    }, 180_000);

    it('kills Jonny the Beard for his report, keeps it over a relog, and joins the Phoenix Gang', async () => {
        await first.goTo(BY_JONNY);
        await kill(first, 'Jonny the beard', 'rs:jonny_the_beard');
        await take(first, 'rs:scroll');
        expect(first.held('rs:scroll')).toBe(1);

        await scene.relog(time);
        await time.advance(2);
        expect(first.stage()).toBe(8);
        const read = await first.journal();
        expect(read.text).toContain('should take this');
        expect(read.clipped).toEqual([]);

        await first.goTo({ ...HIDEOUT_LADDER_TOP, level: 0 });
        await first.clickAndSee(HIDEOUT_LADDER_DOWN, 'Climb-down', 8);
        expect(first.server().position.y).toBeGreaterThan(6400);
        const said = await first.talkTo('Straven');
        expect(said).toContain('I have the intelligence report!');
        expect(said).toContain('Straven hands you a key.');
        expect([first.stage(), first.held('rs:scroll'), first.held('rs:key:759')]).toEqual([9, 0, 1]);
    }, 300_000);

    it('lets the Phoenix through the door, to the chest and its half of the shield', async () => {
        expect(await first.clickAndSee(HIDEOUT_DOOR, 'Open')).toContain('The door automatically opens for you.');
        expect(first.server().position.y).toBe(9779);

        await first.goTo(BY_CHEST);
        await first.channel.click('object:2403@3235,9761', 'Open');
        for (
            let tick = 0;
            tick < 10 &&
            !((await first.channel.menuFor('object:2404@3235,9761').catch(() => null))?.menu ?? []).some(row => row.option === 'Search');
            tick++
        ) {
            await time.advance(1);
        }
        const said = await first.clickAndHear('object:2404@3235,9761', 'Search');
        expect(said).toContain('You search the chest.');
        expect(said).toContain('You find half a shield, which you take.');
        expect(first.held('rs:broken_shield')).toBe(1);

        // From beside the door's own tile it stands open from the message on, three ticks: iWb7Oj_H8bs, 1:58.0 to 1:59.7
        await walkOnFoot(first.channel, time, { x: 3248, y: 9779 });
        await first.channel.click(HIDEOUT_DOOR, 'Open');
        const at = { said: -1, open: -1, shut: -1, heard: -1 };
        for (let tick = 0; tick < 8; tick++) {
            const seen = (await time.advanceAll(1))[0];
            at.said = messages(seen).includes('The door automatically opens for you.') ? tick : at.said;
            at.heard = seen.some(o => o.type === 'message.PlaySound' && Number(o.soundId) === NICEDOOR_OPEN) ? tick : at.heard;
            at.open = seen.some(o => o.type === 'message.CreateObject' && Number(o.id) === OPEN_DOOR) ? tick : at.open;
            at.shut = seen.some(o => o.type === 'message.CreateObject' && Number(o.id) === 2397) ? tick : at.shut;
        }
        expect(at.said).toBeGreaterThan(-1);
        expect([at.heard - at.said, at.open - at.said, at.shut - at.said]).toEqual([0, 0, 3]);
        expect(first.server().position.y).toBe(9780);
    }, 180_000);

    it('starts the second player with the tramp, and Katrine asks for two Phoenix crossbows', async () => {
        let said = await second.talkTo('Tramp', ['Is there anything down this alleyway?', 'Do you think they would let me join?']);
        expect(said).toContain("You'll find a lady down there called Katrine.");
        expect(second.stage()).toBe(100);

        await second.goTo(BY_KATRINE);
        said = await second.talkTo('Katrine', [
            "I've heard you're the Black Arm Gang.",
            'It was the tramp outside.',
            'I want to become a member of your gang.',
            "Well, you can give me a try can't you?",
            'Ok, no problem.',
        ]);
        expect(said).toContain('Remind me to send someone to kill him.');
        expect(said).toContain("We're fresh out of crossbows");
        expect(second.stage()).toBe(200);
        expect((await second.journal()).text).toContain('to infiltrate the Phoenix Gang.');

        expect(await second.clickAndSee(BLACK_ARM_DOOR, 'Open', 12)).toContain('This door seems to be locked from the inside.');
    }, 180_000);

    it('has the Phoenix trade the weapon-store key to the Black Arm, who steals the crossbows past the Weaponsmaster', async () => {
        await first.goTo(OUTSIDE_WEAPON_STORE);
        await trade(first, second, ['rs:key:759']);
        expect([first.held('rs:key:759'), second.held('rs:key:759')]).toEqual([0, 1]);
        expect((await second.journal()).text).toContain("Phoenix Gang's Weapon Stash");

        await second.goTo(OUTSIDE_WEAPON_STORE);
        expect(await second.clickAndSee(WEAPON_STORE_DOOR, 'Open')).toContain('The door is securely locked.');
        // OSRS 3218 t1367
        expect(second.sounds).toEqual([2402]);
        expect(await second.useOn('rs:key:759', WEAPON_STORE_DOOR)).toContain('You unlock the door.');
        expect(second.server().position.y).toBe(3385);

        await second.clickAndSee(WEAPON_STORE_LADDER, 'Climb-up');
        expect(second.server().position.level).toBe(1);

        // The store's two crossbows lie where the world's item spawns put them (2004scape's map)
        for (const at of CROSSBOWS_AT) {
            expect(
                scene.world.globalInstance
                    .getTileModifications(new Position(at.x, at.y, at.level))
                    .mods.worldItems.some(item => item.itemId === id('rs:phoenix_crossbow')),
            ).toBe(true);
        }
        expect(await second.clickAndHear(await groundItemInReach(second, 'rs:phoenix_crossbow'), 'Take')).toContain('Stop! thief!');
        expect(second.held('rs:phoenix_crossbow')).toBe(0);

        await kill(second, 'Weaponsmaster', 'rs:weaponsmaster');
        for (let each = 0; each < CROSSBOWS_AT.length; each++) {
            await take(second, 'rs:phoenix_crossbow');
        }
        expect(second.held('rs:phoenix_crossbow')).toBe(2);

        await second.goTo({ x: 3251, y: 3384, level: 0 });
        expect(await second.clickAndSee(WEAPON_STORE_DOOR, 'Open', 8)).toContain('You slip out through the door.');
        expect(second.sounds).toContain(NICEDOOR_OPEN);
        expect(second.server().position.y).toBe(3386);
    }, 300_000);

    it('lets the Black Arm into the gang for the crossbows, and up to the cupboard with the other half', async () => {
        await second.goTo(BY_KATRINE);
        const said = await second.talkTo('Katrine');
        expect(said).toContain('You give the crossbows to Katrine.');
        expect([second.stage(), second.held('rs:phoenix_crossbow')]).toEqual([300, 0]);

        // Katrine wanders, so the player may finish talking a few tiles from the door: time to walk there
        expect(await second.clickAndSee(BLACK_ARM_DOOR, 'Open', 12)).toContain(
            'You hear heavy bolts being drawn back as the door is unlocked.',
        );
        expect(second.sounds).toContain(NICEDOOR_OPEN);
        expect(second.server().position.y).toBe(3388);
        await second.clickAndSee(BLACK_ARM_STAIRS, 'Climb-up');
        expect(second.server().position.level).toBe(1);

        await second.goTo(BY_CUPBOARD);
        await second.channel.click(`object:2400@${CUPBOARD.x},${CUPBOARD.y}`, 'Open');
        for (
            let tick = 0;
            tick < 10 &&
            !((await second.channel.menuFor(`object:2401@${CUPBOARD.x},${CUPBOARD.y}`).catch(() => null))?.menu ?? []).some(
                row => row.option === 'Search',
            );
            tick++
        ) {
            await time.advance(1);
        }
        expect(await second.clickAndHear(`object:2401@${CUPBOARD.x},${CUPBOARD.y}`, 'Search')).toContain(
            'You find half a shield, which you take.',
        );
        expect(second.held('rs:broken_shield:765')).toBe(1);

        // Down the stairs, and out past the bolts
        await second.clickAndSee(BLACK_ARM_STAIRS_DOWN, 'Climb-down', 12);
        expect(second.server().position.level).toBe(0);
        await second.clickAndSee(BLACK_ARM_DOOR, 'Open', 12);
        expect(second.server().position.y).toBe(3387);
    }, 180_000);

    it('keeps each gang closed to the other’s member', async () => {
        await first.goTo(BY_KATRINE);
        expect(await first.talkTo('Katrine')).toContain("You've got some guts coming here, Phoenix");
        expect((await first.journal()).text).not.toContain('Katrine');
    }, 120_000);

    it('has Straven refuse the report from a Black Arm, who was once let into both gangs for it', async () => {
        const quest = second.server().getQuest(QUEST);
        second.server().setQuestProgress(QUEST, 308);
        second.server().giveItem(id('rs:scroll'));
        await second.goTo(BY_STRAVEN);
        const straven = (await second.channel.look(10)).entities.find(seen => seen.type === 'npc' && seen.name === 'Straven')!;
        await second.useOn('rs:scroll', straven.ref);
        expect(await talkThrough(second.channel, time, [], 300)).toContain('Black Arm dog!');
        expect([quest.progress, second.held('rs:scroll')]).toEqual([308, 1]);
        second.server().inventory.removeFirst(id('rs:scroll'));
        second.server().setQuestProgress(QUEST, 300);
    }, 120_000);

    it('makes a Phoenix alone of whoever a save has in both, and lets them out of the other hideout', async () => {
        first.server().setQuestProgress(QUEST, 309);
        await first.goTo(BY_STRAVEN);
        expect(await first.talkTo('Straven', ["Where's the Black Arm Gang hideout?"])).toContain('Greetings fellow gang member.');
        await first.goTo({ x: 3185, y: 3388, level: 0 });
        await first.clickAndSee(BLACK_ARM_DOOR, 'Open', 12);
        expect(first.server().position.y).toBe(3387);
        expect(await first.clickAndSee(BLACK_ARM_DOOR, 'Open', 6)).toContain('This door seems to be locked from the inside.');
        // The rest is played so: the curator, the king and the journal take them for a Phoenix
    }, 120_000);

    it('has the Curator write two certificates for the whole shield, and each player claim 600 coins', async () => {
        await second.goTo(BY_CURATOR);
        await trade(second, first, ['rs:broken_shield:765']);
        await first.goTo(BY_CURATOR);
        let said = await first.talkTo('Curator');
        expect(said).toContain('The curator writes out two certificates.');
        expect([first.held('rs:broken_shield'), first.held('rs:broken_shield:765'), first.held('rs:certificate')]).toEqual([0, 0, 2]);
        expect((await first.journal()).text).toContain('I should now give one to a');

        await trade(first, second, ['rs:certificate']);
        expect([first.held('rs:certificate'), second.held('rs:certificate')]).toEqual([1, 1]);

        for (const who of [first, second]) {
            await who.goTo(BY_KING);
            const coins = who.held('rs:coins');
            said = await who.talkTo('King Roald');
            expect(said).toContain('That comes to exactly 600 gold coins!');
            expect(who.stage()).toBe('complete');
            expect([who.held('rs:certificate'), who.held('rs:coins') - coins]).toEqual([0, 600]);
            expect(who.server().getQuestPoints()).toBe(1);
            who.server().interfaceState.closeAllSlots();
            await time.advance(1);
            const read = await who.journal();
            expect(read.text).toContain('QUEST COMPLETE!');
            expect(read.clipped).toEqual([]);
            expect(await who.questLineColour()).toBe(GREEN);
        }
        expect((await first.journal()).text).toContain('I searched the Phoenix Gang Headquarters and found half of the Shield of Arrav.');
        expect((await second.journal()).text).toContain(
            'I searched the Black Arm Gang Headquarters and found half of the Shield of Arrav.',
        );
    }, 300_000);
});
