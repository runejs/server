import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { onDoorAxis, walkThroughDoor } from './walk-through-door';

/**
 * The door of the shed in Lumbridge's swamp, walked through rather than opened for good (Lost City 377's zanarisdoor,
 * quest_zanaris.rs2). The way from it to Zanaris, with a dramen staff in hand, is Lost City's (the quest).
 */
const DOOR = 'rs:object/2406';
const DOOR_LEAF = 1532;

const throughDoor = ({ player, object }: ObjectInteractionAction): Promise<void> =>
    walkThroughDoor(player, object, DOOR_LEAF, onDoorAxis(player, object));

export default {
    pluginId: 'rs:zanaris_shed_door',
    hooks: [{ type: 'object_interaction', objectIds: DOOR, options: 'open', walkTo: true, handler: throughDoor }],
};
