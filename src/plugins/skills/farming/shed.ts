/**
 * The leprechauns' shed, "Amazing Farming Equipment Store": one of each tool, 31 buckets, 255 of each compost, and any leprechaun gives back
 * what another took (Jagex's manual, 1876, 2 November 2006). A can keeps its water. Magic secateurs go in the plain ones' place, never
 * both (tip.it, 31 October 2006).
 */
export type Shed = Partial<Record<ShelfName, number>>;
export type ShelfName = 'rake' | 'dibber' | 'spade' | 'secateurs' | 'can' | 'trowel' | 'buckets' | 'compost' | 'supercompost';

export interface Shelf {
    /** What goes on it. Of a tool with more than one kind the shed keeps the kind, counted from one. */
    items: string[];
    varbit: number;
    most: number;
}

/** From the emptiest to the fullest: the can itself, and with one to eight waterings in it. */
export const CANS = ['rs:watering_can', ...Array.from({ length: 8 }, (_, left) => `rs:watering_can_${left + 1}`)];
const tool = (varbit: number, ...items: string[]): Shelf => ({ items, varbit, most: 1 });

/** By the varbits that the two windows count with. */
export const SHELVES: Record<ShelfName, Shelf> = {
    rake: tool(1435, 'rs:rake'),
    dibber: tool(1436, 'rs:seed_dibber'),
    spade: tool(1437, 'rs:spade'),
    secateurs: tool(1438, 'rs:secateurs', 'rs:magic_secateurs'),
    can: tool(1439, ...CANS),
    trowel: tool(1440, 'rs:gardening_trowel'),
    buckets: { items: ['rs:bucket'], varbit: 1441, most: 31 },
    compost: { items: ['rs:compost'], varbit: 1442, most: 255 },
    supercompost: { items: ['rs:super_compost'], varbit: 1443, most: 255 },
};
/** Set besides the secateurs' own when they are the magic ones. */
export const MAGIC_SECATEURS_VARBIT = 1848;

export const shelfOf = (item: string): ShelfName | undefined =>
    (Object.keys(SHELVES) as ShelfName[]).find(name => SHELVES[name].items.includes(item));

export const isTool = (name: ShelfName): boolean => SHELVES[name].most === 1;

/** What the shed has of it: the tool, or the bucket or compost, and how many. */
export const kept = (shed: Shed, name: ShelfName): { item: string; amount: number } | undefined => {
    const has = shed[name] ?? 0;
    if (has === 0) {
        return undefined;
    }
    const { items } = SHELVES[name];
    const [first] = items;
    // Of a tool the number says which it is, and of the rest how many
    const item = isTool(name) ? items[has - 1] : first;
    return { item, amount: isTool(name) ? 1 : has };
};

/** How many more of it go in. */
export const roomFor = (shed: Shed, name: ShelfName): number => SHELVES[name].most - (kept(shed, name)?.amount ?? 0);

export const puts = (shed: Shed, item: string, amount: number): void => {
    const name = shelfOf(item)!;
    shed[name] = isTool(name) ? SHELVES[name].items.indexOf(item) + 1 : (shed[name] ?? 0) + amount;
};

export const takesOut = (shed: Shed, name: ShelfName, amount: number): void => {
    shed[name] = isTool(name) ? 0 : (shed[name] ?? 0) - amount;
};

/** What the windows' varbits are told: the number, and of a can, which. */
export const countOf = (shed: Shed, name: ShelfName): number => (name === 'can' ? (shed.can ?? 0) : (kept(shed, name)?.amount ?? 0));
