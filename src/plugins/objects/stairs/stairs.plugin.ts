import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { Position } from '@engine/world/position';
import { logger } from '@runejs/common';
import { STAIRCASES, STAIRCASE_IDS, type Staircase } from './staircases';

/**
 * Staircases whose script waits the arrive delay before the climb, as 2004Scape's do for 1722 and 1723: a player
 * who has just walked up stands at the foot for a tick. The others (1725 and 1726, Camelot's among them) are
 * climbed the tick the player gets there.
 */
const ARRIVE_DELAYED_IDS = [1722, 1723];

export const findStaircase = (id: number, at: Position): Staircase | undefined =>
    STAIRCASES.find(stairs => stairs.id === id && stairs.at[0] === at.x && stairs.at[1] === at.y && stairs.at[2] === at.level);

export const landingFor = (stairs: Staircase, from: Position): Position =>
    stairs.to
        ? new Position(stairs.to[0], stairs.to[1], stairs.to[2])
        : new Position(from.x + stairs.by!.dx, from.y + stairs.by!.dy, from.level + stairs.by!.dlevel);

export const action: objectInteractionActionHandler = ({ player, object, objectConfig, position, option }) => {
    const stairs = findStaircase(object.objectId, position);
    if (!stairs) {
        logger.warn(`Staircase ${object.objectId} at ${position.x},${position.y},${position.level} has no landing.`);
        player.sendMessage('These stairs do not lead anywhere yet.');
        return;
    }

    const name = (objectConfig.name || 'staircase').toLowerCase();
    player.sendMessage(`You climb ${option === 'climb-down' ? 'down' : 'up'} the ${name}.`);
    // The climb is a jump to the far end, at once, as 2004Scape's p_telejump
    player.teleport(landingFor(stairs, player.position));
};

export default {
    pluginId: 'rs:staircases',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: ARRIVE_DELAYED_IDS,
            options: ['climb-up', 'climb-down'],
            walkTo: true,
            handler: action,
        },
        {
            type: 'object_interaction',
            objectIds: STAIRCASE_IDS.filter(id => !ARRIVE_DELAYED_IDS.includes(id)),
            options: ['climb-up', 'climb-down'],
            walkTo: true,
            arriveDelay: false,
            handler: action,
        },
    ],
};
