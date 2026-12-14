import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { dialogueAction } from '@engine/world/actor/player/dialogue-action';
import { Position } from '@engine/world/position';
import { logger } from '@runejs/common';

const planes = { min: 0, max: 3 };
const validate: (level: number) => boolean = level => {
    return planes.min <= level && level <= planes.max;
}; //TODO: prevent no-clipping.

/**
 * Climbing plays the animation for a tick, during which the player is delayed, before arriving at the other end.
 */
const CLIMB_TICKS = 1;

export const action: objectInteractionActionHandler = async details => {
    const { player, option } = details;

    const ladderObjectName = details.objectConfig.name || '';
    if (!ladderObjectName) {
        logger.warn(`Ladder object ${details.object.objectId} has no name.`);
    }

    if (option === 'climb') {
        dialogueAction(player)
            .then(async d =>
                d.options(`Climb up or down the ${ladderObjectName.toLowerCase()}?`, [
                    `Climb up the ${ladderObjectName.toLowerCase()}.`,
                    `Climb down the ${ladderObjectName.toLowerCase()}.`,
                ]),
            )
            .then(async d => {
                d.close();
                switch (d.action) {
                    case 1:
                    case 2:
                        // The climb starts the tick after the choice, once the dialogue has closed
                        await player.tickQueue.requestTicks({ ticks: 1 });
                        action({ ...details, option: `climb-${d.action === 1 ? 'up' : 'down'}` });
                        return;
                }
            });
        return;
    }
    const up = option === 'climb-up';
    const { position } = player;
    const newPosition = new Position(position.x, position.y, position.level);
    newPosition.level = position.level + (up ? 1 : -1);
    if (position.level === 0) {
        if (newPosition.level === 1 && position.y >= 6400) {
            newPosition.level = 0;
            newPosition.y -= 6414;
            newPosition.x++;
        } else if (newPosition.level === -1) {
            newPosition.level = 0;
            newPosition.y += 6414;
            newPosition.x--;
        }
    }
    if (!validate(newPosition.level)) return;
    if (!ladderObjectName.startsWith('Stair')) {
        player.playAnimation(up ? 828 : 827);
    }
    player.sendMessage(`You climb ${option.slice(6)} the ${ladderObjectName.toLowerCase()}.`);
    await player.delayManager.applyDelay(CLIMB_TICKS);
    player.teleport(newPosition);
};

/**
 * Ladders whose script waits the arrive delay before the climb, as 2004Scape's do for 1746 to 1748: a player who has
 * just walked up stands beside the ladder a tick before climbing. 12964 to 12966 came after 2004Scape's maps and
 * are taken to be the same ladders.
 */
const ARRIVE_DELAYED_IDS = [1746, 1747, 1748, 12964, 12965, 12966];

/**
 * Climbed the tick the player gets there: the Wizards' Tower ladders (2147, 2148) and the staircases this plugin
 * still takes straight up or down (1738 to 1740), none of which wait the arrive delay in 2004Scape's scripts.
 */
const UNDELAYED_IDS = [1738, 1739, 1740, 2147, 2148];

const hook = (objectIds: number[], arriveDelay: boolean) => ({
    type: 'object_interaction' as const,
    objectIds,
    options: ['climb', 'climb-up', 'climb-down'],
    walkTo: true,
    arriveDelay,
    handler: action,
});

export default {
    pluginId: 'rs:ladders',
    hooks: [hook(ARRIVE_DELAYED_IDS, true), hook(UNDELAYED_IDS, false)],
};
