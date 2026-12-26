import type { SavedItem } from '@engine/world/actor/player/saved-items';
import { readWorldFile, writeWorldFile } from '@plugins/world/world-file';
import { logger } from '@runejs/common';

/**
 * How a duel's stakes changed hands, from the moment it is decided until both players' saves say so.
 *
 * A stake lies in its owner's own save for as long as the duel lasts, so a crash in the middle of one gives each their own
 * back. The end moves the loser's stake to the winner, in two saves: a crash between them would leave the stake with both, or
 * with neither. So the outcome is written here first, in one step (a file put in the other's place). A save that still has
 * the stake of a duel written here is settled by it at the next login; once both saves are written the duel is taken out.
 */
export interface Settlement {
    winner: string;
    /** The loser's stake, which the winner has won, as a save holds items. */
    spoils: SavedItem[];
    /** The players whose save does not have the outcome yet. */
    unsaved: string[];
}

type Settlements = Record<string, Settlement>;

const FILE = 'duels.json';

const read = (): Settlements => readWorldFile<Settlements>(FILE, {});

/** Writes down who won a duel and what, before anything is moved. False when it could not be written. */
export const decide = (duel: string, settlement: Settlement): boolean => {
    try {
        writeWorldFile(FILE, { ...read(), [duel]: settlement });
        return true;
    } catch (error) {
        logger.error(`The outcome of duel ${duel} could not be written down.`);
        logger.error(error);
        return false;
    }
};

export const settlementOf = (duel: string): Settlement | undefined => read()[duel];

/** The player's save has the outcome; once everybody's has, the duel is forgotten. */
export const settledFor = (duel: string, username: string): void => {
    try {
        const { [duel]: settlement, ...others } = read();
        if (settlement) {
            const unsaved = settlement.unsaved.filter(name => name !== username);
            writeWorldFile(FILE, unsaved.length ? { ...others, [duel]: { ...settlement, unsaved } } : others);
        }
    } catch (error) {
        // Left written down it does no harm: only a save that still has the duel's number asks for it
        logger.error(`Duel ${duel} is settled for ${username}, and could not be struck out.`);
        logger.error(error);
    }
};
