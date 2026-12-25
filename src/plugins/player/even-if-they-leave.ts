import type { Player } from '@engine/world/actor/player/player';

/**
 * For what is taken from a player at once and answered some boxes or ticks later: `gives` is done when the function this returns is
 * called, or as they leave the world if that is sooner, before they are saved. Once, whichever it is.
 */
export const evenIfTheyLeave = (player: Player, gives: () => void): (() => void) => {
    let given = false;
    const give = (): void => {
        if (given) {
            return;
        }
        given = true;
        stopListening();
        gives();
    };
    const stopListening = player.onLogout(give);
    return give;
};
