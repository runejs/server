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

/**
 * The farthest any of its attacks reaches.
 */
export const farthestReach = (attacks: NpcAttackConfig[]): number => Math.max(...attacks.map(attack => attack.attackRange));

/**
 * Whether an attack that lowers stats could take: none of them is lowered already (2004scape's npc_debuff_allowed),
 * whether it is an attack of the NPC's own or a curse of the spellbook (Melzar's Weaken and Curse).
 */
export const drainsAllowed = (attack: NpcAttackConfig, target: Actor): boolean => {
    const curse = attack.spell ? spellByKey(attack.spell)?.drain : undefined;
    return !attack.drains?.some(drain => isDrained(target, drain.skill)) && !(curse && isDrained(target, curse.skill));
};

/**
 * The attack the NPC makes this turn: one of those that reach the target, picked by weight, leaving out one that
 * lowers stats while any of them is lowered already (the skeleton mage swings instead). Nothing is rolled when only
 * one can, so an NPC with one way of attacking draws no random number for it. Null when none of several reaches.
 */
export const chooseAttack = (npc: Npc, target: Actor, attacks: NpcAttackConfig[]): NpcAttackConfig | null => {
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
