import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Varrock Swordshop's keeper (551) and assistant (552). Their talk is the OSRS wiki's Transcript:Shop keeper (Varrock
 * Swordshop) (rev 14306057) and Transcript:Shop assistant (Varrock Swordshop) (rev 14306056), the same: "Yes, please!"
 * opens the shop at once, and a "no" is answered "Come back if you need any.". Lost City 377's varrock_swordshop.rs2 is
 * 289's (a player line before the shop, no answer to the "no"). The moods are its; "Come back if you need any." has
 * none there and takes the neutral face OSRS recorded for both (recording 3219, research NS-27). Trade is the shops
 * plugin's.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'keeper' }],
        [
            keeper => [Mood.happy, `Hello, bold adventurer! Can I interest you in some swords?`],
            options => [
                `Yes, please!`,
                [execute(() => (shop = true))],
                `No, I'm okay for swords right now.`,
                [player => [Mood.neutral, `No, I'm okay for swords right now.`], keeper => [Mood.neutral, `Come back if you need any.`]],
            ],
        ],
    );
    if (shop) {
        findShop('rs:shop/swordshop')?.open(player);
    }
};

export default {
    pluginId: 'rs:varrock_sword_shop',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: ['rs:shop_keeper:551', 'rs:shop_assistant:552'],
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
