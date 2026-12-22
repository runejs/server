import { objectNumber } from '@engine/action/hook/hook-refs';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Position } from '@engine/world/position';
import { type LeverPull, pullLever } from '@plugins/objects/levers/lever-teleport';
import { PULL } from '@plugins/objects/levers/wilderness-levers.plugin';

/**
 * The lever in the Lava Maze's dungeon and its partner in the King Black Dragon's lair (Lost City 377's
 * king_black_dragon.rs2), pulled as the Wilderness's levers are. "...And teleport into the Dragon's Lair." is read in videos
 * of March to October 2006.
 *
 * UNVERIFIED (NS-60): the line on the way out, Lost City's by the pattern of the way in. A 2005-07 video would settle it.
 */
const IN_LEVER = 'rs:object/1816';
const OUT_LEVER = 'rs:object/1817';

const INTO_LAIR: LeverPull = { ...PULL, destination: new Position(2271, 4680), arrival: "...And teleport into the Dragon's Lair." };
const OUT_OF_LAIR: LeverPull = { ...PULL, destination: new Position(3067, 10254), arrival: "...And teleport out of the Dragon's Lair." };

const pull: objectInteractionActionHandler = ({ player, object }) => {
    void pullLever(player, object, object.objectId === objectNumber(IN_LEVER) ? INTO_LAIR : OUT_OF_LAIR);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:kbd_lair_levers',
    hooks: [{ type: 'object_interaction', objectIds: [IN_LEVER, OUT_LEVER], options: 'pull', walkTo: true, handler: pull }],
};

export default plugin;
