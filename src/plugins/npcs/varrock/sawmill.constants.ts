/**
 * The Varrock sawmill as it stood in late 2006: bring logs and coins, leave with planks. Prices are the
 * operator's per-plank charge of the time. Every item is a data/config tag.
 */

export interface PlankType {
    /** What the operator calls it in the menu. */
    name: string;
    logs: string;
    plank: string;
    /** Coins charged per plank. */
    price: number;
}

export const PLANK_TYPES: readonly PlankType[] = [
    { name: 'Wood', logs: 'rs:logs', plank: 'rs:plank', price: 100 },
    { name: 'Oak', logs: 'rs:oak_logs', plank: 'rs:oak_plank', price: 250 },
    { name: 'Teak', logs: 'rs:teak_logs', plank: 'rs:teak_plank', price: 500 },
    { name: 'Mahogany', logs: 'rs:mahogany_logs', plank: 'rs:mahogany_plank', price: 1500 },
];

export const QUANTITIES = [1, 5, 10] as const;

/**
 * How many planks can actually be made: no more than asked, than there are logs, or than the coins stretch to.
 */
export const planksMakeable = (wanted: number, logsHeld: number, coinsHeld: number, price: number): number =>
    Math.max(0, Math.min(wanted, logsHeld, Math.floor(coinsHeld / price)));
