import type { PlayerChannel } from '../player';

/** Every place for a side tab in the client, the empty one too. */
const PLACES = 14;

/**
 * The side tabs that have something in them, by their numbers in `tabIndex` and by the client itself, which will not open one that is shut.
 * Whichever stood open, another does after it.
 */
export const tabsOpen = async (player: PlayerChannel): Promise<number[]> => {
    const open: number[] = [];
    for (let tab = 0; tab < PLACES; tab++) {
        await player.openTab(tab).then(
            () => open.push(tab),
            (error: Error) => {
                if (!error.message.includes('has no interface to show')) {
                    throw error;
                }
            },
        );
    }
    return open;
};
