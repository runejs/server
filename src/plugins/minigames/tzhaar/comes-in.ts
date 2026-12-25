import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { WorldInstance } from '@engine/world/instances';
import type { Position } from '@engine/world/position';

/**
 * Has a monster come into a cave or the pit, never to come again. Null when the cave's player went as it was on its way in: a copy sends
 * its monsters away as the last player leaves it, and what came after that nobody would.
 */
export const comesIn = async (key: string, at: Position, instance: WorldInstance): Promise<Npc | null> => {
    const npc = await activeWorld.spawnNpc(key, at, 'SOUTH', 0, instance, { respawn: false });
    if (instance !== activeWorld.globalInstance && instance.players.size === 0) {
        npc.despawn();
        return null;
    }
    return npc;
};
