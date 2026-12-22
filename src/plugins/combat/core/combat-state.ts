import type { Actor } from '@engine/world/actor/actor';
import { Skill } from '@engine/world/actor/skills';
import { isNpc, isPlayer } from '@engine/world/actor/util';

/**
 * How many ticks after their last swing or the last hit on them an actor still counts as in combat.
 */
export const IN_COMBAT_TICKS = 8;

/**
 * Who an actor is fighting, when they may next swing, who has hit them and how hard. Lives in the actor's
 * metadata; ticks are the actor's own tick-queue counter, so every comparison is against that counter.
 */
export interface CombatState {
    target: Actor | null;
    // The first tick the actor may swing on
    nextAttackTick: number;
    // The tick the actor last swung or was last hit
    lastCombatTick: number;
    // The tick each attacker last hit the actor
    attackers: Map<Actor, number>;
    // Damage each actor has dealt since the actor last revived
    damageLog: Map<Actor, number>;
    // Those whose attackers or damage log have this actor, to be told to forget it when it leaves the world
    rememberedBy: Set<Actor>;
    dying: boolean;
    // An NPC's full hitpoints, recorded when it enters the world; a player's come from their experience
    maxHitpoints: number | null;
    // Poison severity: positive and poisoned, zero and clear, negative and immune for that many timer runs
    poison: number;
    // An NPC turned into another to fight (turnOn's `as`): its own full hitpoints, restored when it stands down
    hitpointsBeforeTurn?: number;
    // A dragon that breathes from afar: whether it is keeping its distance or has closed in to bite
    breathMode?: 'range' | 'melee';
    // A fight content started (turnOn): where it began and how far from there the NPC follows its target, in
    // place of the leash its spawn gives it
    leash?: { x: number; y: number; range: number };
}

export const combatStateOf = (actor: Actor): CombatState => {
    if (!actor.metadata.combat) {
        actor.metadata.combat = {
            target: null,
            nextAttackTick: Number.NEGATIVE_INFINITY,
            lastCombatTick: Number.NEGATIVE_INFINITY,
            attackers: new Map(),
            damageLog: new Map(),
            rememberedBy: new Set(),
            dying: false,
            maxHitpoints: null,
            poison: 0,
        };
        actor.onLeave(() => forgetLeaver(actor));
    }
    return actor.metadata.combat;
};

/** Notes an attack, and with one that landed its damage. One who has left the world is not noted: it would be for good. */
export const rememberAttack = (target: Actor, attacker: Actor, damage?: number): void => {
    if (attacker.hasLeft) {
        return;
    }
    const state = combatStateOf(target);
    state.attackers.set(attacker, target.tickQueue.currentTick);
    if (damage !== undefined) {
        state.damageLog.set(attacker, (state.damageLog.get(attacker) ?? 0) + damage);
    }
    combatStateOf(attacker).rememberedBy.add(target);
};

/** Clears who has attacked the actor and how hard. */
export const forgetAttackers = (actor: Actor): void => {
    const { attackers, damageLog } = combatStateOf(actor);
    for (const attacker of [...attackers.keys(), ...damageLog.keys()]) {
        attacker.metadata.combat?.rememberedBy.delete(actor);
    }
    attackers.clear();
    damageLog.clear();
};

/**
 * An actor that has left is forgotten by all it fought: a monster that lives on would otherwise hold every player who
 * ever struck it. Its own log stays as it is, for whoever is still settling its death.
 */
const forgetLeaver = (actor: Actor): void => {
    const state = combatStateOf(actor);
    for (const other of state.rememberedBy) {
        other.metadata.combat?.attackers.delete(actor);
        other.metadata.combat?.damageLog.delete(actor);
    }
    state.rememberedBy.clear();
    for (const attacker of [...state.attackers.keys(), ...state.damageLog.keys()]) {
        attacker.metadata.combat?.rememberedBy.delete(actor);
    }
};

export const isDying = (actor: Actor): boolean => actor.metadata.combat?.dying === true;

export const inCombat = (actor: Actor): boolean => actor.tickQueue.currentTick - combatStateOf(actor).lastCombatTick < IN_COMBAT_TICKS;

const combatListeners: ((actor: Actor, entering: boolean) => void)[] = [];

/** Hears every swing an actor makes and every hit on them, and whether it brought them into combat. */
export const onCombatTick = (listener: (actor: Actor, entering: boolean) => void): void => {
    combatListeners.push(listener);
};

/** An actor swung or was hit: they are in combat from this tick. */
export const markInCombat = (actor: Actor): void => {
    const entering = !inCombat(actor);
    combatStateOf(actor).lastCombatTick = actor.tickQueue.currentTick;
    for (const listener of combatListeners) {
        listener(actor, entering);
    }
};

/**
 * Everyone who has hit the actor within the combat window.
 */
export const underAttackBy = (actor: Actor): Actor[] => {
    const now = actor.tickQueue.currentTick;
    const attackers: Actor[] = [];
    for (const [attacker, tick] of combatStateOf(actor).attackers) {
        if (now - tick < IN_COMBAT_TICKS && !isDying(attacker) && !(isNpc(attacker) && !attacker.exists)) {
            attackers.push(attacker);
        }
    }
    return attackers;
};

/**
 * The tick the actor was last attacked, or negative infinity when never.
 */
export const lastHitTick = (actor: Actor): number => {
    let last = Number.NEGATIVE_INFINITY;
    for (const tick of combatStateOf(actor).attackers.values()) {
        last = Math.max(last, tick);
    }
    return last;
};

/**
 * Whoever has dealt the actor the most damage, who gets the kill and the drops.
 */
export const topDamageDealer = (state: CombatState): Actor | null => {
    let top: Actor | null = null;
    let most = 0;
    for (const [actor, damage] of state.damageLog) {
        if (damage > most) {
            top = actor;
            most = damage;
        }
    }
    return top;
};

export const hitpointsOf = (actor: Actor): number => actor.skills.hitpoints.level;

export const maxHitpointsOf = (actor: Actor): number => {
    if (isPlayer(actor)) {
        return actor.skills.hitpoints.levelForExp;
    }
    return combatStateOf(actor).maxHitpoints ?? actor.skills.hitpoints.level;
};

/**
 * Sets the actor's hitpoints and, for a player, tells their client.
 */
export const setHitpoints = (actor: Actor, hitpoints: number): void => {
    actor.skills.setLevel(Skill.HITPOINTS, hitpoints);
    if (isPlayer(actor)) {
        actor.outgoingPackets.updateSkill(Skill.HITPOINTS, hitpoints, actor.skills.hitpoints.exp);
    }
};
