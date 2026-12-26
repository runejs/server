import { loadPlayerSave } from '@engine/world/actor/player/player-data';
import { hitpointsOf, isDying } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import type { PlayerChannel, WidgetView } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { expectServerError } from './util/server-errors';

/**
 * Two players trading through their clients, on the 435 trade screens: "Trade with", the request accepted from the
 * chatbox line, items offered and taken back on the offer screen (335, side panel 336), both accepts there and on the
 * confirm screen (334). Declining either screen, a full inventory and an untradeable item move nothing; nor does a
 * logout between the two confirm accepts, in the live world or in the save.
 *
 * The harness clicks an item in a trade panel by its place on screen, as it points at items by ref only in the inventory
 * tab: a left click (press) for Offer 1 and Remove 1, the right-click menu (menuPick) for the other amounts.
 */
const OFFER_SCREEN = 335;
const SIDE_PANEL = 336;
const CONFIRM_SCREEN = 334;
const YOUR_OFFER = (OFFER_SCREEN << 16) | 91;
const THEIR_OFFER = (OFFER_SCREEN << 16) | 92;
const PANEL = SIDE_PANEL << 16;
const OFFER_ACCEPT = `widget:${(OFFER_SCREEN << 16) | 96}`;
const OFFER_DECLINE = `widget:${(OFFER_SCREEN << 16) | 98}`;
const CONFIRM_ACCEPT = `widget:${(CONFIRM_SCREEN << 16) | 101}`;
const CONFIRM_DECLINE = `widget:${(CONFIRM_SCREEN << 16) | 103}`;
const INVENTORY_TAB = 3;
// A widget click is answered by the server a tick later; two clients take a little longer to show it
const CLICK_TICKS = 3;

const COINS = 995;
const BRONZE_SWORD = 1277;
const LOBSTER = 379;
// rs:silverlight, marked tradable: false
const SILVERLIGHT = 2402;

const named = (name: string) => (entity: { type: string; name: string | null }) =>
    entity.type === 'player' && entity.name?.toLowerCase() === name;

interface Pair {
    scene: Scene;
    player: PlayerChannel;
    second: PlayerChannel;
    time: Lockstep;
}

/** The two players' inventories as the server holds them, as [id, amount] per item, empty slots left out. */
const held = ({ scene }: Pair, username: string): [number, number][] =>
    scene.world
        .findPlayer(username)!
        .inventory.items.filter(item => item !== null)
        .map(item => [item!.itemId, item!.amount]);

const chatOf = async (channel: PlayerChannel): Promise<string[]> => (await channel.look(1)).chat.map(line => line.text);

const widgetById = async (channel: PlayerChannel, id: number): Promise<WidgetView> => {
    const views = await channel.interfaces();
    const found = Object.values(views.widgets)
        .flat()
        .find(widget => widget?.id === id);
    if (!found) {
        throw new Error(`Widget ${id >> 16}:${id & 0xffff} is not open`);
    }
    return found;
};

/** Left-clicks an item slot of an item panel, after checking the click does what it is meant to. */
const clickSlot = async (pair: Pair, channel: PlayerChannel, panel: number, slot: number, option: string): Promise<void> => {
    const widget = await widgetById(channel, panel);
    const x = widget.x + (slot % 4) * 42 + 16;
    const y = widget.y + Math.floor(slot / 4) * 36 + 16;
    const { menu } = await channel.menuAt(x, y);
    if (!menu[0]?.option.startsWith(option)) {
        throw new Error(`A click on slot ${slot} would do ${JSON.stringify(menu[0])}, not ${option}`);
    }
    await channel.press(x, y);
    await pair.time.advance(CLICK_TICKS);
};

/** Chooses an option from an item slot's right-click menu (Offer 5, Remove X, ...). */
const pickSlot = async (pair: Pair, channel: PlayerChannel, panel: number, slot: number, option: string): Promise<void> => {
    const widget = await widgetById(channel, panel);
    await channel.menuPick(widget.x + (slot % 4) * 42 + 16, widget.y + Math.floor(slot / 4) * 36 + 16, option);
    await pair.time.advance(CLICK_TICKS);
};

/** Answers the amount prompt an X option opens, as a player types it. */
const typeAmount = async (pair: Pair, channel: PlayerChannel, amount: number): Promise<void> => {
    await channel.say(String(amount));
    await pair.time.advance(CLICK_TICKS);
};

/** "Accept trade" on the request in the chatbox, found by pointing along it. */
const acceptFromChat = async (pair: Pair, channel: PlayerChannel): Promise<void> => {
    for (let y = 330; y < 480; y += 6) {
        const { menu } = await channel.menuAt(100, y);
        if (menu[0]?.option === 'Accept trade') {
            await channel.press(100, y);
            await pair.time.advance(CLICK_TICKS);
            return;
        }
    }
    throw new Error('No trade request in the chatbox');
};

/** The first player asks; the second accepts from the chatbox. Both end on the offer screen. */
const startTrade = async (pair: Pair): Promise<void> => {
    const { scene, player, second, time } = pair;
    const other = (await player.look(3)).entities.find(named(scene.secondUsername));
    await player.click(other!.ref, 'Trade with');
    await time.advance(CLICK_TICKS);
    await acceptFromChat(pair, second);
    for (const channel of [player, second]) {
        const { interfaces } = await channel.look(0);
        if (interfaces.screen !== OFFER_SCREEN || interfaces.tabArea !== SIDE_PANEL) {
            throw new Error(`The trade did not open: ${JSON.stringify(interfaces)}`);
        }
    }
};

const click = async (pair: Pair, channel: PlayerChannel, ref: string): Promise<void> => {
    await channel.click(ref);
    await pair.time.advance(CLICK_TICKS);
};

const begin = async (
    seed: number,
    first: (number | { itemId: number; amount: number })[],
    second: (number | { itemId: number; amount: number })[],
): Promise<Pair> => {
    const scene = await Scene.create({ seed });
    scene.placePlayer({ at: { x: 3222, y: 3218 }, inventory: first });
    scene.placeSecondPlayer({ at: { x: 3223, y: 3218 }, inventory: second });
    const begun = await scene.begin();
    const pair = { scene, player: begun.player, second: begun.second!, time: begun.time };
    await pair.player.openTab(INVENTORY_TAB);
    await pair.second.openTab(INVENTORY_TAB);
    await pair.time.advance(2);
    return pair;
};

describe('a trade between two players', () => {
    let pair: Pair;
    const seen: Record<string, unknown> = {};

    beforeAll(async () => {
        pair = await begin(91, [{ itemId: COINS, amount: 500 }, BRONZE_SWORD], [LOBSTER, SILVERLIGHT]);
        const { scene, player, second } = pair;
        const first = scene.username;
        const other = scene.secondUsername;
        seen.before = { first: held(pair, first), second: held(pair, other) };

        // Declined on the offer screen, by the player who did not offer
        await startTrade(pair);
        seen.requested = (await chatOf(second)).some(line => line === 'wishes to trade with you.');
        await clickSlot(pair, player, PANEL, 0, 'Offer 1');
        seen.offeredCoin = (await widgetById(second, THEIR_OFFER)).items;
        await click(pair, second, OFFER_DECLINE);
        seen.offerDeclined = {
            screens: [(await player.look(0)).interfaces.screen, (await second.look(0)).interfaces.screen],
            told: (await chatOf(player)).includes('Other player declined trade.'),
            first: held(pair, first),
            second: held(pair, other),
        };

        // An untradeable item is refused
        await startTrade(pair);
        await clickSlot(pair, second, PANEL, 1, 'Offer 1');
        seen.untradeable = {
            told: (await chatOf(second)).includes("You can't trade this item."),
            offered: (await widgetById(second, YOUR_OFFER)).items,
        };

        // Declined on the confirm screen
        await clickSlot(pair, second, PANEL, 0, 'Offer 1');
        await click(pair, player, OFFER_ACCEPT);
        seen.waiting = (await widgetById(player, (OFFER_SCREEN << 16) | 107)).text;
        seen.otherAccepted = (await widgetById(second, (OFFER_SCREEN << 16) | 107)).text;
        await click(pair, second, OFFER_ACCEPT);
        seen.confirmOpened = [(await player.look(0)).interfaces.screen, (await second.look(0)).interfaces.screen];
        seen.question = (await widgetById(player, (CONFIRM_SCREEN << 16) | 91)).text;
        seen.firstGivesNothing = (await widgetById(player, (CONFIRM_SCREEN << 16) | 112)).text;
        await click(pair, player, CONFIRM_DECLINE);
        seen.confirmDeclined = {
            screens: [(await player.look(0)).interfaces.screen, (await second.look(0)).interfaces.screen],
            told: (await chatOf(second)).includes('Other player declined trade.'),
            first: held(pair, first),
            second: held(pair, other),
        };

        // Made: three coins offered and one taken back, a sword, for a lobster
        await startTrade(pair);
        for (let coin = 0; coin < 3; coin++) {
            await clickSlot(pair, player, PANEL, 0, 'Offer 1');
        }
        await clickSlot(pair, player, YOUR_OFFER, 0, 'Remove 1');
        await clickSlot(pair, player, PANEL, 1, 'Offer 1');
        await clickSlot(pair, second, PANEL, 0, 'Offer 1');
        seen.offersShown = { yours: (await widgetById(player, YOUR_OFFER)).items, theirs: (await widgetById(player, THEIR_OFFER)).items };
        await click(pair, second, OFFER_ACCEPT);
        await click(pair, player, OFFER_ACCEPT);
        await click(pair, player, CONFIRM_ACCEPT);
        seen.confirmWaiting = (await widgetById(player, (CONFIRM_SCREEN << 16) | 91)).text;
        await click(pair, second, CONFIRM_ACCEPT);
        seen.made = {
            screens: [(await player.look(0)).interfaces.screen, (await second.look(0)).interfaces.screen],
            told: [(await chatOf(player)).includes('Accepted trade.'), (await chatOf(second)).includes('Accepted trade.')],
            first: held(pair, first),
            second: held(pair, other),
            clientInventory: (await player.look(1)).inventory.map(item => [item.id, item.amount]),
        };

        // The right-click amounts, chosen as a player chooses them: Offer 5, Offer All, Remove 5, Remove X, Offer X
        const beforeAmounts = { first: held(pair, first), second: held(pair, other) };
        await startTrade(pair);
        const coinsOffered = async (): Promise<number> =>
            ((await widgetById(second, THEIR_OFFER)).items ?? [])
                .filter(item => item.id === COINS)
                .reduce((sum, item) => sum + item.amount, 0);
        const amounts: Record<string, number> = {};
        await pickSlot(pair, player, PANEL, 0, 'Offer-5');
        amounts.offer5 = await coinsOffered();
        await pickSlot(pair, player, PANEL, 0, 'Offer-All');
        amounts.offerAll = await coinsOffered();
        await pickSlot(pair, player, YOUR_OFFER, 0, 'Remove-5');
        amounts.remove5 = await coinsOffered();
        await pickSlot(pair, player, YOUR_OFFER, 0, 'Remove-X');
        await typeAmount(pair, player, 45);
        amounts.removeX45 = await coinsOffered();
        await pickSlot(pair, player, PANEL, 0, 'Offer-X');
        await typeAmount(pair, player, 10);
        amounts.offerX10 = await coinsOffered();
        await click(pair, second, OFFER_DECLINE);
        seen.amounts = { amounts, before: beforeAmounts, after: { first: held(pair, first), second: held(pair, other) } };

        // A dupe attempt: the first accepts the confirm screen and logs out before the other accepts
        await startTrade(pair);
        for (let coin = 0; coin < 5; coin++) {
            await clickSlot(pair, player, PANEL, 0, 'Offer 1');
        }
        await clickSlot(pair, second, PANEL, 0, 'Offer 1');
        await click(pair, player, OFFER_ACCEPT);
        await click(pair, second, OFFER_ACCEPT);
        await click(pair, player, CONFIRM_ACCEPT);
        const beforeLogout = { first: held(pair, first), second: held(pair, other) };
        await scene.relog(pair.time);
        await pair.time.advance(2);
        seen.loggedOut = {
            beforeLogout,
            secondScreen: (await second.look(0)).interfaces.screen,
            told: (await chatOf(second)).includes('Other player declined trade.'),
            // The first player as their save brought them back
            first: held(pair, first),
            second: held(pair, other),
        };
    }, 600_000);

    afterAll(async () => {
        await pair?.scene.destroy();
    });

    it('asks the other player with the chatbox request, which they accept from the chatbox', () => {
        expect(seen.requested).toBe(true);
    });

    it('shows an offer to the other player', () => {
        expect(seen.offeredCoin).toEqual([expect.objectContaining({ id: COINS, amount: 1 })]);
    });

    it('declined on the offer screen, closes both screens and moves nothing', () => {
        expect(seen.offerDeclined).toEqual({ screens: [null, null], told: true, ...(seen.before as object) });
    });

    it('refuses an untradeable item', () => {
        expect(seen.untradeable).toEqual({ told: true, offered: [] });
    });

    it('says who has accepted', () => {
        expect(seen.waiting).toBe('Waiting for other player...');
        expect(seen.otherAccepted).toBe('Other player has accepted.');
    });

    it('declined on the confirm screen, closes both screens and moves nothing', () => {
        expect(seen.confirmOpened).toEqual([CONFIRM_SCREEN, CONFIRM_SCREEN]);
        expect(seen.question).toBe('Are you sure you want to make this trade?');
        expect(seen.firstGivesNothing).toBe('Absolutely nothing!');
        expect(seen.confirmDeclined).toEqual({ screens: [null, null], told: true, ...(seen.before as object) });
    });

    it('takes an offer back one at a time', () => {
        expect(seen.offersShown).toEqual({
            yours: [expect.objectContaining({ id: COINS, amount: 2 }), expect.objectContaining({ id: BRONZE_SWORD, amount: 1 })],
            theirs: [expect.objectContaining({ id: LOBSTER, amount: 1 })],
        });
    });

    it('makes the trade when both accept both screens: each gets what the other offered', () => {
        expect(seen.confirmWaiting).toBe('Waiting for other player.');
        const made = seen.made as Record<string, unknown>;
        expect(made.screens).toEqual([null, null]);
        expect(made.told).toEqual([true, true]);
        expect(made.first).toEqual([
            [COINS, 498],
            [LOBSTER, 1],
        ]);
        expect(made.second).toEqual([
            [COINS, 2],
            [SILVERLIGHT, 1],
            [BRONZE_SWORD, 1],
        ]);
        expect(made.clientInventory).toEqual(made.first);
    });

    it('offers and takes back the amounts of the right-click menu, typed ones included', () => {
        const { amounts, before, after } = seen.amounts as { amounts: Record<string, number>; before: unknown; after: unknown };
        // 498 coins held after the trade before
        expect(amounts).toEqual({ offer5: 5, offerAll: 498, remove5: 493, removeX45: 448, offerX10: 458 });
        expect(after).toEqual(before);
    });

    it('a logout between the confirm accepts ends the trade: nothing moves, live or saved', () => {
        const loggedOut = seen.loggedOut as { beforeLogout: { first: unknown; second: unknown } } & Record<string, unknown>;
        expect(loggedOut.secondScreen).toBeNull();
        expect(loggedOut.told).toBe(true);
        expect(loggedOut.first).toEqual(loggedOut.beforeLogout.first);
        expect(loggedOut.second).toEqual(loggedOut.beforeLogout.second);
    });
});

describe('a trade the receiving inventory has no room for', () => {
    let pair: Pair;
    const seen: Record<string, unknown> = {};

    beforeAll(async () => {
        pair = await begin(92, new Array(28).fill(BRONZE_SWORD), [LOBSTER]);
        const { scene, player, second } = pair;
        const before = { first: held(pair, scene.username), second: held(pair, scene.secondUsername) };
        await startTrade(pair);
        await clickSlot(pair, second, PANEL, 0, 'Offer 1');
        await click(pair, player, OFFER_ACCEPT);
        await click(pair, second, OFFER_ACCEPT);
        seen.result = {
            screens: [(await player.look(0)).interfaces.screen, (await second.look(0)).interfaces.screen],
            first: held(pair, scene.username),
            second: held(pair, scene.secondUsername),
        };
        seen.before = before;
        seen.chat = { first: await chatOf(player), second: await chatOf(second) };
    }, 300_000);

    afterAll(async () => {
        await pair?.scene.destroy();
    });

    it('refuses at the first accept with the space messages, closes both screens, and moves nothing', () => {
        const chat = seen.chat as { first: string[]; second: string[] };
        // 2004scape: only the player who accepted last gets the full stop
        expect(chat.first).toContain("You don't have enough inventory space for this trade");
        expect(chat.second).toContain("Other player doesn't have enough inventory space for this trade.");
        expect(seen.result).toEqual({ screens: [null, null], ...(seen.before as object) });
    });
});

describe('a trade asked for at the edge of the Wilderness', () => {
    const WARNING = 'Trading in the Wilderness is dangerous - you might get killed!';
    let scene: Scene;
    const chat: Record<string, string[]> = {};

    beforeAll(async () => {
        scene = await Scene.create({ seed: 93 });
        // One in level 1 Wilderness, the other a step south of it
        scene.placePlayer({ at: { x: 3090, y: 3519 }, inventory: [BRONZE_SWORD] });
        scene.placeSecondPlayer({ at: { x: 3090, y: 3520 }, inventory: [LOBSTER] });
        const { player, second, time } = await scene.begin();
        await time.advance(2);
        const asks = async (channel: PlayerChannel, other: string) => {
            const target = (await channel.look(3)).entities.find(named(other))!;
            await channel.click(target.ref, 'Trade with');
            await time.advance(CLICK_TICKS);
        };
        await asks(player, scene.secondUsername);
        chat.outside = await chatOf(player);
        await asks(second!, scene.username);
        chat.inside = await chatOf(second!);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('warns whichever of the two asks, after the offer is sent (on film, 9 May 2006)', () => {
        for (const said of [chat.outside, chat.inside]) {
            expect(said).toContain(WARNING);
            expect(said.indexOf(WARNING)).toBe(said.lastIndexOf('Sending trade offer...') + 1);
        }
    });
});

/** What the two have after the trade is in two saves, and the server stops between them: they are written in a row, and the second decides. */
describe.each([
    {
        writes: 1,
        name: 'before it was decided',
        told: 'The trade could not be saved, so it was not made. You still have what was yours.',
        first: [
            [COINS, 500],
            [BRONZE_SWORD, 1],
        ],
        second: [[LOBSTER, 1]],
    },
    {
        writes: 2,
        name: 'once it was decided',
        told: 'Accepted trade.',
        first: [
            [COINS, 500],
            [LOBSTER, 1],
        ],
        second: [[BRONZE_SWORD, 1]],
    },
])('a trade the server stops in, $name', ({ writes, told, first, second }) => {
    let pair: Pair;
    const chats: string[][] = [];
    const savedOf = (username: string): [number, number][] =>
        loadPlayerSave(username)!
            .inventory.filter(item => item !== null)
            .map(item => [item!.itemId, item!.amount]);

    beforeAll(async () => {
        pair = await begin(93 + writes, [{ itemId: COINS, amount: 500 }, BRONZE_SWORD], [LOBSTER]);
        const { scene, player, second: channel } = pair;
        const [one, other] = [scene.username, scene.secondUsername].map(name => scene.world.findPlayer(name)!);
        [one, other].forEach(who => who.save());
        await startTrade(pair);
        await clickSlot(pair, player, PANEL, 1, 'Offer 1');
        await clickSlot(pair, channel, PANEL, 0, 'Offer 1');
        for (const [who, ref] of [
            [player, OFFER_ACCEPT],
            [channel, OFFER_ACCEPT],
            [player, CONFIRM_ACCEPT],
        ] as const) {
            await click(pair, who, ref);
        }
        // From here on the disk takes so many saves of one player alone, which are the exchange's, and then nothing any more: the server has stopped. The one
        // of everybody before it goes through: its files have a round's number, or are the world's
        const isAlone = (file: string): boolean => /\/[a-z0-9_ ]+\.json\.new$/i.test(file) && !file.includes('/world/');
        const fs: typeof import('fs') = jest.requireActual('fs');
        const rename = fs.renameSync;
        let left = writes;
        expectServerError(/the server has stopped/, /^Error saving player data for /, /saves could not be written together/);
        const disk = jest.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
            if (left <= 0) {
                throw new Error('the server has stopped');
            }
            left -= isAlone(String(from)) ? 1 : 0;
            rename(from, to);
        });
        await click(pair, channel, CONFIRM_ACCEPT);
        chats.push(await chatOf(player), await chatOf(channel));
        other.logout();
        one.logout();
        disk.mockRestore();
        // It starts again, and the one who was saved first comes back
        await scene.login(pair.time);
        await pair.time.advance(2);
    }, 600_000);

    afterAll(async () => {
        jest.restoreAllMocks();
        await pair?.scene.destroy();
    });

    it('is said to both to have been made, or not', () => {
        expect(chats.map(lines => lines.includes(told))).toEqual([true, true]);
    });

    it('leaves each thing with one of them', () => {
        expect(held(pair, pair.scene.username)).toEqual(first);
        expect(savedOf(pair.scene.username)).toEqual(first);
        expect(savedOf(pair.scene.secondUsername)).toEqual(second);
    });
});

describe('a trade in which one of the two is struck dead', () => {
    let pair: Pair;

    beforeAll(async () => {
        pair = await begin(97, [{ itemId: COINS, amount: 500 }, BRONZE_SWORD], [LOBSTER]);
    }, 240_000);

    afterAll(async () => {
        await pair?.scene.destroy();
    });

    it('is shut by the blow, before they can accept what the other has accepted, and gives nothing away', async () => {
        const { scene, player, second, time } = pair;
        const dying = scene.world.findPlayer(scene.username)!;
        await startTrade(pair);
        await clickSlot(pair, player, PANEL, 1, 'Offer 1');
        for (const [who, ref] of [
            [player, OFFER_ACCEPT],
            [second, OFFER_ACCEPT],
            [second, CONFIRM_ACCEPT],
        ] as const) {
            await click(pair, who, ref);
        }
        dealDamage(dying, { damage: hitpointsOf(dying) });
        await time.advance(1);
        const screens = async () => [(await player.look(0)).interfaces.screen, (await second.look(0)).interfaces.screen];
        expect(await screens()).toEqual([null, null]);
        expect(await chatOf(second)).toContain('Other player declined trade.');
        await time.advance(1);
        expect(isDying(dying)).toBe(true);
        // Over the whole death, and after it
        await time.advance(10);
        expect(isDying(dying)).toBe(false);
        expect(held(pair, scene.secondUsername)).toEqual([[LOBSTER, 1]]);
        expect(await screens()).toEqual([null, null]);
    }, 120_000);
});
