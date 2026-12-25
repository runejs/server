import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { onDoorAxis, walkThroughDoor } from './walk-through-door';

/**
 * The door on Draynor Manor's top floor (Jagex's `whistledoor`), as 2004Scape's quest_grail.rs2 has it: not locked,
 * a door the player walks through (`~open_and_close_door`, entering when they stand on its axis).
 * For the Holy Grail, a player holding the napkin and fewer than two magic whistles finds two on the floor inside,
 * again each time through; the bank is not counted, as 2004Scape does not count it. 2004Scape asks for a members'
 * world as well, which this server always is.
 */
const WHISTLE_DOOR = 'rs:object/22';
/** The manor's own panelled door standing open, as its closet's; 2004Scape hangs a house's yellow one there. */
const DOOR_LEAF = 11445;

const WHISTLES_AT = new Position(3107, 3359, 2);
/** Half of 2004Scape's ^lootdrop_duration of 200 ticks. */
const WHISTLES_LAST_TICKS = 100;

const open: objectInteractionActionHandler = async ({ player, object }) => {
    const whistle = gameId('rs:magic_whistle');
    if (player.inventory.has(gameId('rs:holy_table_napkin')) && player.inventory.amount(whistle) < 2) {
        for (let i = 0; i < 2; i++) {
            player.instance.spawnWorldItem(whistle, WHISTLES_AT.copy(), { expires: WHISTLES_LAST_TICKS });
        }
    }
    await walkThroughDoor(player, object, DOOR_LEAF, onDoorAxis(player, object));
};

export default {
    pluginId: 'rs:whistle_door',
    hooks: [{ type: 'object_interaction', objectIds: WHISTLE_DOOR, options: 'open', walkTo: true, handler: open }],
};
