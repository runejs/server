import type { ItemDetails } from '@engine/config/item-config';
import { random } from '@engine/util/rng';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { timerTicks } from '@engine/world/actor/player/timer';
import { QueueType } from '@engine/world/actor/tick-queue';
import { isPlayer } from '@engine/world/actor/util';
import { logger } from '@runejs/common';
import { combatStateOf, isDying } from './combat-state';
import { isOutOfReach, isTeleporting } from './departure';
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
 * Waits for a player's next beat. It is a timer of the game's, which waits for whoever talks, has a window open, teleports or is held by a
 * script: of the 3,315 beats recorded in OSRS none strikes while a box or a window goes on standing, and 52 that fell due behind one came the
 * tick after it was shut, or in the first gap between two.
 */
const playersBeat = async (player: Player, ticks: number): Promise<void> => {
    await timerTicks(player, ticks, 'waits');
    while (isTeleporting(player) || player.lock.has('cutscene')) {
        await timerTicks(player, 1, 'waits');
    }
};

/**
 * A beat shows the tick after it (Lost City 377's `queue(poison_damage, 0, ..)`; so the first is 31 ticks after "You have been poisoned!",
 * as 52 times in OSRS, where others now come at once), and shuts whatever has been opened by then, all 16 times that something had.
 */
const showsNextTick = async (player: Player): Promise<void> => {
    await player.tickQueue.requestTicks({ ticks: 1, type: QueueType.SOFT });
    while (isOutOfReach(player)) {
        await player.tickQueue.requestTicks({ ticks: 1 });
    }
};

/**
 * The poison timer: every thirty ticks a hit for a fifth of the severity and the severity falls by one; below
 * zero, immunity wears off a step at a time instead. It stops at nothing left, and dying ends it. A beat that came late is not made up for:
 * the next is thirty ticks after it (19 of 20 recorded).
 */
const run = async (actor: Actor): Promise<void> => {
    if (running.has(actor)) {
        return;
    }
    running.add(actor);
    try {
        const state = combatStateOf(actor);
        let due = POISON_INTERVAL_TICKS;
        while (state.poison !== 0) {
            try {
                await (isPlayer(actor) ? playersBeat(actor, due) : actor.tickQueue.requestTicks({ ticks: due }));
            } catch {
                return;
            }
            // Cured while the beat was on its way: none comes any more, not even one of nothing
            if (state.poison === 0) {
                break;
            }
            const beat = actor.tickQueue.currentTick;
            due = POISON_INTERVAL_TICKS;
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
            if (isPlayer(actor)) {
                try {
                    await showsNextTick(actor);
                } catch {
                    return;
                }
                due = Math.max(1, beat + POISON_INTERVAL_TICKS - actor.tickQueue.currentTick);
            }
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
    state.poison = immunityRuns > 0 ? -immunityRuns : 0;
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
 * five times that, so the first hit is that damage and the poison runs down from there. Karambwan paste lies between
 * p and p+ and has its severity written out: of the four kinds "the damage that these cause increases as you go down through
 * the list", p, kp, p+, p++ (Jagex's manual, articles 1946 and 2195, 2 November 2006).
 *
 * UNVERIFIED (CB-89): the paste's 22, which is ours; Jagex's order leaves 21 to 24, which all begin with a 5 and soon come down to
 * p's 4. Lost City 289 has 30, as much as p++, against that order. A film or a recording of somebody poisoned with it would settle it.
 */
export const venomOf = (item: ItemDetails | null, chance: number, penalty = 0): number | undefined => {
    const venom = item?.metadata?.poison as { damage?: number; severity?: number } | undefined;
    const full = venom?.severity ?? (venom?.damage ?? 0) * 5;
    if (full <= 0 || random() >= chance) {
        return undefined;
    }
    const severity = full - penalty;
    return severity > 0 ? severity : undefined;
};
