import { readFileSync } from 'fs';
import { dataPath } from '@engine/config/data-dir';

/**
 * A Barrows run as data, and the rules that need no world: what a new run is (which crypt hides the tunnel, where the
 * ladder down is, which tunnel doors open), how a run is shown to the client (two varps, the cache's own bits), and
 * what the chest gives. Everything else (digging, the brothers, the doors and the chest in the world) is the plugin.
 */
export type Brother = 'ahrim' | 'dharok' | 'guthan' | 'karil' | 'torag' | 'verac';

export interface Tile {
    x: number;
    y: number;
    level: number;
}

export interface Box {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
}

export interface BrotherData {
    npc: string;
    items: string[];
    mound: Box;
    crypt: Tile;
    sarcophagus: number;
    stairs: number;
    surface: Tile;
    spawn: Tile;
    killedBit: number;
}

export interface ChestEntry {
    from: number;
    item: string | string[];
    min: number;
    max: number;
}

export interface BarrowsData {
    region: Box & { cryptLevel: number; tunnelLevel: number };
    varps: { run: number; kills: number };
    brothers: Record<Brother, BrotherData>;
    tunnel: {
        firstDoorVarbit: number;
        rooms: { x: number; y: number }[];
        chestRoom: number;
        roomHalfWidth: number;
        ladders: { loc: number; room: number; bit: number; landing: Tile }[];
        connections: { name: string; bit: number; rooms: [number, number] }[];
        doorLocs: { first: number; last: number; secondFirst: number; secondLast: number };
        /** The leaves a door swings to as the player goes through: the right leaves' and the left leaves'. */
        openLeaves: { right: number; left: number };
        chest: { loc: number; bit: number };
        hiddenBrotherSpawn: Tile;
    };
    kills: { levelSumShift: number; levelSumBits: number; killCountShift: number; killCountBits: number };
    messages: Record<string, string>;
    puzzle: { widget: number; sequence: number[]; answers: number[]; modelSets: number[] };
    overlay: number;
    prayerDrain: { base: number; perBrother: number; intervalTicks: number };
    faces: { animation: number; zoom: number; brothers: Record<Brother, { child: number; inCrypt: string; inTunnel: string }> };
    doorSpawns: { outOf: number; brother: number; npcs: { npc: string; weight: number }[]; roomLimit: number };
    chest: {
        maxRolls: number;
        barrowsChance: { base: number; perBrother: number };
        levelSumCap: number;
        potentialPerBrother: number;
        table: ChestEntry[];
        jingle: string;
    };
}

export const loadBarrowsData = (): BarrowsData => JSON.parse(readFileSync(dataPath('config', 'barrows.json'), 'utf8'));

export const BROTHERS: Brother[] = ['ahrim', 'dharok', 'guthan', 'karil', 'torag', 'verac'];

export interface BarrowsRun {
    /** The brothers killed this run. */
    killed: Brother[];
    /** The crypt whose sarcophagus hides the tunnel; its brother waits at the chest. */
    tunnelCrypt: Brother;
    /** Which of the tunnel's four ladders this run's tunnel opens beside. */
    ladder: number;
    /** The connections between rooms whose doors open this run, by name. */
    open: string[];
    /** The chest opened (its brother has come out) and looted. */
    chestOpen: boolean;
    looted: boolean;
    /** The chest-room door's puzzle answered this run: the door opens freely until the doors change. */
    puzzleSolved: boolean;
    /** Brothers and tunnel monsters killed this run, and the sum of their combat levels. */
    killCount: number;
    levelSum: number;
}

export type Random = () => number;

const pick = <T>(items: T[], random: Random): T => items[Math.floor(random() * items.length)];

const inclusive = (min: number, max: number, random: Random): number => min + Math.floor(random() * (max - min + 1));

/** The connections that lead into the chest room. */
export const chestDoors = (data: BarrowsData): string[] =>
    data.tunnel.connections.filter(connection => connection.rooms.includes(data.tunnel.chestRoom)).map(connection => connection.name);

/** Whether the rooms joined by the open connections (never through the chest room) reach from one room to another. */
const reaches = (data: BarrowsData, open: string[], from: number, to: number): boolean => {
    const seen = new Set([from]);
    const queue = [from];
    while (queue.length > 0) {
        const room = queue.shift()!;
        if (room === to) {
            return true;
        }
        for (const connection of data.tunnel.connections) {
            if (!open.includes(connection.name) || !connection.rooms.includes(room)) {
                continue;
            }
            const next = connection.rooms[0] === room ? connection.rooms[1] : connection.rooms[0];
            if (next !== data.tunnel.chestRoom && !seen.has(next)) {
                seen.add(next);
                queue.push(next);
            }
        }
    }
    return false;
};

/**
 * Which doors open, for a tunnel entered by a ladder: exactly one door into the chest room (the puzzle door), and of
 * the others each opens or not at random, so long as the ladder's room reaches the puzzle door's room. The game's own
 * way of choosing is not recorded; only that the doors change every run and on a wrong puzzle answer [2006].
 */
export const rollDoors = (data: BarrowsData, ladder: number, random: Random): string[] => {
    const into = chestDoors(data);
    const ring = data.tunnel.connections.map(connection => connection.name).filter(name => !into.includes(name));
    const start = data.tunnel.ladders[ladder].room;
    for (;;) {
        const puzzle = pick(into, random);
        const connection = data.tunnel.connections.find(candidate => candidate.name === puzzle)!;
        const outside = connection.rooms[0] === data.tunnel.chestRoom ? connection.rooms[1] : connection.rooms[0];
        const open = ring.filter(() => random() < 0.5);
        if (reaches(data, open, start, outside)) {
            return [...open, puzzle];
        }
    }
};

export const newRun = (data: BarrowsData, random: Random): BarrowsRun => {
    const ladder = Math.floor(random() * data.tunnel.ladders.length);
    return {
        killed: [],
        tunnelCrypt: pick(BROTHERS, random),
        ladder,
        open: rollDoors(data, ladder, random),
        chestOpen: false,
        looted: false,
        puzzleSolved: false,
        killCount: 0,
        levelSum: 0,
    };
};

/** Varp 452 as the client reads it: the ladder shown, and each connection's doors (0 opens, 1 does not). */
export const runVarp = (data: BarrowsData, run: BarrowsRun): number => {
    let value = 1 << data.tunnel.ladders[run.ladder].bit;
    for (const connection of data.tunnel.connections) {
        if (!run.open.includes(connection.name)) {
            value |= 1 << connection.bit;
        }
    }
    return value | 0;
};

/** Varp 453 as the client reads it: the brothers killed, the levels killed, the chest open, the kill count. */
export const killsVarp = (data: BarrowsData, run: BarrowsRun): number => {
    const { kills } = data;
    let value = 0;
    for (const brother of run.killed) {
        value |= 1 << data.brothers[brother].killedBit;
    }
    value |= Math.min(run.levelSum, (1 << kills.levelSumBits) - 1) << kills.levelSumShift;
    if (run.chestOpen) {
        value |= 1 << data.tunnel.chest.bit;
    }
    value |= Math.min(run.killCount, (1 << kills.killCountBits) - 1) << kills.killCountShift;
    return value | 0;
};

/** The prayer points the crypts and tunnels drain each time, by the brothers killed. */
export const prayerDrain = (data: BarrowsData, run: BarrowsRun): number =>
    data.prayerDrain.base + data.prayerDrain.perBrother * run.killed.length;

/** The face that haunts the player as their prayer is drained: one of the brothers killed, red in the crypts and green in the tunnels. */
export const rollFace = (data: BarrowsData, run: BarrowsRun, inTunnel: boolean, random: Random): { child: number; item: string } | null => {
    if (run.killed.length === 0) {
        return null;
    }
    const { child, inCrypt, inTunnel: green } = data.faces.brothers[run.killed[Math.floor(random() * run.killed.length)]];
    return { child, item: inTunnel ? green : inCrypt };
};

/** What a tunnel door lets out as it opens: a brother, a monster, or (most often) nothing. */
export const rollDoorSpawn = (data: BarrowsData, random: Random): 'brother' | { npc: string } | null => {
    const { outOf, brother, npcs } = data.doorSpawns;
    let roll = Math.floor(random() * outOf);
    if (roll < brother) {
        return 'brother';
    }
    roll -= brother;
    for (const { npc, weight } of npcs) {
        if (roll < weight) {
            return { npc };
        }
        roll -= weight;
    }
    return null;
};

export interface Reward {
    item: string;
    amount: number;
}

/**
 * What the chest gives: one roll and one more per brother killed; each roll is a Barrows item of a killed brother at
 * 1/(450 - 58N), never the same twice, or else an item of the table, chosen by a number up to the run's reward
 * potential (the levels killed, at most 1000, and 2 a brother).
 */
export const rollChest = (data: BarrowsData, run: BarrowsRun, setsOf: (brother: Brother) => string[], random: Random): Reward[] => {
    const { chest } = data;
    const brothers = run.killed.length;
    const rolls = Math.min(chest.maxRolls, 1 + brothers);
    const potential = Math.min(run.levelSum, chest.levelSumCap) + chest.potentialPerBrother * brothers;
    const left = run.killed.flatMap(setsOf);
    const rewards: Reward[] = [];
    for (let roll = 0; roll < rolls; roll++) {
        if (brothers > 0 && left.length > 0 && random() < 1 / (chest.barrowsChance.base - chest.barrowsChance.perBrother * brothers)) {
            const item = left.splice(Math.floor(random() * left.length), 1)[0];
            rewards.push({ item, amount: 1 });
            continue;
        }
        const reached = 1 + Math.floor(random() * Math.max(1, potential));
        const entry = [...chest.table].reverse().find(candidate => candidate.from <= reached) ?? chest.table[0];
        const item = Array.isArray(entry.item) ? pick(entry.item, random) : entry.item;
        rewards.push({ item, amount: inclusive(entry.min, entry.max, random) });
    }
    return rewards;
};

/** The puzzle a chest-room door asks: three shapes of one set in order, and the three answers, shuffled. */
export interface Puzzle {
    sequence: number[];
    answers: number[];
    right: number;
}

export const rollPuzzle = (data: BarrowsData, random: Random): Puzzle => {
    const set = pick(data.puzzle.modelSets, random);
    const answers = [set, set + 1, set + 2];
    for (let index = answers.length - 1; index > 0; index--) {
        const other = Math.floor(random() * (index + 1));
        [answers[index], answers[other]] = [answers[other], answers[index]];
    }
    return { sequence: [set + 3, set + 4, set + 5], answers, right: set };
};

/** Whether a tile lies in a box. */
export const inBox = (box: Box, x: number, y: number): boolean => x >= box.minX && x <= box.maxX && y >= box.minY && y <= box.maxY;

/** A run as it is saved, and back. */
export const isRun = (value: unknown): value is BarrowsRun =>
    typeof value === 'object' &&
    value !== null &&
    Array.isArray((value as BarrowsRun).killed) &&
    typeof (value as BarrowsRun).tunnelCrypt === 'string';
