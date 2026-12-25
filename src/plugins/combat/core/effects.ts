import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { Skill, type SkillName } from '@engine/world/actor/skills';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { protectsFrom } from '../prayer/prayers';
import { npcDetailsOf } from './npc-details';
import type { CombatSpell, DrainOnHit } from './spells';

/**
 * The effects of the curse and binding spells, as `player_magic.rs2` and `npc_combat_magic.rs2` have them: a
 * curse lowers a stat once, by a constant plus a share of the base level, and not again until it has come back;
 * a binding holds the target's feet for its ticks, and for five ticks after that the target is immune to another.
 */
const FREEZE_IMMUNITY_TICKS = 5;

/**
 * The level a stat comes back to: a player's from their experience, an NPC's from its config.
 */
export const baseLevelOf = (actor: Actor, skill: SkillName): number => {
    if (isPlayer(actor)) {
        return actor.skills.getLevelForExp(actor.skills.get(skill).exp);
    }
    if (isNpc(actor)) {
        return npcDetailsOf(actor)?.skills?.[skill] ?? 1;
    }
    return actor.skills.get(skill).level;
};

/**
 * Whether a curse has already taken hold. A player may not cast another then; what a monster does is its own (NpcCurseHabit).
 */
export const isDrained = (actor: Actor, skill: SkillName): boolean => actor.skills.get(skill).level < baseLevelOf(actor, skill);

/**
 * Sets a stat's current level, telling a player's client. Boosts and drains wear back to the base level on the
 * regeneration timers.
 */
export const setStat = (actor: Actor, skill: SkillName, level: number): void => {
    actor.skills.setLevel(skill, level);
    if (isPlayer(actor)) {
        actor.outgoingPackets.updateSkill(actor.skills.getSkillId(skill), level, actor.skills.get(skill).exp);
    }
};

/**
 * Raises the stat by the constant plus the percentage of its base level, to no more than that over the base,
 * as the game's `stat_boost`; a stat already higher is left as it is.
 */
export const boostStat = (actor: Actor, skill: SkillName, constant: number, percent: number): void => {
    const base = baseLevelOf(actor, skill);
    const boost = constant + Math.floor((base * percent) / 100);
    const current = actor.skills.get(skill).level;
    const boosted = Math.min(current + boost, base + boost);
    if (boosted > current) {
        setStat(actor, skill, boosted);
    }
};

/**
 * Restores a lowered stat by the constant plus the percentage of its base level, never past the base, as the
 * game's `stat_heal`.
 */
export const healStat = (actor: Actor, skill: SkillName, constant: number, percent: number): void => {
    const base = baseLevelOf(actor, skill);
    const current = actor.skills.get(skill).level;
    if (current < base) {
        setStat(actor, skill, Math.min(base, current + constant + Math.floor((base * percent) / 100)));
    }
};

/**
 * Lowers the stat by the constant plus the percentage of its current level, never below zero, as the game's
 * `stat_drain`.
 */
export const drainCurrentStat = (actor: Actor, skill: SkillName, constant: number, percent: number): void => {
    const current = actor.skills.get(skill).level;
    setStat(actor, skill, Math.max(0, current - constant - Math.floor((current * percent) / 100)));
};

/**
 * Lowers the stat by the constant plus the percentage of the base level, never below zero, as `stat_sub`.
 */
export const drainStat = (actor: Actor, skill: SkillName, constant: number, percent: number): void => {
    const current = actor.skills.get(skill).level;
    setStat(actor, skill, Math.max(0, current - Math.floor(constant + (baseLevelOf(actor, skill) * percent) / 100)));
};

/**
 * Whether the target is within the ticks after a freeze in which another cannot take.
 */
export const isImmuneToFreeze = (target: Actor): boolean =>
    !target.isFrozen() && target.tickQueue.currentTick < target.frozenUntilTick + FREEZE_IMMUNITY_TICKS;

/** Content's refusal of one spell on one target, as the line that says so, or undefined to let it be (a duel's hold spells). */
export type SpellRule = (caster: Player, target: Actor, spell: CombatSpell) => string | undefined;

const spellRules = new Map<string, SpellRule>();

/** Sets the rule kept under this name, replacing any earlier one of that name (a plugin loaded again). */
export const setSpellRule = (name: string, rule: SpellRule): void => {
    spellRules.set(name, rule);
};

/**
 * Whether the spell's effect could take on the target now, telling the caster why not: a stat already lowered,
 * a target already held or just released.
 */
export const spellEffectAllowed = (caster: Player, target: Actor, spell: CombatSpell): boolean => {
    for (const rule of spellRules.values()) {
        const refusal = rule(caster, target, spell);
        if (refusal !== undefined) {
            caster.sendMessage(refusal);
            return false;
        }
    }
    if (spell.freeze) {
        if (target.isFrozen()) {
            caster.sendMessage('Your target is already held by a magical force.');
            return false;
        }
        if (isImmuneToFreeze(target)) {
            caster.sendMessage('Your target is currently immune to that spell.');
            return false;
        }
    }
    if (spell.drain && isDrained(target, spell.drain.skill)) {
        // The game's own wording differs between the two low curses and the rest, and Confuse on a player
        // carried a second full stop
        const lowered = spell.key === 'rs:confuse' || spell.key === 'rs:weaken';
        const stop = spell.key === 'rs:confuse' && isPlayer(target) ? '..' : '.';
        caster.sendMessage(`Your foe's ${spell.drain.skill} has already been ${lowered ? 'lowered' : 'weakened'}${stop}`);
        return false;
    }
    return true;
};

const drainOnHit = (caster: Actor, target: Actor, { skill, constant, percent, when, monsters, line }: DrainOnHit): void => {
    if (monsters === false && isNpc(caster)) {
        return;
    }
    const current = target.skills.get(skill).level;
    const base = baseLevelOf(target, skill);
    if (when !== 'always' && (current < base || (when === 'at_base' && current > base))) {
        return;
    }
    drainStat(target, skill, constant, percent);
    if (line && isPlayer(target)) {
        target.sendMessage(line);
    }
};

/**
 * The spell has landed: the curse takes, the binding holds. An NPC is held a tick longer, as the game holds it;
 * a player protecting from magic is held half as long.
 */
export const applySpellEffects = (caster: Actor, target: Actor, spell: CombatSpell, stacks = false): void => {
    if (spell.drain && (stacks || !isDrained(target, spell.drain.skill))) {
        // The share is of the level as it stands: 37 to 35 by a catablepon, 112 to 106 by Ahrim (recorded)
        drainCurrentStat(target, spell.drain.skill, spell.drain.constant, spell.drain.percent);
        if (isPlayer(target)) {
            target.sendMessage(spell.drain.line ?? 'You feel weakened.');
        }
    }
    if (spell.drainOnHit) {
        drainOnHit(caster, target, spell.drainOnHit);
    }
    if (spell.freeze) {
        if (isNpc(target)) {
            target.freeze(spell.freeze + 1);
        } else {
            target.freeze(isPlayer(target) && protectsFrom(target, 'magic') ? Math.floor(spell.freeze / 2) : spell.freeze);
        }
    }
};

/** Puts every stat but hitpoints back at its level, or only takes off what a potion lent it. */
export const restoreStats = (player: Player, which: 'all' | 'boosted' = 'all'): void => {
    player.skills.values.forEach((value, skillId) => {
        if (!value || skillId === Skill.HITPOINTS) {
            return;
        }
        const level = player.skills.getLevelForExp(value.exp);
        if (which === 'all' ? value.level !== level : value.level > level) {
            player.skills.setLevel(skillId, level);
            player.outgoingPackets.updateSkill(skillId, level, value.exp);
        }
    });
};
