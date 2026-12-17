import type { Player } from '@engine/world/actor/player/player';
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

/** How long the door stands swung before it is shut again (2004Scape's 3). */
export const DOOR_SWING_TICKS = 3;

/**
 * A player who is not yet on the door's tile is put on it first and held there p_delay(1), two ticks, before going
 * through.
 */
const ONTO_DOOR_TICKS = 2;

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
 * Swings the door for {@link DOOR_SWING_TICKS}: an invisible wall in its place, and `leafId` swung onto the next
 * tile, turned a quarter (or as `leafOrientation` says, for a double door's leaves, which turn opposite ways).
 */
export const swingDoor = async (
    instance: WorldInstance,
    door: LandscapeObject,
    leafId: number,
    leafOrientation = (door.orientation + 1) & 3,
): Promise<void> => {
    const [dx, dy] = doorOpenOffset(door);
    const wall = { ...door, objectId: INVISIBLE_WALL };
    const leaf = { ...door, objectId: leafId, x: door.x + dx, y: door.y + dy, orientation: leafOrientation };
    instance.hideGameObject(door);
    instance.spawnGameObject(wall);
    instance.spawnGameObject(leaf);
    await schedule(DOOR_SWING_TICKS);
    instance.despawnGameObject(leaf);
    // The wall first: on the door's tile and slot, removing it after would remove the door too
    instance.despawnGameObject(wall);
    instance.showGameObject(door);
};

/**
 * Takes the player through the door. `entering` is the guild script's own say, from {@link onDoorAxis}: a player
 * entering is put on the door's tile (and held there) and goes through to the tile it swings to; one leaving steps
 * onto the door's tile.
 */
export const walkThroughDoor = async (player: Player, door: LandscapeObject, leafId: number, entering: boolean): Promise<void> => {
    const doorTile = new Position(door.x, door.y, door.level);
    let destination = doorTile;
    if (entering) {
        if (!player.position.equals(doorTile)) {
            player.teleport(doorTile);
            await player.delayManager.applyDelay(ONTO_DOOR_TICKS);
        }
        const [dx, dy] = doorOpenOffset(door);
        destination = new Position(door.x + dx, door.y + dy, door.level);
    }
    player.teleport(destination);
    void swingDoor(player.instance, door, leafId);
    player.playSound(soundIds.openDoor, 7);
};
