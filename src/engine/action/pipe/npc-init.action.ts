import type { ActionPipe } from '@engine/action/action-pipeline';
import type { ActionHook } from '@engine/action/hook/action-hook';
import { getActionHooks, tellEach } from '@engine/action/hook/action-hook';
import { stringHookFilter } from '@engine/action/hook/hook-filters';
import type { Npc } from '@engine/world/actor/npc';

/**
 * Defines an npc init action hook.
 */
export interface NpcInitActionHook extends ActionHook<NpcInitAction, npcInitActionHandler> {
    // A single NPC key or a list of NPC keys that this action applies to.
    npcs?: string | string[];
}

/**
 * The npc init action hook handler function to be called when the hook's conditions are met.
 */
export type npcInitActionHandler = (npcAction: NpcInitAction) => void;

/**
 * Details about an npc init action being performed.
 */
export interface NpcInitAction {
    // The npc that is being initialized.
    npc: Npc;
}

/**
 * The pipe that the game engine hands npc init actions off to.
 * @param npc
 */
const npcInitActionPipe = ({ npc }: NpcInitAction): void => {
    const actionHooks = getActionHooks<NpcInitActionHook>('npc_init').filter(
        plugin => !plugin.npcs || stringHookFilter(plugin.npcs, npc.key),
    );
    tellEach(actionHooks, { npc });
};

/**
 * Npc init action pipe definition.
 */
export default ['npc_init', npcInitActionPipe] as ActionPipe;
