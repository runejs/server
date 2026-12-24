import { findItem, widgets } from '@engine/config/config-handler';
import type { ItemDetails } from '@engine/config/item-config';
import type { WidgetClosedEvent } from '@engine/interface/interface-state';
import type { Player } from '@engine/world/actor/player/player';
import type { ContainerUpdateEvent } from '@engine/world/items/item-container';
import { ItemContainer } from '@engine/world/items/item-container';
import { loadConfigurationFiles } from '@runejs/common/fs';
import type { Subscription } from 'rxjs';

/** A shop's row: the item, how many it has and how soon one comes back, and what is given along with each one bought, at no price. */
export type ShopStock = { itemKey: string; amount: number; restock?: number; with?: string }[];

/** What a shop deals in, if not coins: the item, and what its messages call one of them and more. */
export interface ShopCurrency {
    item: string;
    one: string;
    many: string;
}

const COINS: ShopCurrency = { item: 'rs:coins', one: 'coin', many: 'coins' };

export class Shop {
    public readonly key: string;
    public readonly originalStock: ShopStock;
    public readonly container: ItemContainer;
    public readonly originalSellRate: number;
    public readonly originalBuyRate: number;
    public readonly generalStore: boolean;
    public name: string;
    public sellRate: number;
    public buyRate: number;
    public rateModifier: number;
    private customers: Player[];
    private containerSubscription: Subscription;

    public constructor(
        key: string,
        name: string,
        generalStore: boolean,
        stock: ShopStock,
        sellRate: number,
        buyRate: number,
        modifier: number,
        public readonly currency: ShopCurrency = COINS,
    ) {
        this.key = key;
        this.name = name;
        this.generalStore = generalStore;
        this.buyRate = buyRate;
        this.sellRate = sellRate;
        this.originalBuyRate = buyRate;
        this.originalSellRate = sellRate;
        this.rateModifier = modifier;
        this.originalStock = stock;
        this.container = new ItemContainer(40);
        this.containerSubscription = this.container.containerUpdated.subscribe((_update: ContainerUpdateEvent) => this.updateCustomers());
        this.customers = [];
        this.resetShopStock();
    }

    public resetShopStock(): void {
        for (let i = 0; i < this.container.size; i++) {
            if (this.originalStock[i]) {
                const { itemKey, amount } = this.originalStock[i];
                const itemDetails = findItem(itemKey);
                this.container.set(i, !itemDetails ? null : { itemId: itemDetails.gameId, amount: amount || 0 }, false);
            } else {
                this.container.set(i, null, false);
            }
        }
    }

    /** What the player pays, in thousandths of the item's value at base stock (1000 a specialty shop, 1300 a general store). */
    public get sellMultiplier(): number {
        return Math.round(this.sellRate * 1000);
    }

    /** What the shop pays, in thousandths of the item's value at base stock. */
    public get buyMultiplier(): number {
        return Math.round(this.buyRate * 1000);
    }

    /** How far each unit off the base stock moves the price, in thousandths of the value. */
    public get delta(): number {
        return Math.round(this.rateModifier * 1000);
    }

    /** A sum in the shop's currency, in words: '1 coin', '30 coins'. */
    public inWords(sum: number): string {
        return `${sum} ${sum === 1 ? this.currency.one : this.currency.many}`;
    }

    /** The shop's base count of an item, or -1 when it is not on its base list. */
    public baseStockOf(item: ItemDetails): number {
        return this.originalStock.find(stock => stock && stock.itemKey === item.key)?.amount ?? -1;
    }

    /** Whether the shop takes the item at all: a general store anything, a specialty shop its base list (0-count rows too). */
    public buysItem(item: ItemDetails): boolean {
        return this.generalStore || this.baseStockOf(item) >= 0;
    }

    /**
     * The game's price at a stock: value × max(100, multiplier − clamp(delta × (stock − base), −5000, 1000)) / 1000,
     * rounded down; an item off the base list counts from none (Lost City's calc_shop_value, the OSRS wiki's pricing).
     */
    private priceAt(item: ItemDetails, multiplier: number, stock: number): number {
        const base = this.baseStockOf(item);
        const off = base < 0 ? stock : stock - base;
        const change = Math.min(1000, Math.max(-5000, off * this.delta));
        return Math.floor((Math.max(100, multiplier - change) * item.value) / 1000);
    }

    /** What one unit costs the player with `stock` in the shop (the shop's own by default): at least 1 coin. */
    public getBuyFromShopPrice(item: ItemDetails, stock: number = this.container.amount(item.gameId)): number {
        return Math.max(1, this.priceAt(item, this.sellMultiplier, stock));
    }

    /** What the shop pays for one unit with `stock` in it (its own by default); 0 is possible for cheap items. */
    public getSellToShopPrice(item: ItemDetails, stock: number = this.container.amount(item.gameId)): number {
        return this.priceAt(item, this.buyMultiplier, stock);
    }

    /**
     * One tick of the world's restocking (Lost City's World cycle): a base item one unit back towards its base count
     * on each tick its period divides, and in a general store an item players sold one unit less a minute (100
     * ticks), gone at none. Base items stay listed at none.
     */
    public restock(tick: number): void {
        let changed = false;
        for (let slot = 0; slot < this.container.size; slot++) {
            const item = this.container.items[slot];
            if (!item) {
                continue;
            }
            const base = this.originalStock[slot];
            if (base && findItem(base.itemKey)?.gameId === item.itemId) {
                if (base.restock && tick % base.restock === 0 && item.amount !== base.amount) {
                    this.container.set(slot, { itemId: item.itemId, amount: item.amount + (item.amount < base.amount ? 1 : -1) }, false);
                    changed = true;
                }
            } else if (this.generalStore && tick % Shop.DESTOCK_TICKS === 0) {
                this.container.set(slot, item.amount > 1 ? { itemId: item.itemId, amount: item.amount - 1 } : null, false);
                changed = true;
            }
        }
        if (changed) {
            this.updateCustomers();
        }
    }

    /** Takes units off a slot; an item off the base list leaves the shop at none, a base item stays listed. */
    public takeFromSlot(slot: number, amount: number): void {
        const item = this.container.items[slot];
        if (!item) {
            return;
        }
        const left = item.amount - amount;
        const details = findItem(item.itemId);
        const listed = details ? this.baseStockOf(details) >= 0 : false;
        this.container.set(slot, left > 0 || listed ? { itemId: item.itemId, amount: Math.max(0, left) } : null);
    }

    /** Players' items sold off: once a minute, one unit less of each (Lost City's INV_STOCKRATE, 100 ticks). */
    public static readonly DESTOCK_TICKS = 100;

    public isItemSoldHere(itemKey: string): boolean {
        return this.originalStock.some(stockedItem => stockedItem.itemKey === itemKey);
    }

    /** Opens the shop on the player's screen, under its own name or the one it goes by at the counter it is opened from. */
    public open(player: Player, title: string = this.name): void {
        player.metadata.lastOpenedShopKey = this.key;
        player.metadata.shopCloseListener = player.interfaceState.closed.subscribe((whatClosed: WidgetClosedEvent) => {
            if (whatClosed && whatClosed.widget && whatClosed.widget.widgetId === widgets.shop.widgetId) {
                this.removePlayerFromShop(player);
            }
        });
        // A player may log out, or lose the connection, with the shop open
        player.metadata.shopCloseListener.add(player.onLeave(() => this.removePlayerFromShop(player)));

        player.outgoingPackets.updateWidgetString(widgets.shop.widgetId, widgets.shop.title, title);
        player.outgoingPackets.sendUpdateAllWidgetItems(widgets.shop, this.container);
        player.outgoingPackets.sendUpdateAllWidgetItems(widgets.shopPlayerInventory, player.inventory);

        player.interfaceState.openWidget(widgets.shop.widgetId, {
            slot: 'screen',
            multi: true,
        });
        player.interfaceState.openWidget(widgets.shopPlayerInventory.widgetId, {
            slot: 'tabarea',
            multi: true,
        });
        this.customers.push(player);
    }

    private updateCustomers() {
        for (const player of this.customers) {
            if (player.metadata.lastOpenedShopKey === this.key) {
                player.outgoingPackets.sendUpdateAllWidgetItems(widgets.shop, this.container);
            } else {
                this.removePlayerFromShop(player);
            }
        }
    }

    private removePlayerFromShop(player: Player) {
        if (player.metadata.lastOpenedShopKey === this.key) {
            delete player.metadata.lastOpenedShopKey;
            player.metadata.shopCloseListener?.unsubscribe();
        }
        this.customers = this.customers.filter(c => c !== player);
    }
}

export interface ShopConfiguration {
    /** Another shop this one is a copy of, with a stock of its own: all it does not say itself is the other's, and its rows come after. */
    extends?: string;
    /** Items of the other shop's that this one does not have. */
    without?: string[];
    name: string;
    general_store?: boolean;
    shop_sell_rate?: number;
    shop_buy_rate?: number;
    rate_modifier?: number;
    /** Coins unless given. */
    currency?: ShopCurrency;
    stock: ShopStock;
}

/** A shop's delta must be given: a guessed one moves every price (review shops F7). */
const shopDelta = (key: string, config: ShopConfiguration): number => {
    if (config.rate_modifier === undefined) {
        throw new Error(`The shop ${key} gives no rate_modifier (its delta, in thousandths of value per unit off base stock).`);
    }
    return config.rate_modifier;
};

export function shopFactory(key: string, config: ShopConfiguration): Shop {
    return new Shop(
        key,
        config.name,
        config.general_store || false,
        config.stock,
        config.shop_sell_rate ?? 1.0,
        config.shop_buy_rate ?? 0.65,
        shopDelta(key, config),
        config.currency,
    );
}

/** The shop's config with what it takes over from the one it extends. */
export const completed = (key: string, configs: Record<string, ShopConfiguration>): ShopConfiguration => {
    const { extends: base, without = [], ...own } = configs[key];
    if (!base) {
        return own;
    }
    if (!configs[base]) {
        throw new Error(`The shop ${key} extends ${base}, which is not there.`);
    }
    const other = completed(base, configs);
    const missing = without.find(item => !other.stock.some(({ itemKey }) => itemKey === item));
    if (missing) {
        throw new Error(`The shop ${key} leaves out ${missing}, which ${base} does not have.`);
    }
    return { ...other, ...own, stock: [...other.stock.filter(({ itemKey }) => !without.includes(itemKey)), ...own.stock] };
};

export async function loadShopConfigurations(path: string): Promise<{ [key: string]: Shop }> {
    const shops: { [key: string]: Shop } = {};

    const files = await loadConfigurationFiles<{ [key: string]: ShopConfiguration }>(path);
    const configs: Record<string, ShopConfiguration> = Object.assign({}, ...files);
    for (const key of Object.keys(configs)) {
        shops[key] = shopFactory(key, completed(key, configs));
    }

    return shops;
}
