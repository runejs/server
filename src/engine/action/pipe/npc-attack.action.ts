import type { ActionPipe } from '@engine/action/action-pipeline';
import type { ActionHook } from '@engine/action/hook/action-hook';
import { getActionHooks } from '@engine/action/hook/action-hook';
import { stringHookFilter } from '@engine/action/hook/hook-filters';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';

/**
 * A turn an NPC's attack is replaced with, and how long until it may attack again (its own speed when unset).
 */
export interface NpcAttackReplacement {
    perform: () => void | Promise<void>;
    speed?: number;
}

/**
 * Defines an NPC attack hook: content that runs as an NPC swings, within reach and with its timer up, and may
 * make the turn something else, as a boss's special. Every matching hook runs; the last `replace` wins.
 */
export interface NpcAttackActionHook extends ActionHook<NpcAttackAction, npcAttackActionHandler> {
    // A single NPC key or a list of NPC keys that this hook applies to. Omit for all.
    npcs?: string | string[];
}

export type npcAttackActionHandler = (action: NpcAttackAction) => void | Promise<void>;

export interface NpcAttackAction {
    npc: Npc;
    target: Actor;
    // Makes this turn `perform` instead of the NPC's swing; `options.speed` sets the ticks until its next attack
    replace: (perform: () => void | Promise<void>, options?: { speed?: number }) => void;
}

const npcAttackActionPipe = async (action: NpcAttackAction): Promise<void> => {
    const hooks = getActionHooks<NpcAttackActionHook>('npc_attack').filter(
        hook => !hook.npcs || stringHookFilter(hook.npcs, action.npc.key),
    );
    for (const hook of hooks) {
        await hook.handler?.(action);
    }
};

/**
 * NPC attack pipe definition.
 */
export default ['npc_attack', npcAttackActionPipe] as ActionPipe;
