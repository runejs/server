import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { turnClock } from '@engine/world/actor/tick-queue';
import { combatStateOf } from './combat-state';

/**
 * A player on their way out by a teleport, as 4,285 recorded ones have it. No blow lands from the cast until the tick after
 * they arrive, and one in the air is lost: of 56 shots due in that time, 51 were followed by no hit within ten ticks, where
 * 92% of others land when due. Damage no one dealt is only put off: poison never shows during the cast, and does the tick
 * after the arrival (25 times).
 *
 * A ladder, stairs or a cave's way out is no teleport: a blow due as its target leaves by one lands on them (eight of ten
 * recorded; blow-after-a-climb.scene.test.ts).
 */
export interface Departure {
    away: boolean;
    // How many teleports the player has made: a blow sent before the last of them ended is lost
    made: number;
    arrivedAt: number;
}

const watchers = new WeakMap<Player, () => void>();

/** Has `run` called if the player starts a teleport; what it returns stops that. */
export const onDeparture = (player: Player, run: () => void): (() => void) => {
    watchers.set(player, run);
    return () => {
        watchers.delete(player);
    };
};

const departureOf = (actor: Actor): Departure =>
    (combatStateOf(actor).departure ??= { away: false, made: 0, arrivedAt: Number.NEGATIVE_INFINITY });

/**
 * Loses every blow on its way to the actor: a monster made anew on the spot, as a rock crab that lies down again (Lost City 377
 * clears its queue, Npc.resetEntity).
 */
export const loseBlowsOnTheWay = (actor: Actor): void => {
    departureOf(actor).made++;
};

/**
 * Starts a teleport. What it returns is called as the player arrives, or if they never leave after all.
 */
export const depart = (player: Player): (() => void) => {
    const departure = departureOf(player);
    departure.away = true;
    watchers.get(player)?.();
    return () => {
        departure.away = false;
        departure.made++;
        // Between ticks (jewellery, tablets, the ring of life) they arrive in the coming one, which their queue has not counted yet
        departure.arrivedAt = player.tickQueue.currentTick + (turnClock.inProgress ? 0 : 1);
    };
};

export const departuresOf = (actor: Actor): number => combatStateOf(actor).departure?.made ?? 0;

/** Whether they are in the middle of a teleport. */
export const isTeleporting = (actor: Actor): boolean => combatStateOf(actor).departure?.away === true;

/** Whether nothing can land on them yet: they are teleporting, or arrived this very tick. */
export const isOutOfReach = (actor: Actor): boolean => {
    const departure = combatStateOf(actor).departure;
    return departure !== undefined && (departure.away || departure.arrivedAt === actor.tickQueue.currentTick);
};
