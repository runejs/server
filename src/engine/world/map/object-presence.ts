import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * Whether a map object the player has been acting on is still there for them: a felled tree or a mined-out
 * rock is hidden in the player's instance and its replacement shown in its place.
 */
export const objectStillThere = (player: Player, object: LandscapeObject): boolean => {
    const { mods } = player.instance.getTileModifications(new Position(object.x, object.y, object.level));
    return !mods.hiddenObjects.some(hidden => hidden.objectId === object.objectId);
};
