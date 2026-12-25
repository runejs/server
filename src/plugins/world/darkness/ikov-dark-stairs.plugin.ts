import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';
import { Position } from '@engine/world/position';
import { lightsOn } from '@plugins/items/light-sources';

/**
 * The dark stairs in the dungeon of the Temple of Ikov, down to the boots of lightness behind their web: with any light one stands in the
 * room, and without in a copy of it painted black, of which one dares a few tiles (Lost City 377's ikov_dungeon.rs2). No quest is asked.
 *
 * UNVERIFIED (CW-84): the tile one comes up on, 2009scape's: Lost City's is of the dungeon as it was before late 2004. A recording, or a
 * film before 2007, of the stairs climbed would settle it.
 */
const STAIRS_DOWN = 'rs:object/98';
const STAIRS_UP = 'rs:object/96';
const LIT_ROOM = new Position(2641, 9764, 0);
const DARK_ROOM = new Position(2641, 9741, 0);
const TOP = new Position(2649, 9804, 0);

const goDown: objectInteractionActionHandler = async ({ player }) => {
    if (lightsOn(player).some(({ brightness }) => brightness > 0)) {
        player.teleport(LIT_ROOM.copy());
        return;
    }
    player.teleport(DARK_ROOM.copy());
    await player.delayManager.applyDelay(1);
    await dialogue([player], [text => "It's a bit dark down here!\\nYou decide not to venture far."]);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:ikov_dark_stairs',
    hooks: [
        { type: 'object_interaction', objectIds: STAIRS_DOWN, options: 'climb-down', walkTo: true, handler: goDown },
        {
            type: 'object_interaction',
            objectIds: STAIRS_UP,
            options: 'climb-up',
            walkTo: true,
            handler: ({ player }) => player.teleport(TOP.copy()),
        },
    ],
};

export default plugin;
