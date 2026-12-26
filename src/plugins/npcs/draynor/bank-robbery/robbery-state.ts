import type { Player } from '@engine/world/actor/player/player';

const KEY = 'bankRobbery';

/** What a player knows of the bank robbery: that there was one, later what its recording shows, and then the robber's own word for it. */
type Known = 'told' | 'watched' | 'confessed';

const known = (player: Player): Known | undefined => player.savedMetadata[KEY] as Known | undefined;

/** Whether the bank guard has told the player that the bank was robbed. */
export const knowsOfRobbery = (player: Player): boolean => known(player) !== undefined;

export const hasWatchedTape = (player: Player): boolean => known(player) === 'watched' || hasConfession(player);

export const hearOfRobbery = (player: Player): void => {
    player.savedMetadata[KEY] ??= 'told' satisfies Known;
};

export const watchedTape = (player: Player): void => {
    if (!hasConfession(player)) {
        player.savedMetadata[KEY] = 'watched' satisfies Known;
    }
};

/** The Wise Old Man has owned up to them. */
export const hasConfession = (player: Player): boolean => known(player) === 'confessed';

export const heardConfession = (player: Player): void => {
    player.savedMetadata[KEY] = 'confessed' satisfies Known;
};
