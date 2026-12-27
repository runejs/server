import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import { Skill } from '@engine/world/actor/skills';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import type { Departure } from './departure';
import { goesUnnoticed } from './npc-details';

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
    // The tick of the last attack on the actor, kept after whoever made it has died or left
    lastAttackedTick: number;
    // The tick each attacker last hit the actor
    attackers: Map<Actor, number>;
    // Damage each actor in the world has dealt since the actor was last whole
    damageLog: Map<Actor, number>;
    // The same of players who have logged out since, by username: it is the account's, and theirs again if they return
    damageByAbsent: Map<string, number>;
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
    // A fight content started (turnOn) that single-way combat does not know of: it goes on beside any other of its target's
    besideOthers?: boolean;
    // Brought to nothing and not dead (a boss weakened): its fight over, it stays where it is and does not go back to wandering
    laidLow?: boolean;
    // Who last hit the actor, by name: a player's or an NPC's, who may have left since
    lastHitBy?: string;
    // A player's teleports, which blows in the air do not follow them through
    departure?: Departure;
}

export const combatStateOf = (actor: Actor): CombatState => {
    if (!actor.metadata.combat) {
        actor.metadata.combat = {
            target: null,
            nextAttackTick: Number.NEGATIVE_INFINITY,
            lastCombatTick: Number.NEGATIVE_INFINITY,
            attackers: new Map(),
            damageLog: new Map(),
            damageByAbsent: new Map(),
            rememberedBy: new Set(),
            dying: false,
            maxHitpoints: null,
            poison: 0,
            lastAttackedTick: Number.NEGATIVE_INFINITY,
        };
        actor.onLeave(() => forgetLeaver(actor));
    }
    return actor.metadata.combat;
};

const nameOf = (actor: Actor): string => (isPlayer(actor) ? `player ${actor.username}` : `npc ${(actor as Npc).uuid}`);

/**
 * Whether the target does not suspect the attacker: nobody has hit it yet, or somebody else did last (Jagex's Mod Ash, 11 June
 * 2019, on the OSRS wiki's Dorgeshuun crossbow).
 */
export const isUnsuspecting = (target: Actor, attacker: Actor): boolean => combatStateOf(target).lastHitBy !== nameOf(attacker);

/**
 * Notes an attack, and with one that landed its damage. One who has left the world is not noted: it would be for good; and one
 * that goes `unnoticed` is no attacker, though its damage counts.
 */
export const rememberAttack = (target: Actor, attacker: Actor, damage?: number, unnoticed = goesUnnoticed(attacker)): void => {
    if (attacker.hasLeft) {
        return;
    }
    const state = combatStateOf(target);
    if (!unnoticed) {
        state.attackers.set(attacker, target.tickQueue.currentTick);
        state.lastAttackedTick = target.tickQueue.currentTick;
    }
    if (damage !== undefined) {
        state.lastHitBy = nameOf(attacker);
        let dealt = state.damageLog.get(attacker) ?? 0;
        if (isPlayer(attacker)) {
            dealt += state.damageByAbsent.get(attacker.username) ?? 0;
            state.damageByAbsent.delete(attacker.username);
        }
        state.damageLog.set(attacker, dealt + damage);
    }
    combatStateOf(attacker).rememberedBy.add(target);
};

/** Clears how hard the actor has been hit, and by whom: it was whole again, and the count starts anew. */
export const forgetDamage = (actor: Actor): void => {
    const { damageLog, damageByAbsent } = combatStateOf(actor);
    damageLog.clear();
    damageByAbsent.clear();
};

/** Clears who has attacked the actor and how hard. */
export const forgetAttackers = (actor: Actor): void => {
    const { attackers, damageLog } = combatStateOf(actor);
    for (const attacker of [...attackers.keys(), ...damageLog.keys()]) {
        attacker.metadata.combat?.rememberedBy.delete(actor);
    }
    attackers.clear();
    combatStateOf(actor).lastAttackedTick = Number.NEGATIVE_INFINITY;
    forgetDamage(actor);
};

/**
 * An actor that has left is forgotten by all it fought, and forgets them: a monster that lives on would otherwise hold every
 * player who ever struck it, and one waiting for its turn a chain of the dead and departed, each remembering the next. Its
 * death is settled by now (core/death.ts); its log is set aside, not emptied, for a script that still has it in hand.
 */
const forgetLeaver = (actor: Actor): void => {
    const state = combatStateOf(actor);
    for (const other of state.rememberedBy) {
        const theirs = other.metadata.combat;
        const dealt = theirs?.damageLog.get(actor);
        if (dealt && isPlayer(actor)) {
            theirs!.damageByAbsent.set(actor.username, dealt);
        }
        theirs?.attackers.delete(actor);
        theirs?.damageLog.delete(actor);
    }
    state.rememberedBy.clear();
    for (const attacker of [...state.attackers.keys(), ...state.damageLog.keys()]) {
        attacker.metadata.combat?.rememberedBy.delete(actor);
    }
    state.attackers = new Map();
    state.damageLog = new Map();
    state.target = null;
};

export const isDying = (actor: Actor): boolean => actor.metadata.combat?.dying === true;

/**
 * The flinch: how long after the hit that starts a fight whoever was struck swings back, half its attack rate rounded up
 * (the OSRS wiki's Auto Retaliate and Attack speed; Lost City 377 rounds down).
 */
export const flinchTicks = (speed: number): number => Math.ceil(speed / 2);

/** Whether the actor swung or was hit within the last ticks: eight, but for content with a count of its own. */
export const inCombat = (actor: Actor, within = IN_COMBAT_TICKS): boolean =>
    actor.tickQueue.currentTick - combatStateOf(actor).lastCombatTick < within;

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

/** Ten seconds, in ticks: how long after the last hit taken a player is still in the fight for logging out and the home teleport. */
const LEAVING_COMBAT_TICKS = 16;

/**
 * Whether a hit was taken within the last ten seconds (Lost City 377's p_preventlogout of 16), asked by a click. The click is
 * played in the coming tick, which the actor's clock has not counted yet. Whoever dealt it may be dead and gone by then.
 */
export const stillInTheFight = (actor: Actor): boolean =>
    actor.tickQueue.currentTick + 1 - combatStateOf(actor).lastAttackedTick < LEAVING_COMBAT_TICKS;

/**
 * Whoever gets the kill and the drops: the player who has dealt the actor the most damage since it was last whole.
 *
 * Lost City 377's hero points (HeroPoints.ts, and NPC_FINDHERO and FINDHERO in NpcOps.ts and PlayerOps.ts):
 * - they are kept by account, so a player who logs out and is back when it dies still has theirs;
 * - when the one with the most is not online there is no hero, and the drop scripts end there: nothing falls, and the
 *   next one does not get it instead;
 * - only players earn them. Where no player has dealt any, the monster who dealt the most is named, for those who ask
 *   what killed the actor.
 */
export const topDamageDealer = (state: CombatState): Actor | null => {
    let player: Actor | null = null;
    let mostByPlayer = 0;
    let monster: Actor | null = null;
    let mostByMonster = 0;
    for (const [actor, damage] of state.damageLog) {
        if (isPlayer(actor) && damage > mostByPlayer) {
            player = actor;
            mostByPlayer = damage;
        } else if (!isPlayer(actor) && damage > mostByMonster) {
            monster = actor;
            mostByMonster = damage;
        }
    }
    for (const [username, damage] of state.damageByAbsent) {
        if (damage > mostByPlayer) {
            player = activeWorld.findPlayer(username);
            mostByPlayer = damage;
        }
    }
    return mostByPlayer > 0 ? player : monster;
};

/**
 * Whose it is that a monster is brought to nothing: whoever struck the blow. Where that was nobody's, poison or a ring of recoil's return,
 * it is whoever struck it last, and one who was never struck at all is beaten by whom it fights: Lost City 377 asks no more than whom the
 * monster last had to do with (%npc_aggressive_player). Of one who has left the world with a shot in the air it is theirs if they are back.
 */
export const beatenBy = (npc: Actor, source: Actor | null): Actor | null => {
    const state = combatStateOf(npc);
    const striker =
        source ??
        [...state.damageLog.keys(), ...state.attackers.keys()].find(actor => nameOf(actor) === state.lastHitBy) ??
        topDamageDealer(state) ??
        (state.target && isPlayer(state.target) ? state.target : null);
    return striker?.hasLeft ? (isPlayer(striker) ? activeWorld.findPlayer(striker.username) : null) : striker;
};

export const hitpointsOf = (actor: Actor): number => actor.skills.hitpoints.level;

export const maxHitpointsOf = (actor: Actor): number => {
    if (isPlayer(actor)) {
        return actor.skills.hitpoints.levelForExp;
    }
    return combatStateOf(actor).maxHitpoints ?? actor.skills.hitpoints.level;
};

/** Whether the actor has all its hitpoints; no for an NPC whose full number was never recorded. */
export const isWhole = (actor: Actor): boolean =>
    (isPlayer(actor) || combatStateOf(actor).maxHitpoints !== null) && hitpointsOf(actor) >= maxHitpointsOf(actor);

/**
 * Sets the actor's hitpoints and, for a player, tells their client.
 */
export const setHitpoints = (actor: Actor, hitpoints: number): void => {
    actor.skills.setLevel(Skill.HITPOINTS, hitpoints);
    if (isPlayer(actor)) {
        actor.outgoingPackets.updateSkill(Skill.HITPOINTS, hitpoints, actor.skills.hitpoints.exp);
    }
};
