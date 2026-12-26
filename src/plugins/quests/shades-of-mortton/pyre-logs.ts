/**
 * The eight kinds of pyre logs, by Jagex's table of 17 July 2006 (article 2379): the Firemaking to lay them, the doses of sacred oil that
 * make them, what burning them gives, and which shades burn on them. `laid` and `ready` are the pyre with the logs, and with remains on them
 * too; `lights` is Lost City's roll at Firemaking 1 and 99.
 */
export interface PyreLogs {
    name: string;
    logs: string;
    pyreLogs: string;
    level: number;
    doses: number;
    xp: number;
    laid: number;
    ready: number;
    lights: { low: number; high: number };
}

const kind = (
    name: string,
    [logs, pyreLogs]: [string, string],
    [level, doses, xp]: [number, number, number],
    [laid, ready]: [number, number],
    [low, high]: [number, number],
): PyreLogs => ({ name, logs, pyreLogs, level, doses, xp, laid, ready, lights: { low, high } });

/**
 * From the poorest to the best: a shade that burns on one burns on all after it.
 *
 * UNVERIFIED (CQ-111 e): how soon teak and mahogany catch, which Lost City does not have: as the wood before each. A recording would settle it.
 */
export const PYRE_LOGS: PyreLogs[] = [
    kind('logs', ['rs:logs', 'rs:pyre_logs'], [5, 2, 50], [4094, 4100], [64, 512]),
    kind('oak', ['rs:oak_logs', 'rs:oak_pyre_logs'], [20, 2, 70], [4095, 4101], [57, 506]),
    kind('willow', ['rs:willow_logs', 'rs:willow_pyre_logs'], [35, 3, 100], [4096, 4102], [50, 500]),
    kind('teak', ['rs:teak_logs', 'rs:teak_pyre_logs'], [40, 3, 120], [9006, 9008], [50, 500]),
    kind('maple', ['rs:maple_logs', 'rs:maple_pyre_logs'], [50, 3, 175], [4097, 4103], [44, 494]),
    kind('mahogany', ['rs:mahogany_logs', 'rs:mahogany_pyre_logs'], [55, 3, 210], [9007, 9009], [44, 494]),
    kind('yew', ['rs:yew_logs', 'rs:yew_pyre_logs'], [65, 4, 255], [4098, 4104], [38, 488]),
    kind('magic', ['rs:magic_logs', 'rs:magic_pyre_logs'], [80, 4, 404.5], [4099, 4105], [34, 482]),
];

/** What making any of them gives (Jagex: "this will give you 10 firemaking experience"; Lost City 20 to 60 by the wood). */
export const MAKING_XP = 10;

export interface Shade {
    remains: string;
    /** The poorest wood it burns on, by its place among {@link PYRE_LOGS}. */
    burnsFrom: number;
    prayer: number;
}
const from = (name: string): number => PYRE_LOGS.findIndex(logs => logs.name === name);
export const SHADES = {
    loar: { remains: 'rs:loar_remains', burnsFrom: from('logs'), prayer: 33 },
    phrin: { remains: 'rs:phrin_remains', burnsFrom: from('oak'), prayer: 46.5 },
    riyl: { remains: 'rs:riyl_remains', burnsFrom: from('willow'), prayer: 59.5 },
    asyn: { remains: 'rs:asyn_remains', burnsFrom: from('yew'), prayer: 82.5 },
    fiyr: { remains: 'rs:fiyr_remains', burnsFrom: from('magic'), prayer: 100 },
} satisfies Record<string, Shade>;
export type ShadeName = keyof typeof SHADES;
