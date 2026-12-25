import type { Player } from '@engine/world/actor/player/player';
import { type Area, areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { freeTileIn } from '@plugins/combat/core/squares';

/** The TzHaar Fight Pit's grounds on the 435's map: the pit, the waiting room north of it, and the city, a hot vent door between each. */
export const PIT: Area = { x: 2375, y: 5129, w: 44, h: 39, level: 0 };
export const WAITING_ROOM: Area = { x: 2394, y: 5169, w: 11, h: 7, level: 0 };

export const DOOR_TO_PIT = 'rs:object/9368';
export const DOOR_TO_CITY = 'rs:object/9369';
export const ORB = 'rs:object/9391';

/** The tiles on both sides of the door between the waiting room and the pit. */
export const PIT_DOOR = { room: new Position(2399, 5169, 0), pit: new Position(2399, 5167, 0) };
/** And of the one between the city and the waiting room. */
export const CITY_DOOR = { city: new Position(2399, 5177, 0), room: new Position(2399, 5175, 0) };

export const inWaitingRoom = (player: Player): boolean => areaContains(WAITING_ROOM, player.position);
export const inPit = (player: Player): boolean => areaContains(PIT, player.position);

const BESIDE = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
];
const TRIES = 20;

/** Anywhere in the pit that one can walk away from: the rocks at its edge close off a tile or two. */
export const somewhereInPit = (player: Player): Position => {
    for (let i = 0; i < TRIES; i++) {
        const tile = freeTileIn(player, PIT);
        const walks = ([dx, dy]: number[]): boolean =>
            tile !== null && player.pathfinding.canMoveTo(tile, new Position(tile.x + dx, tile.y + dy, tile.level));
        if (tile && BESIDE.some(walks)) {
            return tile;
        }
    }
    return PIT_DOOR.pit.copy();
};

/** Anywhere in the waiting room, where one who falls in the pit comes to. */
export const somewhereInWaitingRoom = (player: Player): Position => freeTileIn(player, WAITING_ROOM) ?? PIT_DOOR.room.copy();
