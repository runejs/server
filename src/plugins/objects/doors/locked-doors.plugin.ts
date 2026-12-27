import type { ObjectRef } from '@engine/action/hook/hook-refs';
import type { ObjectInteractionActionHook, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { isAcrossEdge, passThroughDoor } from './pass-through';

/**
 * Doors and gates that do not open for just anyone, with the game's lines (2004scape's `locked_doors`,
 * `locked_gates`, `quest_grail` and `quest_arthur` scripts). A quest that lets its player through one pins a hook
 * to the door's tile (`at`) and calls `passThroughDoor`.
 */

// Merlin's workshop in Camelot, which opens in the Holy Grail
const MERLINS_WORKSHOP_DOOR = 'rs:object/24';
const LOCKED_DOORS = ['rs:object/1591'];
// The cells of Port Sarim's jail, and the one in Falador's
const LOCKED_CELLS = ['rs:object/9563'];
const LOCKED_GATES = ['rs:object/1589', 'rs:object/1590'];
// Keep Le Faye's front door, both leaves
const KEEP_LE_FAYE_DOOR = ['rs:object/71', 'rs:object/72'];

/**
 * 2004scape's p_delay(n) holds the player n + 1 ticks: the door's script waits p_delay(1) between its lines, the
 * gate's p_delay(2).
 */
const LOCKED_DOOR_PAUSE_TICKS = 2;
const LOCKED_GATE_PAUSE_TICKS = 3;

const merlinsWorkshop: objectInteractionActionHandler = ({ player }) => player.sendMessage("The door won't open.");

const lockedDoor: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You try to open the door...');
    await player.delayManager.applyDelay(LOCKED_DOOR_PAUSE_TICKS);
    player.sendMessage("The door is locked tight, I can't open it.");
};

/** The line and its sound in one tick, three times of three at Port Sarim's (OSRS, capture 323, ticks 4203, 4897 and 4900). */
const lockedCell: objectInteractionActionHandler = ({ player }) => {
    player.sendMessage('The door is securely locked.');
    player.playSound('rs:sound/locked');
};

const lockedGate: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You try to open the gate...');
    await player.delayManager.applyDelay(LOCKED_GATE_PAUSE_TICKS);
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

/**
 * @param scriptArriveDelay Whether the object's script waits the arrive delay itself, as 2004scape's locked doors
 * and gates do (p_arrivedelay).
 */
const hook = (objectIds: ObjectRef[], handler: objectInteractionActionHandler, scriptArriveDelay = false): ObjectInteractionActionHook => ({
    type: 'object_interaction',
    objectIds,
    options: 'open',
    walkTo: true,
    scriptArriveDelay,
    handler,
});

export default {
    pluginId: 'rs:locked_doors',
    hooks: [
        { type: 'object_interaction', objectIds: LOCKED_CELLS, options: 'open', walkTo: true, handler: lockedCell },
        hook([MERLINS_WORKSHOP_DOOR], merlinsWorkshop),
        hook(LOCKED_DOORS, lockedDoor, true),
        hook(LOCKED_GATES, lockedGate, true),
        hook(KEEP_LE_FAYE_DOOR, keepLeFayeDoor),
    ],
};
