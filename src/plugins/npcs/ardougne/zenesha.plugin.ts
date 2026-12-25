import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Zenesha of the plate mail body shop, East Ardougne. Her talk is the OSRS wiki's Transcript:Zenesha (rev 14675029),
 * before Song of the Elves: "I'm interested." opens the shop at once (Lost City 377's zenesha.rs2, 289's, has a player
 * line first). The moods are zenesha.rs2's. Trade is the shops plugin's.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'zenesha' }],
        [
            zenesha => [Mood.happy, `Hello there! I sell plate mail bodies, are you interested?`],
            options => [
                `I'm interested.`,
                [execute(() => (shop = true))],
                `Sorry, I'm not interested.`,
                [player => [Mood.neutral, `Sorry, I'm not interested.`]],
            ],
        ],
    );
    if (shop) {
        findShop('rs:shop/topshop')?.open(player);
    }
};

export default {
    pluginId: 'rs:zenesha',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:zenesha', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
