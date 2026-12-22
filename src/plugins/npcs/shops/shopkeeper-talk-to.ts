import type { NpcInteractionActionHook } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import * as data from '../../../../data/config/shopkeepers.json';

type Keeper = keyof typeof data.keepers | Exclude<keyof typeof data.byTalk, '___source'>;
const shops: Record<string, string> = { ...data.keepers, ...data.byTalk };

/**
 * A shopkeeper's Talk-to, from what is said: the NPC speaks as `keeper`, and the `shop` step opens the shop they keep
 * (data/config/shopkeepers.json) once the talk is over.
 */
export const shopkeeperTalk = (npcs: Keeper, talk: (shop: DialogueTree, player: Player) => DialogueTree): NpcInteractionActionHook => ({
    type: 'npc_interaction',
    npcs,
    options: 'talk-to',
    walkTo: true,
    handler: async ({ player, npc }) => {
        let opens = false;
        await dialogue([player, { npc, key: 'keeper' }], talk([execute(() => (opens = true))], player));
        if (opens) {
            findShop(shops[npcs])?.open(player);
        }
    },
});
