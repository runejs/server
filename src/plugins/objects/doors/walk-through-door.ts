import type { CacheRef } from '@engine/config/cache-refs';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { turnClock } from '@engine/world/actor/tick-queue';
import { soundIds } from '@engine/world/config/sound-ids';
import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * A door the player walks through rather than opens for good, as 2004Scape's `~open_and_close_door` has it: the
 * guilds' doors. The door swings for {@link DOOR_SWING_TICKS}, an invisible wall standing in its place and the open
 * leaf on the tile it swings to, and the player goes through.
 */

/** 2004Scape's inviswall, which keeps the doorway shut while the door stands swung. */
export const INVISIBLE_WALL = 83;

/**
 * How long the door stands swung before it is shut again: two ticks for every kind of door recorded (OSRS, 1,300 openings: the
 * guilds', the quests', double doors, metal gates, Al Kharid's toll gate). The Phoenix Gang's weapon store has it on film too,
 * 1.2 seconds (iWb7Oj_H8bs, 19 November 2007, 2:46). Lost City's 3 counts the tick it opens in, and comes to the same.
 */
export const DOOR_SWING_TICKS = 2;

/**
 * A player who is not yet on the door's tile is put on it first and held there p_delay(1), two ticks, before going
 * through.
 */
const ONTO_DOOR_TICKS = 2;

/** The furthest a door's step takes a player: whoever stands further off is at the door no more. */
const DOOR_REACH = 2;

/**
 * The player's step through a door, on the tick it opens: a walk of one tile whatever their run setting, as all but a handful
 * of the 298 recorded are (OSRS). A script with no step left to take in this tick puts them there instead. One who has been
 * moved elsewhere while the door held them stays where they are.
 */
export const stepThrough = (player: Player, to: Position): void => {
    const { x, y, level } = player.position;
    if (level !== to.level || Math.max(Math.abs(x - to.x), Math.abs(y - to.y)) > DOOR_REACH) {
        return;
    }
    if (!player.position.equals(to) && !player.walkingQueue.stepOnto(to)) {
        player.jumpTo(to);
    }
};

/**
 * Waits for the player's turn in the tick coming, for a door asked for between two ticks (a box answered, a button clicked): the
 * game plays that click in the coming tick, and only in their turn can the player take the step.
 */
export const onTheirTurn = async (player: Player): Promise<void> => {
    if (!turnClock.inProgress) {
        await player.delayManager.applyDelay(1);
    }
};

/** Object types: a straight wall and a diagonal one. */
const WALL_DIAGONAL = 9;

/** Where the door swings to, by its orientation (west, north, east, south): 2004Scape's `~door_open`. */
const STRAIGHT_OPEN_OFFSETS: [number, number][] = [
    [-1, 0],
    [0, 1],
    [1, 0],
    [0, -1],
];
const DIAGONAL_OPEN_OFFSETS: [number, number][] = [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
];

export const doorOpenOffset = (door: LandscapeObject): [number, number] =>
    (door.type === WALL_DIAGONAL ? DIAGONAL_OPEN_OFFSETS : STRAIGHT_OPEN_OFFSETS)[door.orientation & 3];

/**
 * 2004Scape's `~check_axis`: whether the player stands in line with the door across the edge it closes, on the
 * door's own row for a door facing north or south and its column for one facing west or east. Each guild's script
 * says which side that is.
 */
export const onDoorAxis = (player: Player, door: LandscapeObject): boolean =>
    (door.orientation & 1) === 1 ? player.position.y === door.y : player.position.x === door.x;

/** Where the other leaf of a double door stands, by the left leaf's orientation: 2004Scape's `~door_close`. */
const STRAIGHT_CLOSE_OFFSETS: [number, number][] = [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
];

export const doorCloseOffset = (door: LandscapeObject): [number, number] => STRAIGHT_CLOSE_OFFSETS[door.orientation & 3];

/**
 * Swings the door for {@link DOOR_SWING_TICKS}: an invisible wall in its
 * place, and `leafId` swung onto the next tile, turned a quarter (or as `leafOrientation` says, for a double door's
 * leaves, which turn opposite ways).
 */
export const swingDoor = async (
    instance: WorldInstance,
    door: LandscapeObject,
    leafId: number,
    leafOrientation = (door.orientation + 1) & 3,
    ticks = DOOR_SWING_TICKS,
): Promise<void> => {
    const [dx, dy] = doorOpenOffset(door);
    const wall = { ...door, objectId: INVISIBLE_WALL };
    const leaf = { ...door, objectId: leafId, x: door.x + dx, y: door.y + dy, orientation: leafOrientation };
    instance.hideGameObject(door);
    instance.spawnGameObject(wall);
    instance.spawnGameObject(leaf);
    await schedule(ticks);
    instance.despawnGameObject(leaf);
    // The wall first: on the door's tile and slot, removing it after would remove the door too
    instance.despawnGameObject(wall);
    instance.showGameObject(door);
};

/**
 * How a door swings beyond the usual: a metal gate's leaf turns back a quarter when `mirrored`, as 2004Scape's
 * `~open_and_close_metal_gate2` turns it, and plays its own `sound` (a sound id or key).
 */
export interface WalkThroughOptions {
    mirrored?: boolean;
    sound?: CacheRef;
    /** Open from the click on, for a tick longer, where the player has the door's own tile to step onto first. */
    opensAtOnce?: boolean;
}

/**
 * Takes the player through the door. `entering` is the guild script's own say, from {@link onDoorAxis}: a player
 * entering is put on the door's tile (and held there) and goes through to the tile it swings to; one leaving steps
 * onto the door's tile. The door is heard as they are put on its tile, two ticks before it opens for them (OSRS, 27 recorded:
 * cap465 t7184, cap3219 t1384, cap1698 t3953).
 */
export const walkThroughDoor = async (
    player: Player,
    door: LandscapeObject,
    leafId: number,
    entering: boolean,
    { mirrored = false, sound = soundIds.openDoor, opensAtOnce = false }: WalkThroughOptions = {},
): Promise<void> => {
    const doorTile = new Position(door.x, door.y, door.level);
    const leafOrientation = (door.orientation + (mirrored ? 3 : 1)) & 3;
    let destination = doorTile;
    let open = false;
    await onTheirTurn(player);
    player.playSound(sound);
    if (entering) {
        if (!player.position.equals(doorTile)) {
            if (opensAtOnce) {
                open = true;
                void swingDoor(player.instance, door, leafId, leafOrientation, DOOR_SWING_TICKS + 1);
            }
            stepThrough(player, doorTile);
            await player.delayManager.applyDelay(ONTO_DOOR_TICKS);
        }
        const [dx, dy] = doorOpenOffset(door);
        destination = new Position(door.x + dx, door.y + dy, door.level);
    }
    stepThrough(player, destination);
    if (!open) {
        void swingDoor(player.instance, door, leafId, leafOrientation);
    }
};

/** A double door's two leaves: the closed left and right doors' object numbers, and the open leaf each swings to. */
export interface DoubleDoorLeaves {
    left: number;
    right: number;
    leftOpen: number;
    rightOpen: number;
}

/**
 * Takes the player through a double door as 2004Scape's `~open_and_close_double_door2` does: one entering is put on
 * the clicked leaf's tile (held there unless already in the doorway) and goes through to the tile it swings to; one
 * leaving steps onto the leaf's tile. Both leaves swing open for {@link DOOR_SWING_TICKS}, turning opposite ways.
 */
export const walkThroughDoubleDoor = async (
    player: Player,
    door: LandscapeObject,
    leaves: DoubleDoorLeaves,
    entering: boolean,
    sound: CacheRef = soundIds.openDoor,
): Promise<void> => {
    const { otherAt } = otherLeafOf(player, door, leaves);
    const doorway = new Position(door.x, door.y, door.level);

    await onTheirTurn(player);
    player.playSound(sound);
    let destination = doorway;
    if (entering) {
        if (!player.position.equals(doorway) && !player.position.equals(otherAt)) {
            stepThrough(player, doorway);
            await player.delayManager.applyDelay(ONTO_DOOR_TICKS);
        }
        const [dx, dy] = doorOpenOffset(door);
        destination = new Position(door.x + dx, door.y + dy, door.level);
    }
    stepThrough(player, destination);
    swingDoubleDoor(player, door, leaves);
};

/** Which of the two a leaf is, and where the other stands. */
const otherLeafOf = (player: Player, door: LandscapeObject, leaves: DoubleDoorLeaves): { isLeft: boolean; otherAt: Position } => {
    const [cx, cy] = doorCloseOffset(door);
    // Where both are the same object the left one is the one with the other beside it
    const isLeft =
        leaves.left === leaves.right
            ? !!activeWorld.findObjectAtLocation(player, leaves.right, new Position(door.x + cx, door.y + cy, door.level)).object
            : door.objectId === leaves.left;
    return { isLeft, otherAt: new Position(door.x + (isLeft ? cx : -cx), door.y + (isLeft ? cy : -cy), door.level) };
};

/** Both leaves swing open and shut again, whoever goes through: the left leaf turns back a quarter and the right on a quarter. */
export const swingDoubleDoor = (player: Player, door: LandscapeObject, leaves: DoubleDoorLeaves): void => {
    const { isLeft, otherAt } = otherLeafOf(player, door, leaves);
    const { object: other } = activeWorld.findObjectAtLocation(player, isLeft ? leaves.right : leaves.left, otherAt);
    const turn = (quarters: number) => (door.orientation + quarters) & 3;
    void swingDoor(player.instance, door, isLeft ? leaves.leftOpen : leaves.rightOpen, turn(isLeft ? 3 : 1));
    if (other) {
        void swingDoor(player.instance, other, isLeft ? leaves.rightOpen : leaves.leftOpen, turn(isLeft ? 1 : 3));
    }
};
