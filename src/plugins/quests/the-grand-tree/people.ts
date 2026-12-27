import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { Direction } from '@engine/world/direction';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { isDying } from '@plugins/combat/core/combat-state';
import { tick } from '@plugins/skills/agility/obstacles';

/** Whoever of this name is nearest to a tile, within so many tiles of it on its floor. */
export const nearestTo = (tile: Position, { instance }: Player, key: string, within: number): Npc | undefined => {
    const away = ({ position }: Npc): number => Math.max(Math.abs(position.x - tile.x), Math.abs(position.y - tile.y));
    return activeWorld
        .findNearbyNpcs(tile, within * 2 + 1, instance.instanceId)
        .filter(npc => npc.key === key && npc.exists && !isDying(npc))
        .sort((one, other) => away(one) - away(other))[0];
};

/** Lost City's npc_add: somebody there for so many ticks. */
export const comesFor = async ({ instance }: Player, key: string, at: Position, face: Direction, ticks: number): Promise<Npc> => {
    const npc = await activeWorld.spawnNpc(key, at.copy(), face, 0, instance, { respawn: false });
    void schedule(ticks).then(() => {
        if (npc.exists) {
            npc.despawn();
        }
    });
    return npc;
};

/** No longer than its way is, and this much more for whoever is held up on it. */
const HELD_UP_AT_MOST = 3;
/** Off to a tile, for nobody and nothing else, until they stand there or have been held up for too long. Whoever is stopped sets off again. */
export const goesTo = async (npc: Npc, to: Position, heldUpAtMost = HELD_UP_AT_MOST): Promise<void> => {
    npc.haltRandomMovement();
    npc.face(null);
    npc.pathfinding.walkTo(to, {});
    const steps = Math.max(Math.abs(npc.position.x - to.x), Math.abs(npc.position.y - to.y));
    for (let waited = 0; waited < steps + heldUpAtMost && npc.exists && !npc.position.equals(to); waited++) {
        await tick();
        if (npc.exists && !npc.walkingQueue.moving()) {
            npc.pathfinding.walkTo(to, {});
        }
    }
};

const ASIDE = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
] as const;
/** A tile beside the player that nobody stands on. */
export const besideThem = ({ position, instance, pathfinding }: Player): Position => {
    const taken = new Set(
        [
            ...activeWorld.findNearbyNpcs(position, 3, instance.instanceId),
            ...activeWorld.findNearbyPlayers(position, 3, instance.instanceId),
        ].map(other => other.position.key),
    );
    const tiles = ASIDE.map(([dx, dy]) => new Position(position.x + dx, position.y + dy, position.level));
    return tiles.find(tile => !taken.has(tile.key) && pathfinding.canMoveTo(position, tile)) ?? position.copy();
};
