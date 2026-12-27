import type { Npc } from '@engine/world/actor/npc';
import { QueueType } from '@engine/world/actor/tick-queue';
import { combatStateOf, isDying } from './combat-state';

/**
 * How often one that came for a fight looks whether it still has somebody: two mogres recorded in OSRS left 130 and 390 ticks after they
 * came, long after they had lost the player.
 */
const LOOK_TICKS = 130;

/** Waits until an NPC has nobody to fight, for it to go then. Rejects when it is killed or taken out of the world first. */
export const untilUnfought = async (npc: Npc): Promise<void> => {
    do {
        await npc.tickQueue.requestTicks({ ticks: LOOK_TICKS, type: QueueType.SOFT });
    } while (combatStateOf(npc).target !== null || isDying(npc));
};
