import { streamOf } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { depart } from '@plugins/combat/core/departure';
import { landByTeleport } from '@plugins/items/teleports/crossing';
import * as data from '../../../../data/config/random-events.json';
import { isFree, mayBeVisited } from './events';
import { SMOKE_SOUND, puffOfSmoke } from './smoke';

/**
 * The far place an ignored visitor throws a player to: one of 23, each as likely, with nothing said and nothing taken.
 *
 * UNVERIFIED (MR-42): the places. They are Lost City 377's for members' worlds; three of them are on film (the Wizards' Tower by
 * Mizgog, Lumbridge Castle's cellar, Varrock's eastern bank). Films of others landing would settle the rest.
 *
 * UNVERIFIED (MR-28): that he leaves the pack alone. Four guides of 2006 have the genie scatter it, or throw the player; Jagex's
 * article has only the throw, and so has the one film of it. A film of a scattered pack would settle it.
 */
export const LANDINGS = data.landings.map(({ at: [x, y, level], place }) => ({ at: new Position(x, y, level), place }));

const roll = streamOf('random-events:landings');

/** One of them. */
export const farPlace = (): Position => LANDINGS[Math.floor(roll() * LANDINGS.length)].at.copy();

/** How a player is sent there: how it looks, how many ticks it takes, and what they are told as they land. */
export interface Throw {
    begins?: (player: Player) => void;
    ticks: number;
    /** They go in a puff of smoke. */
    smoke: boolean;
    lands?: (player: Player) => void;
}

const BY_MAGIC: Throw = { ticks: 1, smoke: true };

/**
 * Throws the player away. It waits until they are free, as Lost City's queue does: a trade, a bank or a conversation is let finish
 * first, and nothing is thrown away with it. One who dies, leaves, or goes where no event comes in the meantime is let be.
 */
export const throwFar = async (player: Player, { begins, ticks, smoke, lands }: Throw = BY_MAGIC): Promise<void> => {
    while (mayBeVisited(player) && !isFree(player)) {
        await activeWorld.ticks(1);
    }
    if (!mayBeVisited(player)) {
        return;
    }
    const arrived = depart(player);
    try {
        begins?.(player);
        await player.delayManager.scriptDelay(ticks);
        if (mayBeVisited(player)) {
            if (smoke) {
                puffOfSmoke(player.instance, player.position);
                player.playSound(SMOKE_SOUND.goes);
            }
            landByTeleport(player, farPlace());
            lands?.(player);
        }
    } catch {
        // They left the world while it was cast
    } finally {
        arrived();
    }
};
