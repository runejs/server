import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { animationIds } from '@engine/world/config/animation-ids';
import { objectIds } from '@engine/world/config/object-ids';

/**
 * The dungeon lies 6400 tiles north of the overworld in the map, as it does in the cache.
 */
const DUNGEON_OFFSET_Y = 6400;
/**
 * Climbing plays the animation for a tick, during which the player is delayed, before arriving at the other end.
 */
const CLIMB_TICKS = 1;

const climb = async ({ player }: ObjectInteractionAction, offsetY: number): Promise<void> => {
    const destination = player.position.clone();
    destination.y += offsetY;
    player.playAnimation(animationIds.climbLadder);
    await player.delayManager.applyDelay(CLIMB_TICKS);
    player.teleport(destination);
};

export const enterDungeon: objectInteractionActionHandler = details => climb(details, DUNGEON_OFFSET_Y);

export const exitDungeon: objectInteractionActionHandler = details => climb(details, -DUNGEON_OFFSET_Y);

export default {
    pluginId: 'rs:taverly_dungeon_ladder',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: objectIds.ladders.taverlyDungeonOverworld,
            options: ['climb-down'],
            walkTo: true,
            // 2004Scape's loc_1759 waits the arrive delay itself
            scriptArriveDelay: true,
            handler: enterDungeon,
        },
        {
            type: 'object_interaction',
            objectIds: objectIds.ladders.taverlyDungeonUnderground,
            options: ['climb-up'],
            walkTo: true,
            // 2004Scape's loc_1755 waits the arrive delay itself
            scriptArriveDelay: true,
            handler: exitDungeon,
        },
    ],
};
