import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { box } from '@plugins/skills/cooking/by-hand';
import { type Order, endOrder, minutesUp, orderOf, timeLine } from './orders';

export const BOX = 'rs:aluft_aloft_box';
/** How often an order's time is looked at: three seconds, of minutes. */
const LOOK_TICKS = 5;

export const isLate = ({ until }: Order & { until: number }): boolean => Date.now() >= until;

/** Ends an order whose time is up, its boxes gone. */
export const dropLate = async (player: Player): Promise<void> => {
    endOrder(player, false);
    while (player.removeFirstItem(BOX) !== -1);
    await player.showWhenFree(
        () =>
            void box(
                player,
                `Your delivery is too late! Go back to Aluft jnr. to get another order. You discard your delivery box as you don't need it any more.`,
            ),
        { wait: 0 },
    );
};

/** Tells an order's time each whole minute, until it is delivered or too late; gone with the player, and begun again at their login. */
export const watchClock = async (player: Player): Promise<void> => {
    const order = orderOf(player);
    if (!order) {
        return;
    }
    let told = minutesUp(order.until);
    try {
        for (;;) {
            await player.tickQueue.requestTicks({ ticks: LOOK_TICKS, type: QueueType.SOFT });
            if (orderOf(player) !== order) {
                return;
            }
            const minutes = minutesUp(order.until);
            if (minutes <= 0) {
                await dropLate(player);
                return;
            }
            if (minutes < told) {
                told = minutes;
                player.sendMessage(timeLine(minutes));
            }
        }
    } catch {
        // They have left the world
    }
};
