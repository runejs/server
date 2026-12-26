import type { Player } from '@engine/world/actor/player/player';
import type { WorldItem } from '@engine/world/items/world-item';

/** A Telekinetic Grab about to be cast, by one who has the level and the runes. */
export interface Grab {
    /**
     * Casts it, for its runes; gives how many client cycles it is on its way, from which `heardAfter` makes the ticks until it is heard at the
     * item. The experience is for whoever calls it to give.
     */
    cast: (heardAfter?: (cycles: number) => number) => number;
    experience: number;
}

/** Takes a grab at an item over: true when it has dealt with it, and nothing is fetched. */
export type TelegrabRule = (player: Player, worldItem: WorldItem, grab: Grab) => boolean;

const rules = new Map<string, TelegrabRule>();

export const setTelegrabRule = (name: string, rule: TelegrabRule): void => {
    rules.set(name, rule);
};

export const grabTakenOver = (player: Player, worldItem: WorldItem, grab: Grab): boolean =>
    [...rules.values()].some(rule => rule(player, worldItem, grab));
