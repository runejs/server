import type { CacheRef } from '@engine/config/cache-refs';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { doorOpenOffset, onDoorAxis, onTheirTurn, stepThrough } from '@plugins/objects/doors/walk-through-door';
import type { LandscapeObject } from '@runejs/filestore';

/** None of the doors under the desert is seen to swing: a sound, and one is a tile through (OSRS 1788, t5058, t5278 and t5434). */
export const passes = async (player: Player, door: LandscapeObject, sound: CacheRef = 'rs:sound/door_open'): Promise<void> => {
    const at = new Position(door.x, door.y, door.level);
    const [dx, dy] = doorOpenOffset(door);
    await onTheirTurn(player);
    player.playSound(sound);
    stepThrough(player, onDoorAxis(player, door) ? new Position(door.x + dx, door.y + dy, door.level) : at);
};

/** Whether they stand on the door's own tile, or on the far side of it. */
export const isOnItsTile = (player: Player, door: LandscapeObject): boolean => player.position.x === door.x && player.position.y === door.y;
