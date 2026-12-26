import type { NpcInteractionAction, NpcInteractionActionHook } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';

/**
 * An NPC's everyday Talk-to: the NPC speaks as `npc`, and the talk may depend on the player. A quest that speaks through the NPC
 * answers alone. `afterwards` runs once the talk has been heard out.
 */
export const plainTalk = (
    npcs: string | string[],
    talk: DialogueTree | ((player: Player) => DialogueTree),
    afterwards?: (action: NpcInteractionAction) => unknown,
): NpcInteractionActionHook & { type: 'npc_interaction' } => ({
    type: 'npc_interaction',
    npcs,
    options: 'talk-to',
    walkTo: true,
    priority: -20,
    mayPass: true,
    handler: async action => {
        const { player, npc } = action;
        const heard = await dialogue([player, { npc, key: 'npc' }], typeof talk === 'function' ? talk(player) : talk);
        if (heard) {
            await afterwards?.(action);
        }
    },
});
