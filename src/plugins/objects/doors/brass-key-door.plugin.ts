import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { onDoorAxis, walkThroughDoor } from './walk-through-door';

/**
 * The hut west of the Barbarian Village's road to Edgeville, over the hill giants of its dungeon: locked, but for the brass key
 * (Lost City 377, edgeville_dungeon.rs2).
 */
const DOOR = 'rs:object/1804';
/** `inactivepoordoor`, as OSRS records it (cap3213 t3437, there 1539). */
const DOOR_LEAF = 1532;
const BRASS_KEY = 'rs:brass_key';
/** The key turning. */
const UNLOCK = 'rs:sound/locked';

const locked = ({ player }: ObjectInteractionAction): void => {
    player.sendMessage('The door is locked.');
};

const unlock: itemOnObjectActionHandler = async ({ player, object, item }) => {
    if (item.itemId !== gameId(BRASS_KEY)) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    player.sendMessage('You unlock the door.');
    player.playSound(UNLOCK);
    const entering = onDoorAxis(player, object);
    await player.delayManager.applyDelay(1);
    await walkThroughDoor(player, object, DOOR_LEAF, entering);
};

export default {
    pluginId: 'rs:brass_key_door',
    hooks: [
        { type: 'object_interaction', objectIds: DOOR, options: 'open', walkTo: true, handler: locked },
        { type: 'item_on_object', objectIds: [DOOR], walkTo: true, handler: unlock },
    ],
};
