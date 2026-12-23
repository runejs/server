import type { Player } from '@engine/world/actor/player/player';

/** Whether Saniboch has been paid for the next way in, which the save keeps until the player goes in. */
const PAID = 'brimhavenDungeonPaid';

export const hasPaid = (player: Player): boolean => player.savedMetadata[PAID] === true;

export const setPaid = (player: Player, paid: boolean): void => {
    player.savedMetadata[PAID] = paid;
};
