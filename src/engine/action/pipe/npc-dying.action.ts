import type { ActionPipe } from '@engine/action/action-pipeline';
import type { ActionHook } from '@engine/action/hook/action-hook';
import { getActionHooks } from '@engine/action/hook/action-hook';
import { questHookFilter, stringHookFilter } from '@engine/action/hook/hook-filters';
import type { NpcDeathAction } from '@engine/action/pipe/npc-death.action';
import { isPlayer } from '@engine/world/actor/util';

export interface NpcDyingAction extends NpcDeathAction {
    // How many ticks it still stands before it falls: 0 when it falls in this one
    fallsIn: number;
}

/**
 * Defines an NPC dying hook: content that takes note of the kill as the NPC begins to die. Every matching hook runs in the
 * tick of the last blow, when nothing can spare the NPC any longer; it falls `fallsIn` ticks later. What belongs to the end of
 * the death, such as drops, is `npc_death`'s.
 */
export interface NpcDyingActionHook extends ActionHook<NpcDyingAction, npcDyingActionHandler> {
    // A single NPC key or a list of NPC keys that this hook applies to. Omit for all.
    npcs?: string | string[];
}

export type npcDyingActionHandler = (action: NpcDyingAction) => void | Promise<void>;

const npcDyingActionPipe = async (action: NpcDyingAction): Promise<void> => {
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
