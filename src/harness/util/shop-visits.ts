import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { handler as buyFromShop } from '@plugins/items/shopping/buy-from-shop.plugin';
import type { PlayerChannel } from '../player';
import { Scene } from '../scene';
import { talkThrough } from '../talk';
import type { Lockstep } from '../time';
import { clickInView } from './click-in-view';

/** A shopkeeper, the shop their Trade opens, and what one of an item costs there at its base stock. */
export interface ShopVisit {
    keeper: string;
    shop: string;
    title: string;
    item: string;
    price: number;
    /** What the shop deals in, coins unless given. */
    currency?: string;
    /** Their option that opens it, Trade unless given. */
    option?: string;
    /** For a shop opened by talk alone: the options chosen. */
    asked?: string[];
    /** The quest whose end their shop waits for, and what is kept of a player who has done it. */
    after?: { quest: string; metadata: Record<string, unknown> };
    /** Spoken to as well: the options chosen, a line heard, and whether the shop opens at the end. */
    talk?: { choices: string[]; hears: string; opens: boolean };
}

/** What a region's own tests, after the visits, can do in the same world. */
export interface ShopScene {
    self: () => Player;
    /** Trades with a keeper put beside the player: the texts of the screen that opens, if one does, and what is said. */
    trade: (keeper: string, option?: string) => Promise<{ screen: string[]; messages: string[]; talk: string }>;
    /** Uses an object on the map, from a tile near it: the texts of the screen that opens, if one does. */
    use: (object: { id: number; x: number; y: number }, option: string, from: { x: number; y: number }) => Promise<string[]>;
}

/**
 * Visits shopkeepers one after another: each is clicked on the client, the shop's title is read off its screen, and
 * one item is bought at the price it has at its base stock. The harness client cannot click a shop's stock, so the
 * purchase is made as its Buy 1 button makes it.
 */
export const visitShops = (
    region: string,
    seed: number,
    visits: ShopVisit[],
    ownTests?: (scene: ShopScene) => void,
    /** Quests the customer has done, for the shops of those who have. */
    done: string[] = [],
): void =>
    describe(`the shops of ${region}`, () => {
        const PURSE = 1_000_000;
        let scene: Scene;
        let player: PlayerChannel;
        let time: Lockstep;
        const self = () => scene.world.findPlayer(scene.username)!;

        const screen = async (): Promise<string[]> => ((await player.interfaces()).widgets.screen ?? []).map(({ text }) => text ?? '');

        const place = (keeper: string) => scene.world.spawnNpc(keeper, new Position(3223, 3218, 0), 'WEST', 0, null, { respawn: false });

        const trade: ShopScene['trade'] = async (keeper, option = 'Trade') => {
            self().interfaceState.closeAllSlots();
            const npc = await place(keeper);
            await time.advance(2);
            const said = jest.spyOn(self().outgoingPackets, 'chatboxMessage');
            await clickInView(player, time, `npc:${npc.worldIndex}`, option);
            const talk = await talkThrough(player, time, [], 20);
            await time.advance(1);
            const messages = said.mock.calls.map(([text]) => String(text));
            said.mockRestore();
            const texts = await screen();
            npc.kill(false);
            await time.advance(1);
            return { screen: texts, messages, talk };
        };

        const use: ShopScene['use'] = async ({ id, x, y }, option, from) => {
            self().interfaceState.closeAllSlots();
            self().teleport(new Position(from.x, from.y, 0));
            await time.advance(4);
            await player.click(`object:${id}@${x},${y}`, option);
            await time.advance(6);
            return screen();
        };

        beforeAll(async () => {
            scene = await Scene.create({ seed });
            scene.placePlayer({ at: { x: 3222, y: 3218 } });
            ({ player, time } = await scene.begin());
            done.forEach(questId => Object.assign(self().getQuest(questId), { progress: 'complete', complete: true }));
            await time.advance(2);
        }, 180_000);

        afterAll(async () => {
            await scene.destroy();
        });

        it.each(visits.map(visit => [visit.title, visit] as const))(
            '%s opens, and sells at its price',
            async (title, { keeper, shop: key, item, price, currency = 'rs:coins', option = 'Trade', asked, after, talk }) => {
                if (after) {
                    // Without its scroll, which would lie over the keeper
                    Object.assign(self().getQuest(after.quest), { progress: 'complete', complete: true, metadata: after.metadata });
                }
                self().interfaceState.closeAllSlots();
                self().inventory.clear();
                self().giveItem({ itemId: gameId(currency), amount: PURSE });
                const npc = await place(keeper);
                await time.advance(2);
                await clickInView(player, time, `npc:${npc.worldIndex}`, asked ? 'Talk-to' : option);
                if (asked) {
                    await talkThrough(player, time, asked);
                }
                await time.advance(3);

                expect(await screen()).toContain(title);

                const shop = findShop(key)!;
                const slot = shop.container.findIndex(gameId(item));
                const stock = shop.container.amount(gameId(item));
                buyFromShop({
                    player: self(),
                    itemId: gameId(item),
                    itemSlot: slot,
                    widgetId: 300,
                    containerId: 75,
                    option: 'buy-1',
                } as unknown as ItemInteractionAction);
                expect(self().inventory.amount(gameId(item))).toBe(1);
                expect(self().inventory.amount(gameId(currency))).toBe(PURSE - price);
                expect(shop.container.amount(gameId(item))).toBe(stock - 1);

                if (talk) {
                    self().interfaceState.closeAllSlots();
                    await time.advance(2);
                    await clickInView(player, time, `npc:${npc.worldIndex}`, 'Talk-to');
                    expect(await talkThrough(player, time, talk.choices)).toContain(talk.hears);
                    await time.advance(2);
                    expect((await screen()).includes(title)).toBe(talk.opens);
                }

                npc.kill(false);
                await time.advance(1);
            },
            60_000,
        );

        ownTests?.({ self, trade, use });
    });
