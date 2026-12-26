import type { Player } from '@engine/world/actor/player/player';

/** What is kept of a player's trips: that they have been out with Murphy, and the share of the last catch that still hangs in the net by the pier. */
interface LogBook {
    sailed?: boolean;
    catch?: number;
}
const KEY = 'fishingTrawler';
const logBookOf = (player: Player): LogBook => (player.savedMetadata[KEY] ??= {} satisfies LogBook);

export const hasSailed = (player: Player): boolean => logBookOf(player).sailed === true;
export const setSailed = (player: Player): void => {
    logBookOf(player).sailed = true;
};

export const catchOf = (player: Player): number => logBookOf(player).catch ?? 0;
export const setCatch = (player: Player, share: number): void => {
    if (share > 0) {
        logBookOf(player).catch = share;
    } else {
        delete logBookOf(player).catch;
    }
};
