import { random } from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { huntTargets } from './hunt';

/**
 * For an NPC that does not fight but answers whoever comes near: calls `found` with one player it notices, as an aggressive NPC of
 * any level would (huntTargets: in sight, not used to the place, in no fight with another), every tick `ready` says it may.
 */
export const lieInWait = async (npc: Npc, radius: number, ready: () => boolean, found: (player: Player) => void): Promise<void> => {
    while (npc.exists) {
        try {
            await npc.tickQueue.requestTicks({ ticks: 1, pausable: true });
        } catch {
            return;
        }
        if (!ready()) {
            continue;
        }
        const near = huntTargets(npc, radius, { anyLevel: true });
        if (near.length > 0) {
            found(near[Math.floor(random() * near.length)]);
        }
    }
};
