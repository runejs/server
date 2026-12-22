import type { NpcInteractionActionHook } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import * as data from '../../../../data/config/shopkeepers.json';

/**
 * A shopkeeper's Talk-to, from what is said: the NPC speaks as `keeper`, and the `shop` step opens the shop they keep
 * (data/config/shopkeepers.json) once the talk is over.
 */
export const shopkeeperTalk = (npcs: keyof typeof data.keepers, talk: (shop: DialogueTree) => DialogueTree): NpcInteractionActionHook => ({
    type: 'npc_interaction',
    npcs,
    options: 'talk-to',
    walkTo: true,
    handler: async ({ player, npc }) => {
        let opens = false;
        await dialogue([player, { npc, key: 'keeper' }], talk([execute(() => (opens = true))]));
        if (opens) {
            findShop(data.keepers[npcs])?.open(player);
        }
    },
});
