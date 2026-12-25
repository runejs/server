import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { doorOpenOffset, stepThrough, swingDoor } from '@plugins/objects/doors/walk-through-door';
import type { LandscapeObject } from '@runejs/filestore';
import { LADY_KELI, Stage, nearestNpc, stageOf } from './stages';

/**
 * The prison door of Prince Ali's cell (2881), 2004scape's `alidoor`: it closes its tile's north edge, the cell to the
 * south. Anyone inside walks out; from outside it is locked, and the key opens it once the door guard is drunk and Lady
 * Keli is out of the way. The door swings for two ticks as 2004scape's `~open_and_close_metal_gate2` swings it.
 */

/** 2004scape's poshdooropen, the door swung open. */
const OPEN_DOOR = 1541;
/** iron_door_open, in and out: UHv5WzFKTsg (16 March 2013) 11:26.1 and 11:55.0; Lost City 377 has grate_open. */
const GATE_SOUND = 'rs:sound/iron_door_open';
const LOCKED_SOUND = 'rs:sound/locked';
/** How near Keli may be for the door to be unlocked under her nose (2004scape's npc_find distance). */
const KELI_WATCHES = 10;

/** 2004scape compares the rows alone: north of the door is outside. */
const outside = (player: Player, door: LandscapeObject): boolean => player.position.y > door.y;

/**
 * `~open_and_close_metal_gate2`: a player leaving the cell is put on the door's tile first, held there, and then
 * outside; one let in from outside is put on the door's tile, which is in the cell.
 */
const walkThrough = async (player: Player, door: LandscapeObject, leaving: boolean): Promise<void> => {
    const doorTile = new Position(door.x, door.y, door.level);
    player.playSound(GATE_SOUND);
    let destination = doorTile;
    if (leaving) {
        if (!player.position.equals(doorTile)) {
            stepThrough(player, doorTile);
            await player.delayManager.scriptDelay(1);
        }
        const [dx, dy] = doorOpenOffset(door);
        destination = new Position(door.x + dx, door.y + dy, door.level);
    }
    stepThrough(player, destination);
    void swingDoor(player.instance, door, OPEN_DOOR);
};

export const openPrisonDoor: objectInteractionActionHandler = async ({ player, object }) => {
    if (outside(player, object)) {
        // Lost City 377's. OSRS recording 3202, t5866, has "The gate is locked.", where the object is a "Prison Gate": it is
        // still the "Prison Door" in our cache and on film (AYgahiNzRkw, 18 February 2007, 3:41)
        player.sendMessage('The door is locked.');
        player.playSound(LOCKED_SOUND);
        return;
    }
    await walkThrough(player, object, true);
};

export const keyOnPrisonDoor: itemOnObjectActionHandler = async ({ player, object }) => {
    if (!outside(player, object)) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    const stage = stageOf(player);
    const keli = nearestNpc(player, activeWorld.findNpcsByKey(LADY_KELI, player.instance.instanceId), KELI_WATCHES);
    if ((stage !== 'complete' && stage <= Stage.guardDrunk) || keli) {
        player.sendMessage("You'd better get rid of Lady Keli before trying to go through there.");
        return;
    }
    player.sendMessage('You unlock the door.');
    await walkThrough(player, object, false);
};
