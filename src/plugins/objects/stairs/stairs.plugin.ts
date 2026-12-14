import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { Position } from '@engine/world/position';
import { logger } from '@runejs/common';
import { STAIRCASES, STAIRCASE_IDS, type Staircase } from './staircases';

/**
 * The climb takes a tick, during which the player is delayed, as on a ladder.
 */
const CLIMB_TICKS = 1;

export const findStaircase = (id: number, at: Position): Staircase | undefined =>
    STAIRCASES.find(stairs => stairs.id === id && stairs.at[0] === at.x && stairs.at[1] === at.y && stairs.at[2] === at.level);

export const landingFor = (stairs: Staircase, from: Position): Position =>
    stairs.to
        ? new Position(stairs.to[0], stairs.to[1], stairs.to[2])
        : new Position(from.x + stairs.by!.dx, from.y + stairs.by!.dy, from.level + stairs.by!.dlevel);

export const action: objectInteractionActionHandler = async ({ player, object, objectConfig, position, option }) => {
    const stairs = findStaircase(object.objectId, position);
    if (!stairs) {
        logger.warn(`Staircase ${object.objectId} at ${position.x},${position.y},${position.level} has no landing.`);
        player.sendMessage('These stairs do not lead anywhere yet.');
        return;
    }

    const name = (objectConfig.name || 'staircase').toLowerCase();
    player.sendMessage(`You climb ${option === 'climb-down' ? 'down' : 'up'} the ${name}.`);
    await player.delayManager.applyDelay(CLIMB_TICKS);
    player.teleport(landingFor(stairs, player.position));
};

export default {
    pluginId: 'rs:staircases',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: STAIRCASE_IDS,
            options: ['climb-up', 'climb-down'],
            walkTo: true,
            handler: action,
        },
    ],
};
