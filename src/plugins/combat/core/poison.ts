import type { ItemDetails } from '@engine/config/item-config';
import { random } from '@engine/util/rng';
import type { Actor } from '@engine/world/actor/actor';
import { isPlayer } from '@engine/world/actor/util';
import { logger } from '@runejs/common';
import { combatStateOf, isDying } from './combat-state';
import { isOutOfReach } from './departure';
import { land } from './hits';

/**
 * Ticks between poison hits: eighteen seconds, as the game's poison timer runs.
 */
export const POISON_INTERVAL_TICKS = 30;

/**
 * Poison is a severity that falls by one each hit and deals a fifth of itself, rounded up: a severity of
 * fifteen hits 3, 3, 3, 3, 3, 2, 2, ... until it runs out. A severity below zero is immunity counting back up,
 * which is what an antipoison leaves behind.
 */
export const poisonDamage = (severity: number): number => Math.floor((severity + 4) / 5);

export const poisonOf = (actor: Actor): number => combatStateOf(actor).poison;

export const isPoisoned = (actor: Actor): boolean => poisonOf(actor) > 0;

const running = new WeakSet<Actor>();

/**
 * The poison timer: every thirty ticks a hit for a fifth of the severity and the severity falls by one; below
 * zero, immunity wears off a step at a time instead. It stops at nothing left, and dying ends it.
 */
const run = async (actor: Actor): Promise<void> => {
    if (running.has(actor)) {
        return;
    }
    running.add(actor);
    try {
        const state = combatStateOf(actor);
        while (state.poison !== 0) {
            try {
                await actor.tickQueue.requestTicks({ ticks: POISON_INTERVAL_TICKS });
                // It waits for a player who is teleporting
                while (isOutOfReach(actor)) {
                    await actor.tickQueue.requestTicks({ ticks: 1 });
                }
            } catch {
                return;
            }
            if (state.poison < 0) {
                state.poison += 1;
                continue;
            }
            if (isDying(actor)) {
                state.poison = 0;
                break;
            }
            const damage = poisonDamage(state.poison);
            state.poison -= 1;
            await land(actor, { source: null, damage, kind: 'poison', delay: 0 });
        }
    } catch (error) {
        logger.error('Error running poison', error);
    } finally {
        running.delete(actor);
        save(actor);
    }
};

/**
 * A player's poison outlives a logout, as the game's does.
 */
const save = (actor: Actor): void => {
    if (isPlayer(actor)) {
        actor.savedMetadata.poison = combatStateOf(actor).poison;
    }
};

/**
 * Poisons the actor at the severity, or worsens a poison already on them; an immune actor is left alone.
 * The player is told the first time.
 */
export const poison = (actor: Actor, severity: number): void => {
    const state = combatStateOf(actor);
    if (severity <= 0 || state.poison < 0 || isDying(actor)) {
        return;
    }
    if (state.poison === 0 && isPlayer(actor)) {
        actor.sendMessage('You have been poisoned!');
    }
    state.poison = Math.max(state.poison, severity);
    save(actor);
    run(actor);
};

/**
 * Cures the poison, leaving immunity for the given number of timer runs when asked, as an antipoison does.
 */
export const curePoison = (actor: Actor, immunityRuns = 0): void => {
    const state = combatStateOf(actor);
    state.poison = -Math.max(0, immunityRuns);
    save(actor);
    if (state.poison !== 0) {
        run(actor);
    }
};

/**
 * Picks a saved poison back up when a player logs in.
 */
export const resumePoison = (actor: Actor): void => {
    if (!isPlayer(actor)) {
        return;
    }
    const saved = actor.savedMetadata.poison;
    if (typeof saved === 'number' && saved !== 0) {
        combatStateOf(actor).poison = saved;
        run(actor);
    }
};

/**
 * How often a venomous blow poisons: one blade in four, one arrow in eight, as the game rolls them; an arrow's
 * poison is also fourteen weaker.
 */
export const MELEE_POISON_CHANCE = 1 / 4;
export const RANGED_POISON_CHANCE = 1 / 8;
export const RANGED_POISON_PENALTY = 14;

/**
 * The poison severity a venomous item's blow carries this time, or undefined when it does not. An item's
 * config gives the poison as the damage of its first hit (4 for p, 5 for p+, 6 for p++); the severity is
 * five times that, so the first hit is that damage and the poison runs down from there.
 */
export const venomOf = (item: ItemDetails | null, chance: number, penalty = 0): number | undefined => {
    const damage = (item?.metadata?.poison as { damage?: number } | undefined)?.damage;
    if (typeof damage !== 'number' || damage <= 0 || random() >= chance) {
        return undefined;
    }
    const severity = damage * 5 - penalty;
    return severity > 0 ? severity : undefined;
};
