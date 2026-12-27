import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';

/** What is kept of a player's trips: that they have been out with Murphy, and the share of the last catch that still hangs in the net by the pier. */
interface LogBook {
    sailed?: boolean;
    catch?: number;
    /** What has been drawn of it, and lies before the player: kept for one who is gone from the world in front of it. */
    drawn?: Item[];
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

export const drawnFor = (player: Player): Item[] => logBookOf(player).drawn ?? [];
export const setDrawn = (player: Player, items: Item[]): void => {
    if (items.length > 0) {
        logBookOf(player).drawn = items;
    } else {
        delete logBookOf(player).drawn;
    }
};
