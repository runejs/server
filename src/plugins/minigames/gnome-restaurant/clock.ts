import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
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

/**
 * Tells an order's time each whole minute, until it is delivered or too late; gone with the player, and begun again at their login.
 * By the world's ticks, as a wait of the player's own would shut the conversation they are in.
 */
export const watchClock = async (player: Player): Promise<void> => {
    const order = orderOf(player);
    if (!order) {
        return;
    }
    let told = minutesUp(order.until);
    for (;;) {
        await activeWorld.ticks(LOOK_TICKS);
        // Not them either once they have logged in again: that player has a clock of their own
        if (activeWorld.playerList[player.worldIndex] !== player || orderOf(player) !== order) {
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
};
