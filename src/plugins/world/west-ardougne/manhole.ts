import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { type ManholeKind, uncover } from '@plugins/objects/manholes/manhole.plugin';

/** The manhole on West Ardougne's square: down it anybody goes, at any time, and up again by the pipe or the mud pile. */
export const MANHOLE: ManholeKind = {
    closed: 'rs:object/2543',
    open: 'rs:object/2544',
    cover: 'rs:object/2545',
    ticks: standsFor(500),
};
const MANHOLE_AT = new Position(2529, 3303, 0);
export const BY_THE_MANHOLE = new Position(2529, 3304, 0);
const BY_THE_PIPE = new Position(2514, 9739, 0);
const BEND_DOWN = 827;

export const climbsDownManhole: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You climb down through the manhole.');
    player.playAnimation(BEND_DOWN);
    await player.delayManager.applyDelay(1);
    player.teleport(BY_THE_PIPE.copy());
};

/** Its cover pushed off by one who comes up. */
export const opensManholeFromBelow = (player: Player): void => {
    const { object: shut, cacheOriginal } = activeWorld.findObjectAtLocation(player, 2543, MANHOLE_AT);
    if (shut && cacheOriginal) {
        void uncover(player.instance, shut, MANHOLE);
    }
};
