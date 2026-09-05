import { findNpc } from '@engine/config/config-handler';
import type { NpcDetails } from '@engine/config/npc-config';
import type { Npc } from '@engine/world/actor/npc';

/**
 * The server config for an NPC, or null for one the server only knows from the cache. `findNpc` throws for
 * those, and an NPC without a config cannot fight, so the question is asked often.
 */
export const npcDetailsOf = (npc: Npc): NpcDetails | null => {
    try {
        return findNpc(npc.key) ?? null;
    } catch {
        return null;
    }
};
