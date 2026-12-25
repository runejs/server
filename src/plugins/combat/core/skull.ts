import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';

/**
 * The skull: the mark of a player who attacked another unprovoked in the Wilderness. It hangs over their head
 * for twenty minutes and, should they die while wearing it, they keep nothing. Time logged out does not count.
 */
export const SKULL_TICKS = 2000;

/**
 * The client's skull icons (sprites headicons_pk): the white one, and the red one of the TzHaar Fight Pit's champion; -1 is none.
 */
const SKULL_ICON = 0;
const RED_SKULL_ICON = 1;
const NO_ICON = -1;

export const isSkulled = (player: Player): boolean => (player.savedMetadata.skullTicks ?? 0) > 0;

const showSkull = (player: Player, icon: number): void => {
    if (player.skullIcon !== icon) {
        player.skullIcon = icon;
        player.updateFlags.appearanceUpdateRequired = true;
    }
};

const counting = new WeakSet<Player>();

/**
 * Counts the skull down a tick at a time, saving what is left so it carries over a logout, and takes the icon
 * off when it runs out. A fresh skull on a skulled player restarts the twenty minutes through the saved count.
 *
 * By the world's clock, not the player's own queue: a soft task there closes whatever window they have open, each tick.
 */
const countDown = async (player: Player): Promise<void> => {
    if (counting.has(player)) {
        return;
    }
    counting.add(player);
    try {
        while (isSkulled(player)) {
            await activeWorld.ticks(1);
            if (player.hasLeft) {
                return;
            }
            player.savedMetadata.skullTicks = (player.savedMetadata.skullTicks ?? 1) - 1;
        }
        if (player.skullIcon === SKULL_ICON) {
            showSkull(player, NO_ICON);
        }
    } finally {
        counting.delete(player);
    }
};

export const skull = (player: Player, ticks = SKULL_TICKS): void => {
    player.savedMetadata.skullTicks = ticks;
    showSkull(player, SKULL_ICON);
    countDown(player).catch(() => undefined);
};

export const clearSkull = (player: Player): void => {
    player.savedMetadata.skullTicks = 0;
    showSkull(player, NO_ICON);
};

/** Puts the champion's red skull over a player's head, or takes it off: a white one they have under it shows again. It costs nothing. */
export const showRedSkull = (player: Player, worn: boolean): void => {
    if (worn) {
        showSkull(player, RED_SKULL_ICON);
    } else if (player.skullIcon === RED_SKULL_ICON) {
        showSkull(player, isSkulled(player) ? SKULL_ICON : NO_ICON);
    }
};

/**
 * At login: a skull that had time left when the player logged out goes back on for that time.
 */
export const restoreSkull = (player: Player): void => {
    if (isSkulled(player)) {
        skull(player, player.savedMetadata.skullTicks);
    }
};
