import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { soundIds } from '@engine/world/config/sound-ids';
import type { WorldInstance } from '@engine/world/instances';
import { schedule } from '@engine/world/task';
import { DOOR_RESET_TICKS } from '@plugins/objects/doors/door.plugin';
import type { LandscapeObject } from '@runejs/filestore';
import { filestore } from '@server/game/game-server';
import { GAMES_ROOM } from './games';

/**
 * The Games Room's doors that open inwards: the large ones between the hall and the tables, and the single ones into the rooms round about. Each leaf turns on
 * its own tile, where other doors swing out onto the next (elfdoor_reverse, posh_doubledoor_reverse_l and _r; Lost City 377, doors.rs2, open_door_reversed, and
 * doubledoors.rs2, open_reverse_double_doors_left).
 */
interface Kind {
    closed: number;
    open: number;
    turn: number;
}
const SINGLE: Kind = { closed: 4638, open: 4639, turn: 3 };
const LEFT: Kind = { closed: 4629, open: 4630, turn: 3 };
const RIGHT: Kind = { closed: 4633, open: 4634, turn: 1 };
const KINDS = [SINGLE, LEFT, RIGHT];
export const INWARD_DOOR_IDS = KINDS.flatMap(({ closed, open }) => [closed, open]);

/** A way through, by its one leaf or its two, as the map has them shut. */
type Doorway = LandscapeObject[];
let doorways: Doorway[] | undefined;
const allDoorways = (): Doorway[] => {
    if (!doorways) {
        const { landscapeObjects } = filestore.regionStore.getLandscapeFile(GAMES_ROOM.x >> 6, GAMES_ROOM.y >> 6)!;
        const leaves = (kind: Kind): LandscapeObject[] => landscapeObjects.filter(({ objectId }) => objectId === kind.closed);
        const isBeside = (one: LandscapeObject, other: LandscapeObject): boolean =>
            one.level === other.level && Math.abs(one.x - other.x) + Math.abs(one.y - other.y) === 1;
        const pairs = leaves(LEFT).map(left => [left, ...leaves(RIGHT).filter(right => isBeside(left, right))]);
        doorways = [...pairs, ...leaves(SINGLE).map(door => [door])];
    }
    return doorways;
};

const opened = (shut: LandscapeObject): LandscapeObject => {
    const { open, turn } = KINDS.find(({ closed }) => closed === shut.objectId)!;
    return { ...shut, objectId: open, orientation: (shut.orientation + turn) & 3 };
};

/** Which doorways stand open in which world, by the opening it was: a later one is not shut by an earlier one's end. */
const standsOpen = new WeakMap<WorldInstance, Map<Doorway, object>>();

const swing = (instance: WorldInstance, doorway: Doorway, opens: boolean): void => {
    const open = standsOpen.get(instance) ?? new Map<Doorway, object>();
    standsOpen.set(instance, open);
    if (open.has(doorway) === opens) {
        return;
    }
    for (const shut of doorway) {
        if (opens) {
            instance.toggleGameObjects(opened(shut), shut, false);
        } else {
            instance.toggleGameObjects(shut, opened(shut), true);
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

export const swingInwards: objectInteractionActionHandler = ({ player, object: { x, y, level }, option }) => {
    const doorway = allDoorways().find(leaves => leaves.some(leaf => leaf.x === x && leaf.y === y && leaf.level === level));
    if (doorway) {
        const opens = option === 'open';
        player.playSound(opens ? soundIds.openDoor : soundIds.closeDoor);
        swing(player.instance, doorway, opens);
    }
};
