import type { Player } from '@engine/world/actor/player/player';
import type { World } from '@engine/world/world';
import { isPraying } from '../prayer/prayers';

/**
 * Tele Block, which came in March 2005 and so is not in 2004scape: as OSRS has it (its wiki's Tele Block page, before
 * its later changes), a landed cast keeps the target from teleporting for five minutes, half that when they had Protect
 * from Magic up as it landed. A player already blocked takes no new block until theirs wears off; dying ends it.
 *
 * Until 2018 a logout did not end it either, so the ticks left are kept in the save. They count down only while the
 * player is logged in: whether the old game's ran on while they were away is not known.
 *
 * UNVERIFIED (CB-12): that the block stands still while the player is logged out is ours. A 2005-07 page or video
 * would settle it.
 */
export const TELEBLOCK_TICKS = 500;

const SAVED = 'teleblock';

/** The ticks left on the player's Tele Block, none when they have none. */
export const teleblockTicksLeft = (player: Player): number => {
    const left = player.savedMetadata[SAVED];
    return typeof left === 'number' && left > 0 ? left : 0;
};

export const isTeleblocked = (player: Player): boolean => teleblockTicksLeft(player) > 0;

/**
 * Blocks the target's teleports as a landed cast does, telling them so; false when they are already blocked. The line is
 * the RuneScape wiki's: OSRS's naming the caster and the time left is from 2015-2017 (plans/server/review/combat-hits.md
 * TB-6; the exact 2006 wording is still a needs-source row).
 *
 * UNVERIFIED (CB-12): the line is a later wiki page's. A 2005-07 video would settle it.
 */
export const teleblock = (target: Player, caster: Player): boolean => {
    if (isTeleblocked(target)) {
        return false;
    }
    const halved = isPraying(target, 'protect_from_magic');
    target.savedMetadata[SAVED] = halved ? TELEBLOCK_TICKS / 2 : TELEBLOCK_TICKS;
    target.sendMessage('A teleport block has been cast on you!');
    return true;
};

export const endTeleblock = (player: Player): void => {
    delete player.savedMetadata[SAVED];
};

/**
 * Whether a teleport the player tries is stopped, telling them so as the game did.
 *
 * UNVERIFIED (CB-12): the line is close to 2009scape's ("A magical force has stopped you from teleporting.") and
 * matches no source. A 2005-07 video would settle it.
 */
export const teleportBlocked = (player: Player): boolean => {
    if (!isTeleblocked(player)) {
        return false;
    }
    player.sendMessage('A magical force stops you from teleporting.');
    return true;
};

/**
 * Counts one tick off a blocked player's Tele Block, ending it when none are left.
 */
export const countDownTeleblock = (player: Player): void => {
    const left = teleblockTicksLeft(player);
    if (left > 1) {
        player.savedMetadata[SAVED] = left - 1;
    } else {
        endTeleblock(player);
    }
};

const followed = new WeakSet<World>();

/**
 * Counts down every logged-in player's Tele Block at the end of each tick of the world. It runs beside the players,
 * not in their tick queues, where a task would hold up the dialogues and cutscenes that wait for the queue to empty.
 */
export const followTeleblocks = (world: World): void => {
    if (followed.has(world)) {
        return;
    }
    followed.add(world);
    world.tickComplete.subscribe(() => {
        for (const player of world.playerList) {
            if (player && SAVED in player.savedMetadata) {
                countDownTeleblock(player);
            }
        }
    });
};
