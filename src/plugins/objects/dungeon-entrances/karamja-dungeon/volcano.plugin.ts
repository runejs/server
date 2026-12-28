import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Position } from '@engine/world/position';

/**
 * Karamja's volcano: the rocks on its top lead down into Karamja Dungeon, and the rope there leads up again (Lost City
 * 377's area_karamja/misc_locs.rs2, tiles and timing). The line on the way down is on film: video 9DLcJVpaIfg, 18 July 2006,
 * at 0:07, and fG8B8GqTud8, 1 October 2006, at 0:12.
 */
const ROCKS = 'rs:object/492';
const ROPE = 'rs:object/1764';
/** The dungeon lies this far north of the ground above it: the rocks lead straight down from where the player stands. */
const DUNGEON_OFFSET_Y = 6400;
const RIM = new Position(2856, 3166, 0);

const climbDown: objectInteractionActionHandler = ({ player }) => {
    const { x, y } = player.position;
    player.sendMessage('You climb down through the pot hole.');
    player.teleport(new Position(x, y + DUNGEON_OFFSET_Y, 0));
};

/**
 * The rope's two lines are on a film of 28 March 2007 (_iEEaAGVbjM, 0:00).
 *
 * UNVERIFIED (MT-35): its three ticks, and that nothing is seen or heard of either climb, are Lost City 377's. A film with the climb in the
 * picture, or a recording, would settle them.
 */
const climbUp: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You climb up the hanging rope...');
    try {
        await player.delayManager.scriptDelay(2);
    } catch {
        return;
    }
    player.teleport(RIM.clone());
    player.sendMessage('You appear on the volcano rim.');
};

export default {
    pluginId: 'rs:karamja_volcano',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: ROCKS,
            options: 'climb-down',
            walkTo: true,
            scriptArriveDelay: true,
            handler: climbDown,
        },
        { type: 'object_interaction', objectIds: ROPE, options: 'climb', walkTo: true, scriptArriveDelay: true, handler: climbUp },
    ],
} as ContentPlugin;
