import { findNpc } from '@engine/config/config-handler';
import type { NpcDetails } from '@engine/config/npc-config';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import { isNpc } from '@engine/world/actor/util';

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

/** Whether the actor is an NPC whose blows put nobody in combat (its combat config's `unnoticed`). */
export const goesUnnoticed = (actor: Actor): boolean => isNpc(actor) && (npcDetailsOf(actor)?.combat?.unnoticed ?? false);

/** Whether the actor is an NPC whose swing alone is no attack yet: only a blow that strikes true is (its combat config's `misses_unnoticed`). */
export const missesUnnoticed = (actor: Actor): boolean => isNpc(actor) && (npcDetailsOf(actor)?.combat?.missesUnnoticed ?? false);
