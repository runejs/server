import { findItem } from '@engine/config/config-handler';
import type { Burnable } from './types';

/** The gnomish firelighters of 20 February 2006, the logs they colour and the fires those burn as. */
export const COLOURS = [
    { colour: 'red', firelighter: 'rs:red_firelighter', logs: 'rs:red_logs', fire: 11404 },
    { colour: 'green', firelighter: 'rs:green_firelighter', logs: 'rs:green_logs', fire: 11405 },
    { colour: 'blue', firelighter: 'rs:blue_firelighter', logs: 'rs:blue_logs', fire: 11406 },
];

// using ! here because we know the items exist
export const FIREMAKING_LOGS: Burnable[] = [
    {
        logItem: findItem('rs:logs')!,
        requiredLevel: 1,
        experienceGained: 40,
    },
    {
        logItem: findItem('rs:achey_logs')!,
        requiredLevel: 1,
        experienceGained: 40,
    },
    {
        logItem: findItem('rs:oak_logs')!,
        requiredLevel: 15,
        experienceGained: 60,
    },
    {
        logItem: findItem('rs:willow_logs')!,
        requiredLevel: 30,
        experienceGained: 90,
    },
    {
        logItem: findItem('rs:teak_logs')!,
        requiredLevel: 35,
        experienceGained: 105,
    },
    {
        logItem: findItem('rs:maple_logs')!,
        requiredLevel: 45,
        experienceGained: 135,
    },
    {
        logItem: findItem('rs:mahogany_logs')!,
        requiredLevel: 50,
        experienceGained: 157.5,
    },
    {
        logItem: findItem('rs:yew_logs')!,
        requiredLevel: 60,
        experienceGained: 202.5,
    },
    {
        logItem: findItem('rs:magic_logs')!,
        requiredLevel: 75,
        experienceGained: 303.8,
    },
    // They always catch: Jagex's manual (Firemaking - Extra Features, article 1713, 2 November 2006). The fires are told apart by
    // the 435's own colours. UNVERIFIED (MF-58): the coloured logs' XP is the OSRS wiki's, which logs no change. A 2006 page
    // would settle it.
    ...COLOURS.map(({ logs, fire }) => ({
        logItem: findItem(logs)!,
        requiredLevel: 1,
        experienceGained: 50,
        colouredFire: fire,
    })),
];
