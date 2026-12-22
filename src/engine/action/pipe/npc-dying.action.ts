import type { ActionPipe } from '@engine/action/action-pipeline';
import type { ActionHook } from '@engine/action/hook/action-hook';
import { getActionHooks } from '@engine/action/hook/action-hook';
import { questHookFilter, stringHookFilter } from '@engine/action/hook/hook-filters';
import type { NpcDeathAction } from '@engine/action/pipe/npc-death.action';
import { isPlayer } from '@engine/world/actor/util';

/**
 * Defines an NPC dying hook: content that counts the kill as the NPC begins to die, such as a Slayer task. Every
 * matching hook runs in the tick the death animation starts, when nothing can spare the NPC any longer. What belongs to
 * the end of the death, such as drops, is `npc_death`'s.
 */
export interface NpcDyingActionHook extends ActionHook<NpcDeathAction, npcDyingActionHandler> {
    // A single NPC key or a list of NPC keys that this hook applies to. Omit for all.
    npcs?: string | string[];
}

export type npcDyingActionHandler = (action: NpcDeathAction) => void | Promise<void>;

const npcDyingActionPipe = async (action: NpcDeathAction): Promise<void> => {
    const { npc, killer } = action;
    const hooks = getActionHooks<NpcDyingActionHook>('npc_dying').filter(
        hook =>
            (!hook.npcs || stringHookFilter(hook.npcs, npc.key)) && (killer === null || !isPlayer(killer) || questHookFilter(killer, hook)),
    );

    for (const hook of hooks) {
        await hook.handler?.(action);
    }
};

/**
 * NPC dying pipe definition.
 */
export default ['npc_dying', npcDyingActionPipe] as ActionPipe;
