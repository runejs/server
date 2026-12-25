import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';

/** The machetes, best last: the player wields the one they work with ("not just have one in your inventory": Jagex, article 1987). */
export interface Machete {
    key: string;
    /** How much better than a plain one it cuts, in the roll's own terms (the OSRS wiki's charts of the three jungles). */
    better: number;
    prepare: number;
    mend: { start: number; mid: number; end: number };
}

export const MACHETES: Machete[] = [
    { key: 'rs:machete', better: 0, prepare: 2389, mend: { start: 2384, mid: 2385, end: 2386 } },
    { key: 'rs:opal_machete', better: 5, prepare: 2429, mend: { start: 2420, mid: 2421, end: 2422 } },
    { key: 'rs:jade_machete', better: 21, prepare: 2430, mend: { start: 2423, mid: 2424, end: 2425 } },
    { key: 'rs:red_topaz_machete', better: 36, prepare: 2431, mend: { start: 2426, mid: 2427, end: 2428 } },
];

export const wieldedMachete = (player: Player): Machete | undefined => MACHETES.find(({ key }) => player.isItemEquipped(key));

/** The best at hand, held or in the pack: for mending and whittling, which ask for no more than having one. */
export const macheteAtHand = (player: Player): Machete | undefined =>
    wieldedMachete(player) ?? [...MACHETES].reverse().find(({ key }) => player.inventory.has(gameId(key)));
