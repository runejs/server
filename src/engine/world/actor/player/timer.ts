import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';

/**
 * What a timer of a player's does when its time comes while a talk, a window, a teleport or their own death has them. The game has both kinds, so
 * every timer says which it is. Look it up in OSRS's recordings before choosing: Lost City 377's word for it (`timer`, `softtimer`) is not
 * always borne out by them.
 *
 * - `waits`: until nothing is open and nothing delays them. It is not made up for. The desert's heat: 132 beats, none behind a box. Poison:
 *   3,315, none behind anything, and 52 late for it.
 * - `goes on`: whatever has them, and shuts nothing. Behind boxes and windows prayer's drain took 1,103 points (571 of them up to revision
 *   230), special energy came 188 times, hitpoints 415, a skill drained or boosted moved 473 times; of 1,617 that had kept their time before,
 *   1,413 came on it (a wound or a potion between moves one too). Prayer fell 175 times in the middle of a teleport, and at 31 of 31 deaths.
 */
export type WhenTaken = 'waits' | 'goes on';

/** The wait of a player's timer. Rejects once they have left the world. */
export const timerTicks = async (player: Player, ticks: number, whenTaken: WhenTaken): Promise<void> => {
    if (whenTaken === 'goes on') {
        await player.tickQueue.requestTicks({ ticks, type: QueueType.BACKGROUND });
        return;
    }
    await player.tickQueue.requestTicks({ ticks });
    // The queue itself waits for a window, but not for a talk: a script that talks waits on it too
    while (player.interfaceState.widgetOpen('chatbox')) {
        await player.tickQueue.requestTicks({ ticks: 1 });
    }
};
