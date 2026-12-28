import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import type { Scene } from '../scene';
import type { Lockstep } from '../time';

const AROUND = [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
] as const;

/**
 * Puts the scene's player, or another, on a tile the NPC could step to, wherever it has wandered, and keeps it from wandering on while
 * they talk. A tile picked without looking (the one south of it, say) may lie behind a wall or a table.
 */
export const standBeside = async (
    scene: Scene,
    time: Lockstep,
    npc: Npc,
    who: Player = scene.world.findPlayer(scene.username)!,
): Promise<void> => {
    npc.haltRandomMovement();
    npc.walkingQueue.clear();
    const { x, y, level } = npc.position;
    const open = AROUND.map(([dx, dy]) => new Position(x + dx, y + dy, level)).find(tile => npc.pathfinding.canMoveTo(npc.position, tile));
    if (!open) {
        throw new Error(`Nobody can stand beside ${npc.name} at ${x},${y},${level}`);
    }
    who.teleport(open);
    // The client is told of the tile, and of the region with it
    await time.advance(3);
};
