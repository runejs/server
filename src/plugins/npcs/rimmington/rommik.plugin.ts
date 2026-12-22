import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Rommik of Rommik's Crafty Supplies, Rimmington. His talk is the OSRS wiki's Transcript:Rommik (rev 14387694),
 * standard dialogue: "Let's see what you've got, then." opens the shop at once (Lost City 377's rommik.rs2, 289's, has a
 * player line first). The moods are rommik.rs2's. Trade is the shops plugin's.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'rommik' }],
        [
            rommik => [Mood.happy, `Would you like to buy some crafting equipment?`],
            options => [
                `No thanks, I've got all the Crafting equipment I need.`,
                [
                    player => [Mood.neutral, `No thanks; I've got all the Crafting equipment I need.`],
                    rommik => [Mood.happy, `Okay. Fare well on your travels.`],
                ],
                `Let's see what you've got, then.`,
                [execute(() => (shop = true))],
            ],
        ],
    );
    if (shop) {
        findShop('rs:shop/craftingshop')?.open(player);
    }
};

export default {
    pluginId: 'rs:rommik',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:rommik', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
