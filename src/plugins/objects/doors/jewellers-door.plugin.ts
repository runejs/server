import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { onDoorAxis, walkThroughDoor } from './walk-through-door';

/**
 * The door of Grum's jewellery shop in Port Sarim (Lost City 377's jewellersdoor, quest_arthur.rs2): a door walked through
 * rather than opened for good. The beggar who waits by it is Merlin's Crystal's.
 */
const DOOR = 'rs:object/59';
/** `inactiveposhdoor`, as OSRS records it (cap465 t9419, there 1542). */
const DOOR_LEAF = 1535;

const throughDoor = ({ player, object }: ObjectInteractionAction): Promise<void> =>
    walkThroughDoor(player, object, DOOR_LEAF, onDoorAxis(player, object));

export default {
    pluginId: 'rs:jewellers_door',
    hooks: [{ type: 'object_interaction', objectIds: DOOR, options: 'open', walkTo: true, handler: throughDoor }],
};
