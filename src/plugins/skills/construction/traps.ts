import type { CacheRef } from '@engine/config/cache-refs';

/**
 * The five traps of a dungeon, as recorded in challenge mode (OSRS, rsprox 2530, 2880, 2885): the gestures, pictures and sounds, the experience of one that is
 * avoided, and how soon whoever is still there is tried again. All five are avoided as often: 30 of 256 at Agility 1 and 210 at 99 (Mod Ash, 24 May 2020, on the
 * OSRS wiki: "a 12% chance of being passed at level 1, and an 82% chance at level 99").
 */
export type TrapKind = 'spike_trap' | 'man_trap' | 'tangle_vine' | 'marble_trap' | 'teleport_trap';

export interface Trap {
    /** What is seen of it, on the tile when it is avoided and on the player when it is not; the marbles are seen rolling, and a hole opens. */
    picture?: number;
    avoided: { sound: CacheRef; xp: number };
    /** The vine alone waits longer once it has let go of whom it caught. */
    sprung: { sound?: CacheRef; gesture: number; again?: number };
    /** What it takes, a tick after it springs. */
    hits?: [least: number, most: number];
    /** How many ticks later whoever is still there is tried again, avoided or sprung. */
    again: number;
}

export const TRAPS: Readonly<Record<TrapKind, Trap>> = {
    spike_trap: {
        picture: 615,
        avoided: { sound: 'rs:sound/floor_spikes_avoid', xp: 5 },
        sprung: { sound: 'rs:sound/floor_spikes', gesture: 3626 },
        hits: [3, 5],
        again: 6,
    },
    man_trap: {
        picture: 616,
        avoided: { sound: 'rs:sound/poh_man_trap_avoid', xp: 7.5 },
        sprung: { sound: 'rs:sound/poh_man_trap', gesture: 3630 },
        hits: [9, 11],
        again: 6,
    },
    tangle_vine: {
        picture: 617,
        avoided: { sound: 'rs:sound/poh_tanglevine_dissappear', xp: 10 },
        sprung: { sound: 'rs:sound/poh_tanglevine', gesture: 3634, again: 12 },
        again: 6,
    },
    marble_trap: {
        avoided: { sound: 'rs:sound/poh_marbles_avoid', xp: 15 },
        sprung: { sound: 'rs:sound/poh_marbles', gesture: 3639 },
        again: 9,
    },
    teleport_trap: {
        avoided: { sound: 'rs:sound/land_flat', xp: 20 },
        sprung: { gesture: 1950 },
        again: 6,
    },
};

export const AVOIDED_OF_256: [low: number, high: number] = [30, 210];

/** What a marble trap takes of a player's Agility: a twentieth of it and one (the OSRS wiki; five recorded at 99). */
export const SKID = { constant: 1, percent: 5 };
