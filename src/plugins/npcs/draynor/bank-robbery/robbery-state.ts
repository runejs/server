import type { Player } from '@engine/world/actor/player/player';

const KEY = 'bankRobbery';

/** What a player knows of the bank robbery: that there was one, and later what its recording shows. */
type Known = 'told' | 'watched';

const known = (player: Player): Known | undefined => player.savedMetadata[KEY] as Known | undefined;

/** Whether the bank guard has told the player that the bank was robbed. */
export const knowsOfRobbery = (player: Player): boolean => known(player) !== undefined;

export const hasWatchedTape = (player: Player): boolean => known(player) === 'watched';

export const hearOfRobbery = (player: Player): void => {
    player.savedMetadata[KEY] ??= 'told' satisfies Known;
};

export const watchedTape = (player: Player): void => {
    player.savedMetadata[KEY] = 'watched' satisfies Known;
};
