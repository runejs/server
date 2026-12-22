/**
 * The Varrock sawmill's planks, and the buttons for each on the 435's own screen (403, "What wood do you want converting
 * to planks?", which draws the woods and prices itself): All, X, 10, 5 and 1, each saying which in its text.
 */

export interface PlankType {
    logs: string;
    plank: string;
    /** Coins charged per plank, as the screen shows them. */
    price: number;
    buttons: readonly number[];
}

export const PLANK_SCREEN = 403;

export const PLANK_TYPES: readonly PlankType[] = [
    { logs: 'rs:logs', plank: 'rs:plank', price: 100, buttons: [93, 102, 103, 104, 106] },
    { logs: 'rs:oak_logs', plank: 'rs:oak_plank', price: 250, buttons: [94, 108, 109, 110, 111] },
    { logs: 'rs:teak_logs', plank: 'rs:teak_plank', price: 500, buttons: [95, 113, 114, 115, 116] },
    { logs: 'rs:mahogany_logs', plank: 'rs:mahogany_plank', price: 1500, buttons: [96, 118, 119, 120, 121] },
];
