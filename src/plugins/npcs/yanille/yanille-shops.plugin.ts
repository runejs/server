import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { shopFor } from '@plugins/items/capes/skillcape-shops';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Yanille's shopkeepers: Frenita of Frenita's Cookery Shop, from the OSRS wiki's Transcript:Frenita (rev 14846436),
 * which Lost City 377's frenita.rs2 (289's) matches ("Yes please." opens the shop at once); and the Magic Guild Store's
 * owner (461), whom no transcript records, from magic_store_owner.rs2, which the owner of its robes (1658) says too: the wiki's
 * Transcript:Wizard Sinina (rev 15422866), the name she has now. The moods are the scripts'. Trade is the shops
 * plugin's.
 */
const frenita: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'frenita' }],
        [
            frenita => [Mood.happy, `Would you like to buy some cooking equipment?`],
            options => [`Yes please.`, [execute(() => (shop = true))], `No thank you.`, [player => [Mood.neutral, `No thank you.`]]],
        ],
    );
    if (shop) {
        findShop('rs:shop/cookeryshop')?.open(player);
    }
};

const magicStoreOwner =
    (sells: string): npcInteractionActionHandler =>
    async ({ player, npc }) => {
        let shop = false;
        await dialogue(
            [player, { npc, key: 'owner' }],
            [
                owner => [Mood.happy, `Welcome to the Magic Guild Store. Would you like to buy some magic supplies?`],
                options => [
                    `Yes please.`,
                    [player => [Mood.happy, `Yes please.`], execute(() => (shop = true))],
                    `No thank you.`,
                    [player => [Mood.neutral, `No thank you.`]],
                ],
            ],
        );
        if (shop) {
            shopFor(player, sells)?.open(player);
        }
    };

export default {
    pluginId: 'rs:yanille_shops',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:frenita', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: frenita },
        {
            type: 'npc_interaction',
            npcs: 'rs:magic_store_owner',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: magicStoreOwner('rs:shop/magicguildshop'),
        },
        {
            type: 'npc_interaction',
            npcs: 'rs:robe_store_owner',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: magicStoreOwner('rs:shop/magicguildshop2'),
        },
    ],
};
