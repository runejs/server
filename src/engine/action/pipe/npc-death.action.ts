import type { ActionPipe } from '@engine/action/action-pipeline';
import type { ActionHook } from '@engine/action/hook/action-hook';
import { getActionHooks } from '@engine/action/hook/action-hook';
import { questHookFilter, stringHookFilter } from '@engine/action/hook/hook-filters';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import { isPlayer } from '@engine/world/actor/util';

/**
 * Defines an NPC death hook: content that runs when an NPC has finished dying, such as its drops or a quest
 * counting the kill. Every matching hook runs, after the death animation and before the NPC is removed.
 */
export interface NpcDeathActionHook extends ActionHook<NpcDeathAction, npcDeathActionHandler> {
    // A single NPC key or a list of NPC keys that this hook applies to. Omit for all.
    npcs?: string | string[];
}

export type npcDeathActionHandler = (action: NpcDeathAction) => void | Promise<void>;

export interface NpcDeathAction {
    npc: Npc;
    // Whoever dealt the most damage; null when nothing with an actor behind it killed the NPC
    killer: Actor | null;
    // Damage dealt by each actor over the NPC's life
    damageLog: ReadonlyMap<Actor, number>;
}

const npcDeathActionPipe = async (action: NpcDeathAction): Promise<void> => {
    const { npc, killer } = action;
    const hooks = getActionHooks<NpcDeathActionHook>('npc_death').filter(
        hook =>
            (!hook.npcs || stringHookFilter(hook.npcs, npc.key)) && (killer === null || !isPlayer(killer) || questHookFilter(killer, hook)),
    );

    for (const hook of hooks) {
        await hook.handler?.(action);
    }
};

/**
 * NPC death pipe definition.
 */
export default ['npc_death', npcDeathActionPipe] as ActionPipe;
