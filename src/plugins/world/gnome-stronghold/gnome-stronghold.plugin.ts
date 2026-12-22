import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { soundIds } from '@engine/world/config/sound-ids';
import { Position } from '@engine/world/position';
import { onObstacle, tick, walkOver } from '@plugins/skills/agility/obstacles';

/**
 * The Tree Gnome Stronghold's ways: the Grand Tree's two doors, and Brimstail's cave in the west. Its staircases are with the
 * others (staircases.ts).
 */

/** Each door's open one, and the column it is walked through on (Lost City 377, gnome_gate.rs2). */
const TREE_DOORS = new Map([
    [1967, { open: 1969, x: 2465 }],
    [1968, { open: 1970, x: 2466 }],
]);
/** OSRS recordings (cap1149 t8174 among them) have it shut again five ticks after it opens. */
const OPEN_TICKS = 5;

/** It opens where it is, and the player walks the two tiles through it from the next tick, whatever pace they came at. */
const throughTreeDoor = ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const { open, x } = TREE_DOORS.get(object.objectId)!;
    return onObstacle(player, async () => {
        void player.instance.replaceGameObject(open, object, OPEN_TICKS);
        player.playSound(soundIds.openDoor);
        if (player.position.x !== x) {
            player.teleport(new Position(x, player.position.y, player.position.level));
        }
        await tick();
        await walkOver(player, 0, player.position.y < object.y ? 2 : -2);
    });
};

// UNVERIFIED (CW-47): both landings are OSRS's (Shortest Path), but not how long a player waits at the mouth: that is Lost City's
// for a cave of the same kind (death_hermitcave_entrance). A recording of a player going in would settle it.
const CAVE = { mouth: 17209, tunnels: [17222, 17223], inside: new Position(2409, 9812, 0), outside: new Position(2402, 3419, 0) };

const hook = (ids: number[], options: string, handler: (action: ObjectInteractionAction) => unknown, more = {}) => ({
    type: 'object_interaction',
    objectIds: ids.map(id => `rs:object/${id}`),
    options,
    walkTo: true,
    handler,
    ...more,
});

export default {
    pluginId: 'rs:gnome_stronghold',
    hooks: [
        hook([...TREE_DOORS.keys()], 'open', throughTreeDoor),
        hook([CAVE.mouth], 'enter', ({ player }) => player.teleport(CAVE.inside), { scriptArriveDelay: true }),
        hook(CAVE.tunnels, 'exit', ({ player }) => player.teleport(CAVE.outside), { scriptArriveDelay: true }),
    ],
};
