import type { Player } from '@engine/world/actor/player/player';
import { stillInTheFight } from '@plugins/combat/core/combat-state';

/** Whether they may not go now, having been told why. */
const refused = (player: Player): boolean => {
    const held = player.lock.logoutRefusal();
    if (held) {
        player.sendMessage(held);
        return true;
    }
    if (stillInTheFight(player)) {
        // On film, "logout" as one word: video 3icqmjL5Nm8, 16 July 2006, at 1:34 (Lost City 377 and OSRS have two)
        player.sendMessage("You can't logout until 10 seconds after the end of combat.");
        return true;
    }
    return false;
};

/** Logs the player out, or tells them why not yet: what the button does, and what content does for one who asked it before. */
export const tryLogout = async (player: Player): Promise<void> => {
    if (refused(player)) {
        return;
    }
    await player.comesToAnEnd();
    // What came to its end may have brought a fight
    if (!refused(player)) {
        player.logout();
    }
};

/**
 * Content's say when a player clicks Logout: true when it takes the request upon itself, to let them go in its own time (the TzHaar
 * Fight Cave, at the end of a wave). Asked before the fight they are in keeps them.
 */
export type LogoutAsked = (player: Player) => boolean;

const listeners = new Map<string, LogoutAsked>();

/** Sets the listener kept under this name, replacing any earlier one of that name (a plugin loaded again). */
export const onLogoutAsked = (name: string, listener: LogoutAsked): void => {
    listeners.set(name, listener);
};

export const contentTakesLogout = (player: Player): boolean => [...listeners.values()].some(listener => listener(player));
