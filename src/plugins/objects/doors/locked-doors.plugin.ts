import type { ObjectInteractionActionHook, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { isAcrossEdge, passThroughDoor } from './pass-through';

/**
 * Doors and gates that do not open for just anyone, with the game's lines (2004scape's `locked_doors`,
 * `locked_gates`, `quest_grail` and `quest_arthur` scripts). A quest that lets its player through one pins a hook
 * to the door's tile (`at`) and calls `passThroughDoor`.
 */

// Merlin's workshop in Camelot, which opens in the Holy Grail
const MERLINS_WORKSHOP_DOOR = 24;
const LOCKED_DOORS = [1591];
const LOCKED_GATES = [1589, 1590];
// Keep Le Faye's front door, both leaves
const KEEP_LE_FAYE_DOOR = [71, 72];

const merlinsWorkshop: objectInteractionActionHandler = ({ player }) => player.sendMessage("The door won't open.");

const lockedDoor: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You try to open the door...');
    await player.delayManager.applyDelay(1);
    player.sendMessage("The door is locked tight, I can't open it.");
};

const lockedGate: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You try to open the gate...');
    await player.delayManager.applyDelay(2);
    player.sendMessage("The gate is locked securely, it won't open!");
};

/**
 * Keep Le Faye's door keeps people out, but anyone inside can let themselves out. The door stands on the outer tile
 * and closes its east edge, so the keep is across the edge.
 */
const keepLeFayeDoor: objectInteractionActionHandler = async ({ player, object, position }) => {
    if (!isAcrossEdge(object, position, player)) {
        await dialogue([player], [text => 'The door is securely locked. You will have to find another way in.']);
        return;
    }
    passThroughDoor(player, object, position);
};

const hook = (objectIds: number[], handler: objectInteractionActionHandler): ObjectInteractionActionHook => ({
    type: 'object_interaction',
    objectIds,
    options: 'open',
    walkTo: true,
    handler,
});

export default {
    pluginId: 'rs:locked_doors',
    hooks: [
        hook([MERLINS_WORKSHOP_DOOR], merlinsWorkshop),
        hook(LOCKED_DOORS, lockedDoor),
        hook(LOCKED_GATES, lockedGate),
        hook(KEEP_LE_FAYE_DOOR, keepLeFayeDoor),
    ],
};
