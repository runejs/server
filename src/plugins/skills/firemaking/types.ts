import type { ItemDetails } from '@engine/config/item-config';

/**
 * The definition for a burnable log.
 */
export type Burnable = {
    /**
     * The item details for the log.
     */
    logItem: ItemDetails;

    /**
     * The firemaking level required to light the log.
     */
    requiredLevel: number;

    /**
     * The experience gained for lighting the log.
     */
    experienceGained: number;

    /**
     * The fire it burns as, when not the ordinary one: coloured logs, which always catch at the first roll.
     */
    colouredFire?: number;
};
