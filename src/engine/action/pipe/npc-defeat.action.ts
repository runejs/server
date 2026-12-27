import type { ActionPipe } from '@engine/action/action-pipeline';
import type { ActionHook } from '@engine/action/hook/action-hook';
import { getActionHooks, tellInTurn } from '@engine/action/hook/action-hook';
import { questHookFilter, stringHookFilter } from '@engine/action/hook/hook-filters';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import { isPlayer } from '@engine/world/actor/util';

/**
 * Defines an NPC defeat hook: content that runs the moment a hit leaves an NPC with no hitpoints, before it
 * starts dying, and may spare it. A sparing hook owns what happens next (a heal, a transformation, a cutscene):
 * the NPC stays as it is, at whatever hitpoints the hook leaves it. Every matching hook runs.
 */
export interface NpcDefeatActionHook extends ActionHook<NpcDefeatAction, npcDefeatActionHandler> {
    // A single NPC key or a list of NPC keys that this hook applies to. Omit for all.
    npcs?: string | string[];
}

export type npcDefeatActionHandler = (action: NpcDefeatAction) => void | Promise<void>;

export interface NpcDefeatAction {
    npc: Npc;
    // Whoever struck the blow that emptied the NPC's hitpoints; of poison and a ring of recoil, whoever struck it last, as the game's death
    // scripts see it
    killer: Actor | null;
    // Stops the death; the hook that calls it decides what becomes of the NPC
    spare: () => void;
}

const npcDefeatActionPipe = async (action: NpcDefeatAction): Promise<void> => {
    const { npc, killer } = action;
    const hooks = getActionHooks<NpcDefeatActionHook>('npc_defeat').filter(
        hook =>
            (!hook.npcs || stringHookFilter(hook.npcs, npc.key)) && (killer === null || !isPlayer(killer) || questHookFilter(killer, hook)),
    );

    await tellInTurn(hooks, action);
};

/**
 * NPC defeat pipe definition.
 */
export default ['npc_defeat', npcDefeatActionPipe] as ActionPipe;
