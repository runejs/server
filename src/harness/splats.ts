import type { Npc } from '@engine/world/actor/npc';

export interface Splat {
    tick: number;
    damage: number;
}

/**
 * Records the hit-splats sent for an NPC from now on, both of a tick's two: the client reports only the first of them as
 * an `npc.hit`.
 */
export const recordSplats = (npc: Npc): Splat[] => {
    const splats: Splat[] = [];
    const flags = npc.updateFlags;
    const addDamage = flags.addDamage.bind(flags);
    flags.addDamage = (damage, ...rest) => {
        const slot = addDamage(damage, ...rest);
        if (slot !== null) {
            splats.push({ tick: npc.tickQueue.currentTick, damage });
        }
        return slot;
    };
    return splats;
};
