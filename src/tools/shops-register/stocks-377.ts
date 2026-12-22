import { readFileSync } from 'fs';
import { join, relative } from 'path';
import { readPack, walk } from '../npc-combat-import';
import type { ShopFile } from './faults';

/** What a shop pays and asks, in thousandths of an item's value, and how far each unit off its base moves both. */
export interface Terms {
    inv: string;
    sell: number;
    buy: number;
    delta: number;
    title: string;
}

export interface Stock377 {
    general: boolean;
    /** By item id. */
    rows: Map<number, { name: string; amount: number; restock: number }>;
    /** Where the file says the stock is from: the links beside it. */
    links: string[];
}

const paramsOf = (block: string): Map<string, string> =>
    new Map([...block.matchAll(/^param=(\w+),(.*)$/gm)].map(([, name, value]) => [name, value.trim()]));
const nameOf = (block: string): string | undefined => block.match(/^\[(.+)\]/m)?.[1];
const blocksIn = (text: string): string[] => text.split(/^(?=\[)/m);

/**
 * The shops of a source in Lost City's layout. What each has and asks is its authors' own, in some shops from a screenshot of
 * the time whose link stands beside it: no cache has a shop's amounts or restocking, only, from years later, its items. The
 * file most stand in, `_unpack/727/all.inv`, is named for the cache the shops' names are out of, not the stock.
 */
export class Stocks377 {
    public readonly stocks = new Map<string, Stock377>();
    private readonly termsByKeeper = new Map<number, Terms>();
    private readonly termsByInv = new Map<string, Terms>();

    public constructor(source: string) {
        const scripts = join(source, 'scripts');
        const objs = readPack(join(source, 'pack', 'obj.pack'));
        const npcs = readPack(join(source, 'pack', 'npc.pack'));
        for (const file of walk(scripts, '.inv')) {
            for (const block of blocksIn(readFileSync(file, 'utf8'))) {
                const name = nameOf(block);
                const rows = [...block.matchAll(/^stock\d+=(\w+),(\d+)(?:,(\d+))?/gm)];
                if (!name || !rows.length) {
                    continue;
                }
                this.stocks.set(name, {
                    general: /^allstock=yes/m.test(block),
                    rows: new Map(
                        rows.flatMap(([, item, amount, restock]) =>
                            objs.has(item)
                                ? [[objs.get(item)!, { name: item, amount: Number(amount), restock: Number(restock ?? 0) }]]
                                : [],
                        ),
                    ),
                    links: [...block.matchAll(/^\/\/.*?(https?:\S+)/gm)].map(([, link]) => link),
                });
            }
        }
        for (const file of walk(scripts, '.npc').filter(file => !/_unpack\/(?!377\/)/.test(relative(source, file)))) {
            for (const block of blocksIn(readFileSync(file, 'utf8'))) {
                const params = paramsOf(block);
                const id = npcs.get(nameOf(block) ?? '');
                const inv = params.get('owned_shop');
                if (id === undefined || !inv) {
                    continue;
                }
                const number = (param: string): number => Number(params.get(param));
                const terms = {
                    inv,
                    sell: number('shop_sell_multiplier'),
                    buy: number('shop_buy_multiplier'),
                    delta: number('shop_delta'),
                    title: params.get('shop_title') ?? '',
                };
                this.termsByKeeper.set(id, terms);
                this.termsByInv.set(inv, this.termsByInv.get(inv) ?? terms);
            }
        }
        for (const file of walk(scripts, '.rs2')) {
            for (const [, inv, buy, sell, delta, title] of readFileSync(file, 'utf8').matchAll(
                /~openshop\((\w+), (\d+), (\d+), (\d+), "([^"]*)"\)/g,
            )) {
                this.termsByInv.set(inv, { inv, sell: Number(sell), buy: Number(buy), delta: Number(delta), title });
            }
        }
    }

    public ofKeeper(npcId: number): Terms | undefined {
        return this.termsByKeeper.get(npcId);
    }

    public ofShop(inv: string): Terms | undefined {
        return this.termsByInv.get(inv);
    }

    /** The stocks it gives no keeper and no price: names to find a shop's stock by. */
    public get unkept(): string[] {
        return [...this.stocks.keys()].filter(inv => !this.termsByInv.has(inv));
    }

    public keepersOf(inv: string): number[] {
        return [...this.termsByKeeper].filter(([, terms]) => terms.inv === inv).map(([id]) => id);
    }

    /** Its name for one of our shops: the one ours is called by, else its keeper's. */
    public invOf(key: string, keepers: number[]): string | undefined {
        const own = key.split('/')[1];
        return own && this.stocks.has(own) ? own : keepers.map(id => this.ofKeeper(id)?.inv).find(inv => inv !== undefined);
    }
}

/** How a shop of ours differs from one of the source's, in words. */
export const differences = (
    ours: ShopFile,
    { general, rows }: Stock377,
    terms: Terms | undefined,
    idOf: (key: string) => number | undefined,
): string[] => {
    const told: string[] = [];
    const compare = (what: string, own: string | number, its: string | number): void => {
        if (own !== its) {
            told.push(`${what} ${own}, there ${its}`);
        }
    };
    if (terms) {
        // The loader's own defaults (shopFactory)
        compare('sells at', Math.round((ours.shop_sell_rate ?? 1) * 1000), terms.sell);
        compare('buys at', Math.round((ours.shop_buy_rate ?? 0.65) * 1000), terms.buy);
        compare('price step', Math.round((ours.rate_modifier ?? 0) * 1000), terms.delta);
        compare('title', `"${ours.name}"`, `"${terms.title}"`);
    }
    compare('general store:', ours.general_store ? 'yes' : 'no', general ? 'yes' : 'no');
    const left = new Map(rows);
    for (const { itemKey, amount, restock } of ours.stock.filter(Boolean)) {
        const id = idOf(itemKey);
        const its = id === undefined ? undefined : left.get(id);
        const item = itemKey.replace('rs:', '');
        if (!its) {
            told.push(`${item} not there`);
            continue;
        }
        left.delete(id!);
        compare(item, `×${amount}`, `×${its.amount}`);
        compare(`${item} restocks in`, restock || 'never', its.restock || 'never');
    }
    return [...told, ...[...left.values()].map(({ name, amount }) => `${name} ×${amount} missing`)];
};
