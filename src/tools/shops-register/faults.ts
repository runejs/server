import type { ShopConfiguration } from '@engine/config/shop-config';

/** The client's stock container (Shop.container). */
const SLOTS = 40;

export interface ShopFile extends ShopConfiguration {
    ___source?: string;
    ___unverified?: string;
}

/** What is wrong with a shop in itself, whoever keeps it. `isItem`: whether there is an item of a key. */
export const faultsIn = (shop: ShopFile, isItem: (key: string) => boolean): string[] => {
    // A slot may be left empty on purpose
    const stock = shop.stock.filter(Boolean);
    const keys = stock.map(({ itemKey }) => itemKey);
    return [
        ...(shop.___source ? [] : ['no source']),
        ...(shop.stock.length > SLOTS ? [`more than ${SLOTS} items`] : []),
        ...keys.filter(key => !isItem(key)).map(key => `no such item: ${key}`),
        ...[...new Set(keys.filter((key, at) => keys.indexOf(key) !== at))].map(key => `listed twice: ${key}`),
        // Sold out once, it stays so until the server restarts
        ...stock.filter(({ amount, restock }) => amount > 0 && !restock).map(({ itemKey }) => `never restocks: ${itemKey}`),
    ];
};

/** The faults everybody knows of, each with the shops and NPCs that have it. */
export type KnownFaults = Record<string, string[]>;
export interface Fault {
    /** A shop's key, or an NPC's. */
    key: string;
    fault: string;
}

const has = (known: KnownFaults, { key, fault }: Fault): boolean => known[fault]?.includes(key) ?? false;

export const newFaults = (faults: Fault[], known: KnownFaults): Fault[] => faults.filter(each => !has(known, each));

/** The list with only what is still wrong, and with `added` put in. */
export const listOf = (known: KnownFaults, still: Fault[] | null, added: Fault[] = []): KnownFaults => {
    const kept = Object.entries(known).flatMap(([fault, keys]) => keys.map(key => ({ fault, key })));
    const all = [...kept.filter(({ fault, key }) => !still || still.some(each => each.fault === fault && each.key === key)), ...added];
    const list: KnownFaults = {};
    for (const fault of [...new Set(all.map(each => each.fault))].sort()) {
        list[fault] = [...new Set(all.filter(each => each.fault === fault).map(({ key }) => key))].sort();
    }
    return list;
};

/** One fault a line, so that two branches that each shorten the list seldom touch the same one. */
export const written = (known: KnownFaults): string =>
    `{\n${Object.entries(known)
        .map(([fault, keys]) => `    ${JSON.stringify(fault)}: ${JSON.stringify(keys)}`)
        .join(',\n')}\n}\n`;
