import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';

/**
 * How a player means to attack: with a spell (cast from the book, or autocast), or by any other means.
 */
export type AttackMeans = 'magic' | 'other';

/**
 * A place's or a creature's own rule on who may attack whom, and how: the message that refuses the attack, an empty
 * string to refuse it without a word, or undefined to let it be (the Mage Arena, where Kolodion allows only magic).
 */
export type AttackRule = (player: Player, target: Actor, means: AttackMeans) => string | undefined;

const rules = new Map<string, AttackRule>();

/**
 * Sets the rule kept under this name, replacing any earlier one of that name (a plugin loaded again).
 */
export const setAttackRule = (name: string, rule: AttackRule): void => {
    rules.set(name, rule);
};

/**
 * Whether a rule refuses the player's attack, telling them so unless `quiet` (a retaliation the player did not ask
 * for).
 */
export const attackRefused = (player: Player, target: Actor, means: AttackMeans, quiet = false): boolean => {
    for (const rule of rules.values()) {
        const refusal = rule(player, target, means);
        if (refusal === undefined) {
            continue;
        }
        if (refusal && !quiet) {
            player.sendMessage(refusal);
        }
        return true;
    }
    return false;
};
