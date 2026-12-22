import { findNpc, npcDefinition } from '@engine/config/config-handler';
import type { NpcDetails } from '@engine/config/npc-config';
import type { NpcConfig } from '@runejs/filestore';

/** An NPC's config, and what it can show as: itself, or what a varbit or varp turns it into. */
export const definedNpc = (key: string): { details: NpcDetails; forms: NpcConfig[] } | null => {
    let details: NpcDetails;
    try {
        details = findNpc(key);
    } catch {
        return null;
    }
    const definition = npcDefinition(details.gameId);
    const children = (definition?.childrenIds ?? []).filter(id => id !== undefined && id >= 0 && id !== 65535).map(id => npcDefinition(id));
    return { details, forms: [definition, ...children].filter((form): form is NpcConfig => !!form) };
};
