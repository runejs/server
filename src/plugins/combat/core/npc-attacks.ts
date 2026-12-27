import type { NpcAttackConfig } from '@engine/config/npc-config';
import { random } from '@engine/util/rng';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import { isDrained } from './effects';
import { npcDetailsOf } from './npc-details';
import { withinMeleeReach } from './reach';
import { spellByKey } from './spells';

/**
 * The one way an NPC with no combat block would attack, were it made to: a crush at arm's length.
 */
const FISTS: NpcAttackConfig = { type: 'melee', attackType: 'crush', attackRange: 1, weight: 1 };

/**
 * Every way the NPC attacks, from its config.
 */
export const npcAttacksOf = (npc: Npc): NpcAttackConfig[] => {
    const attacks = npcDetailsOf(npc)?.combat?.attacks;
    return attacks && attacks.length > 0 ? attacks : [FISTS];
};

/** The movement an NPC strikes with, for content that has it strike in its own way: its first attack's own, else its config's; some have none. */
export const swingAnimationOf = (npc: Npc): number | undefined => {
    const inFight = npcDetailsOf(npc)?.combatAnimations?.attack;
    return npcAttacksOf(npc)[0]?.animation ?? (Array.isArray(inFight) ? inFight[0] : inFight);
};

/**
 * Content's say over which of an NPC's attacks it may use against a target: false rules the attack out. A banshee
 * screeches from afar at a player without earmuffs and closes in to strike one wearing them (slayer.plugin.ts).
 */
export type NpcAttackRule = (npc: Npc, target: Actor, attack: NpcAttackConfig) => boolean;

const attackRules = new Map<string, NpcAttackRule>();

/** Sets the rule kept under this name, replacing any earlier one of that name (a plugin loaded again). */
export const setNpcAttackRule = (name: string, rule: NpcAttackRule): void => {
    attackRules.set(name, rule);
};

/**
 * The NPC's attacks that content allows against the target. All of them when content allows none, so a rule can
 * never leave an NPC with no way to fight.
 */
export const usableAttacks = (npc: Npc, target: Actor, attacks: NpcAttackConfig[]): NpcAttackConfig[] => {
    if (attackRules.size === 0) {
        return attacks;
    }
    const rules = [...attackRules.values()];
    const usable = attacks.filter(attack => rules.every(rule => rule(npc, target, attack)));
    return usable.length > 0 ? usable : attacks;
};

/**
 * Content's say that an NPC lets its target be, asked every tick it stands ready to attack: while a rule says true it stays by
 * them and makes no attack, and they are in no fight with it (a battle mage by a follower of its god, training.plugin.ts).
 */
export type TruceRule = (npc: Npc, target: Actor) => boolean;

const truceRules = new Map<string, TruceRule>();

/** Sets the rule kept under this name, replacing any earlier one of that name (a plugin loaded again). */
export const setTruceRule = (name: string, rule: TruceRule): void => {
    truceRules.set(name, rule);
};

export const keepsTruce = (npc: Npc, target: Actor): boolean => [...truceRules.values()].some(rule => rule(npc, target));

/**
 * The farthest any of its attacks reaches.
 */
export const farthestReach = (attacks: NpcAttackConfig[]): number => Math.max(...attacks.map(attack => attack.attackRange));

/** Whether a stat the attack lowers is lowered already, by an attack of the NPC's own or a curse of the spellbook. */
export const findsLowered = (attack: NpcAttackConfig, target: Actor): boolean => {
    const curse = attack.spell ? spellByKey(attack.spell)?.drain : undefined;
    return [...(attack.drains ?? []), ...(curse ? [curse] : [])].some(({ skill }) => isDrained(target, skill));
};

/**
 * Whether the NPC would make an attack that lowers stats: not while one of them is lowered already (Lost City's
 * npc_debuff_allowed; the dark wizards, in recordings), unless its habit is another.
 */
export const drainsAllowed = (attack: NpcAttackConfig, target: Actor): boolean =>
    (attack.whenLowered ?? 'holds') !== 'holds' || !findsLowered(attack, target);

/**
 * The attack the NPC makes this turn: of those content allows, one that reaches the target, picked by weight, leaving out one that
 * lowers stats while any of them is lowered already (the skeleton mage swings instead). Nothing is rolled when only
 * one can, so an NPC with one way of attacking draws no random number for it. Null when none of several reaches.
 */
export const chooseAttack = (npc: Npc, target: Actor, configured: NpcAttackConfig[]): NpcAttackConfig | null => {
    const attacks = usableAttacks(npc, target, configured);
    // One way of attacking needs no choosing: the fight's own reach check is what let the turn through
    if (attacks.length === 1) {
        return attacks[0];
    }
    const reaching = attacks.filter(
        attack =>
            withinMeleeReach(npc, target, attack.attackRange) &&
            // Not made from nearer than its least range
            !(attack.minRange !== undefined && withinMeleeReach(npc, target, attack.minRange - 1)) &&
            drainsAllowed(attack, target),
    );
    if (reaching.length <= 1) {
        return reaching[0] ?? null;
    }
    const total = reaching.reduce((sum, attack) => sum + attack.weight, 0);
    let roll = random() * total;
    for (const attack of reaching) {
        roll -= attack.weight;
        if (roll < 0) {
            return attack;
        }
    }
    return reaching[reaching.length - 1];
};
