import { gameId } from '@engine/config/item-keys';
import { random } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { takeItems } from '@plugins/travel/fare';

/**
 * "You will sometimes find you break nails, especially if you have a low Construction level. Nails made of stronger metals will break less frequently"
 * (Jagex's manual, article 2556, 1 November 2006). The best the player carries are used first (the OSRS wiki).
 *
 * UNVERIFIED (MF-113): how often: 2009scape's, one in this many and one more, whatever the level; it has no black nails, which are put between their
 * neighbours. Many builds on film of 2006-07 at known levels would settle it.
 */
const NAILS: [key: string, bendsOneIn: number][] = [
    ['rs:rune_nails', 21],
    ['rs:adamantite_nails', 16],
    ['rs:mithril_nails', 14],
    ['rs:black_nails', 12],
    ['rs:steel_nails', 11],
    ['rs:iron_nails', 8],
    ['rs:bronze_nails', 6],
];

export const nailsHeld = (player: Player): number => NAILS.reduce((sum, [key]) => sum + player.inventory.amount(gameId(key)), 0);

/** Takes one nail, the best there is: whether it went in, or bent; null when there is none. */
export const hammerNail = (player: Player): 'used' | 'bent' | null => {
    const nail = NAILS.find(([key]) => player.inventory.has(gameId(key)));
    if (!nail) {
        return null;
    }
    takeItems(player, gameId(nail[0]), 1);
    return random() * nail[1] < 1 ? 'bent' : 'used';
};
