import type { Player } from '@engine/world/actor/player/player';
import { WNES } from '@engine/world/direction';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';

// The door opening, as the standard doors play it
const DOOR_OPEN_SOUND = 62;

/**
 * The tile on the far side of a wall door's edge. A wall door stands on one tile and closes the edge its
 * orientation names (west, north, east or south). Which side is "inside" depends on the building: Keep Le Faye's
 * front door stands on the outer tile and closes its east edge.
 */
export const acrossEdgeOf = (door: LandscapeObject, at: Position): Position => at.step(1, WNES[door.orientation]);

/**
 * Whether the player stands across the edge a wall door closes, rather than on the door's own side.
 */
export const isAcrossEdge = (door: LandscapeObject, at: Position, player: Player): boolean => {
    const direction = WNES[door.orientation];
    const { x, y } = player.position;
    switch (direction) {
        case 'WEST':
            return x < at.x;
        case 'EAST':
            return x > at.x;
        case 'NORTH':
            return y > at.y;
        default:
            return y < at.y;
    }
};

/**
 * Lets one player through a door that stays shut for everyone else, the way the game lets a quest's player through
 * a locked door: the door is heard opening and the player is on the other side, the door's own tile or the one
 * across its edge.
 */
export const passThroughDoor = (player: Player, door: LandscapeObject, at: Position): void => {
    const destination = isAcrossEdge(door, at, player) ? new Position(at.x, at.y, at.level) : acrossEdgeOf(door, at);
    player.playSound(DOOR_OPEN_SOUND, 7);
    player.teleport(destination);
};
