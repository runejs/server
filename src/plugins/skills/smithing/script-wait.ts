import type { Player } from '@engine/world/actor/player/player';
import { QueueType, turnClock } from '@engine/world/actor/tick-queue';

/**
 * A weak wait of `ticks` counted from the tick the script is played in. A link clicked on a screen (311's Smelt,
 * 312's Make, a number typed for Smelt X) is handled between ticks and played in the coming tick, whose turn the
 * queue has not yet counted, so it waits one turn more; a script started in a turn (a use on arrival) is counted from
 * that turn already. DelayManager.scriptDelay makes the same correction for `p_delay`; the queue makes it only for
 * requests during the turns (TickQueue.startTickForRequest), so the first wait of a batch started from a screen
 * needs it here.
 */
export const waitFromScript = (player: Player, ticks: number): Promise<void> =>
    player.tickQueue.requestTicks({ ticks: turnClock.inProgress ? ticks : ticks + 1, type: QueueType.WEAK });
