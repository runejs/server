import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';

/**
 * How a player means to attack: with a spell (cast from the book, or autocast), or by any other means.
 */
export type AttackMeans = 'magic' | 'other';

/**
 * When a rule is asked: as the player clicks to attack; before a swing of a fight they are in; or for an attack nobody asked for, a strike
 * back or one that spreads. A rule whose answer is a talk box opens it at a click or a swing, and never unasked.
 */
export type AttackMoment = 'click' | 'swing' | 'unasked';

/**
 * A place's or a creature's own rule on who may attack whom, and how: the message that refuses the attack, an empty
 * string to refuse it without a word, or undefined to let it be (the Mage Arena, where Kolodion allows only magic).
 */
export type AttackRule = (player: Player, target: Actor, means: AttackMeans, moment: AttackMoment) => string | undefined;

export interface AttackRuleOptions {
    /**
     * Asked before every swing too, not only as the fight begins: for a rule on what may change in the middle of a fight, as a quest's stage.
     * Not needed for what the player wears: a click on an item ends the fight, and the next click on Attack asks anew. A swing it refuses ends
     * the fight. Lost City 377 asks all of its rules so (npc_is_attackable).
     */
    everySwing?: boolean;
}

const rules = new Map<string, { rule: AttackRule; everySwing: boolean }>();

/**
 * Sets the rule kept under this name, replacing any earlier one of that name (a plugin loaded again).
 */
export const setAttackRule = (name: string, rule: AttackRule, { everySwing = false }: AttackRuleOptions = {}): void => {
    rules.set(name, { rule, everySwing });
};

/**
 * Whether a rule refuses the player's attack, telling them so unless they did not ask for it.
 */
export const attackRefused = (player: Player, target: Actor, means: AttackMeans, moment: AttackMoment = 'click'): boolean => {
    for (const { rule, everySwing } of rules.values()) {
        if (moment === 'swing' && !everySwing) {
            continue;
        }
        const refusal = rule(player, target, means, moment);
        if (refusal === undefined) {
            continue;
        }
        if (refusal && moment !== 'unasked') {
            player.sendMessage(refusal);
        }
        return true;
    }
    return false;
};
