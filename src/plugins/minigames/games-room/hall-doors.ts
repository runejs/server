import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { soundIds } from '@engine/world/config/sound-ids';
import type { WorldInstance } from '@engine/world/instances';
import { schedule } from '@engine/world/task';
import { DOOR_RESET_TICKS } from '@plugins/objects/doors/door.plugin';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * The large double doors between the hall and the tables. They open inwards: each leaf turns on its own tile, where other doors swing out onto the next
 * (posh_doubledoor_reverse_l and _r; Lost City 377, doubledoors.rs2, open_reverse_double_doors_left).
 */
const LEFT = { closed: 4629, open: 4630, turn: 3 };
const RIGHT = { closed: 4633, open: 4634, turn: 1 };
const WALL = 0;
const leaf = (kind: typeof LEFT, x: number, y: number, orientation: number) => ({ ...kind, x, y, orientation });
type Leaf = ReturnType<typeof leaf>;
const DOORWAYS: Leaf[][] = [
    [leaf(LEFT, 2207, 4943, 1), leaf(RIGHT, 2208, 4943, 1)],
    [leaf(LEFT, 2208, 4946, 3), leaf(RIGHT, 2207, 4946, 3)],
];

export const HALL_DOOR_IDS = [LEFT, RIGHT].flatMap(({ closed, open }) => [closed, open]);

const shut = ({ closed, x, y, orientation }: Leaf): LandscapeObject => ({ objectId: closed, x, y, level: 0, type: WALL, orientation });
const opened = ({ open, turn, x, y, orientation }: Leaf): LandscapeObject => ({
    objectId: open,
    x,
    y,
    level: 0,
    type: WALL,
    orientation: (orientation + turn) & 3,
});

/** Which doorways stand open in which world, by the opening it was: a later one is not shut by an earlier one's end. */
const standsOpen = new WeakMap<WorldInstance, Map<Leaf[], object>>();

const swing = (instance: WorldInstance, doorway: Leaf[], opens: boolean): void => {
    const open = standsOpen.get(instance) ?? new Map<Leaf[], object>();
    standsOpen.set(instance, open);
    if (open.has(doorway) === opens) {
        return;
    }
    for (const each of doorway) {
        if (opens) {
            instance.toggleGameObjects(opened(each), shut(each), false);
        } else {
            instance.toggleGameObjects(shut(each), opened(each), true);
        }
    }
    if (!opens) {
        open.delete(doorway);
        return;
    }
    const opening = {};
    open.set(doorway, opening);
    void schedule(DOOR_RESET_TICKS).then(() => {
        if (open.get(doorway) === opening) {
            swing(instance, doorway, false);
        }
    });
};

export const swingHallDoors: objectInteractionActionHandler = ({ player, object, option }) => {
    const doorway = DOORWAYS.find(leaves => leaves.some(({ x, y }) => x === object.x && y === object.y));
    if (doorway) {
        const opens = option === 'open';
        player.playSound(opens ? soundIds.openDoor : soundIds.closeDoor);
        swing(player.instance, doorway, opens);
    }
};
