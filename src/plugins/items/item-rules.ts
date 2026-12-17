import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';

/**
 * Content's own say over dropping and picking up particular items, ahead of the plain drop and pick-up: a god's
 * cape is reclaimed as it touches the ground, and a player holds only one sacred cape at a time.
 */

/** Takes over a drop: true when it dealt with the item, which then does not reach the floor. */
export type DropRule = (player: Player, item: Item, slot: number) => boolean;

/** Refuses a pick-up with its lines, or undefined to let it be. */
export type PickupRule = (player: Player, itemId: number) => string[] | undefined;

const dropRules = new Map<string, DropRule>();
const pickupRules = new Map<string, PickupRule>();

export const setDropRule = (name: string, rule: DropRule): void => {
    dropRules.set(name, rule);
};

export const setPickupRule = (name: string, rule: PickupRule): void => {
    pickupRules.set(name, rule);
};

/** Whether a rule dealt with the drop itself. */
export const dropTakenOver = (player: Player, item: Item, slot: number): boolean =>
    [...dropRules.values()].some(rule => rule(player, item, slot));

/** Whether a rule refuses the pick-up, telling the player why. */
export const pickupRefused = (player: Player, itemId: number): boolean => {
    for (const rule of pickupRules.values()) {
        const refusal = rule(player, itemId);
        if (refusal) {
            refusal.forEach(line => player.sendMessage(line));
            return true;
        }
    }
    return false;
};
