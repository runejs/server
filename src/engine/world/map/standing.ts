import { activeWorld } from '@engine/world';
import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';

/** Collision map flags no one stands on: a solid loc (a tree, a rock, a table) and a floor that is not walked on. */
const SOLID_OCCUPANT = 0x100;
const BLOCKED_FLOOR = 0x200000;

/**
 * The collision flags of a tile as an instance has them: its own where it has changed the tile, the world map's
 * elsewhere.
 */
export const tileFlagsIn = (instance: WorldInstance, x: number, y: number, level: number): number => {
    const chunk = activeWorld.chunkManager.getChunkForWorldPosition(new Position(x, y, level));
    const localX = x - chunk.collisionMap.insetX;
    const localY = y - chunk.collisionMap.insetY;
    const instanced = instance.getInstancedChunk(chunk.position.x, chunk.position.y, chunk.position.level).collisionMap.adjacency[localX][
        localY
    ];
    return instanced ?? chunk.collisionMap.adjacency[localX][localY] ?? 0;
};

/**
 * Whether an actor `size` tiles across could stand with its south-west corner on `at` in the instance: no solid loc
 * and no blocked floor under any tile of it. Other actors are not counted; they move.
 */
export const canStandAt = (instance: WorldInstance, at: Position, size: number = 1): boolean => {
    for (let dx = 0; dx < size; dx++) {
        for (let dy = 0; dy < size; dy++) {
            const tile = new Position(at.x + dx, at.y + dy, at.level);
            if (activeWorld.chunkManager.getTile(tile)?.blocked) {
                return false;
            }
            if ((tileFlagsIn(instance, tile.x, tile.y, tile.level) & (SOLID_OCCUPANT | BLOCKED_FLOOR)) !== 0) {
                return false;
            }
        }
    }
    return true;
};
