import type { SkillName } from '@engine/world/actor/skills';
import * as table from '../../../../data/config/potions.json';

/**
 * A stat a potion changes: the stat, a constant, and a percentage, as 2004scape's consume table writes them.
 */
export type StatChange = [SkillName, number, number];

/**
 * A potion from `data/config/potions.json`: its item ids from four doses to one, the line it says, and what it
 * does. `boost` raises over the base, `heal` restores towards it, `drain` lowers from the current level (from
 * hitpoints, as damage), `cure_poison` cures and leaves that many poison-timer runs of immunity, `antifire`
 * resists dragonfire, `energy` gives back that percent of run energy.
 */
export interface Potion {
    key: string;
    doses: number[];
    message: string;
    boost?: StatChange[];
    heal?: StatChange[];
    drain?: StatChange[];
    cure_poison?: number;
    // Dragonfire resistance, from the dose on, for the antifire potion's six minutes
    antifire?: boolean;
    // Run energy given back, in percent of full
    energy?: number;
}

export const potions: Potion[] = Object.entries(table as unknown as Record<string, Omit<Potion, 'key'> | string>)
    .filter((entry): entry is [string, Omit<Potion, 'key'>] => entry[0].startsWith('rs:') && typeof entry[1] === 'object')
    .map(([key, potion]) => ({ key, ...potion }));

/**
 * The potion and the dose an item id holds, four for a full potion and one for its last.
 */
export const potionOf = (itemId: number): { potion: Potion; dosesLeft: number } | null => {
    for (const potion of potions) {
        const index = potion.doses.indexOf(itemId);
        if (index !== -1) {
            return { potion, dosesLeft: potion.doses.length - index };
        }
    }
    return null;
};
